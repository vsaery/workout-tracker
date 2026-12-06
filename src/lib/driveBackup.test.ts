import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { WorkoutDB } from '../db';
import { emptyBody } from './calc';
import { DriveAuthError, DriveClient } from './drive';
import {
  backupToDrive,
  downloadDriveBackup,
  FOLDER_NAME,
  getDriveState,
  KEEP_DAILY,
  LATEST_NAME,
  listDriveBackups,
  markInSync,
} from './driveBackup';
import { restoreBackup } from './backup';

/** In-memory stand-in for the few Drive v3 endpoints the client uses. */
function fakeDrive() {
  const files = new Map<string, { name: string; parents: string[]; mime: string; content: string; modifiedTime: string }>();
  let n = 0;
  let clock = 0;
  const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString();
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
  const calls: string[] = [];

  const fetchFn = async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const method = init.method ?? 'GET';
    calls.push(`${method} ${u.pathname}`);
    if ((init.headers as Record<string, string>).Authorization !== 'Bearer good') return json({}, 401);

    if (u.pathname === '/drive/v3/files' && method === 'GET') {
      const q = u.searchParams.get('q')!;
      const name = /name = '([^']+)'/.exec(q)?.[1];
      const parent = /'([^']+)' in parents/.exec(q)?.[1];
      const list = [...files.entries()]
        .filter(([, f]) => (name ? f.name === name && f.mime.includes('folder') : true) && (parent ? f.parents.includes(parent) : true))
        .map(([id, f]) => ({ id, name: f.name, modifiedTime: f.modifiedTime }));
      return json({ files: list });
    }
    if (u.pathname === '/drive/v3/files' && method === 'POST') {
      const meta = JSON.parse(init.body as string);
      const id = 'f' + ++n;
      files.set(id, { name: meta.name, parents: [], mime: meta.mimeType, content: '', modifiedTime: now() });
      return json({ id });
    }
    if (u.pathname === '/upload/drive/v3/files' && method === 'POST') {
      const body = init.body as string;
      const parts = body.split(/\r\n--wt\w+/);
      const meta = JSON.parse(parts[0].split('\r\n\r\n')[1]);
      const content = parts[1].split('\r\n\r\n').slice(1).join('\r\n\r\n');
      const id = 'f' + ++n;
      files.set(id, { name: meta.name, parents: meta.parents, mime: meta.mimeType, content, modifiedTime: now() });
      return json({ id });
    }
    const m = /^\/(upload\/)?drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m) {
      const f = files.get(decodeURIComponent(m[2]));
      if (!f) return json({ error: { message: 'File not found' } }, 404);
      if (method === 'PATCH') {
        f.content = init.body as string;
        f.modifiedTime = now();
        return json({});
      }
      if (method === 'DELETE') {
        files.delete(decodeURIComponent(m[2]));
        return new Response(null, { status: 204 });
      }
      return new Response(f.content, { status: 200 });
    }
    return json({ error: { message: 'unexpected ' + url } }, 500);
  };
  return { files, fetchFn, calls };
}

const freshDb = () => new WorkoutDB('t-drive-' + Math.random().toString(36).slice(2));
const addSession = (db: WorkoutDB, date: string, notes = '') =>
  db.sessions.put({ ...emptyBody(), date, notes, createdAt: 1, updatedAt: 1 });
const names = (d: ReturnType<typeof fakeDrive>) => [...d.files.values()].map((f) => f.name).sort();

describe('Drive backup', () => {
  it('creates the folder, latest and dated files, then skips unchanged data', async () => {
    const drive = fakeDrive();
    const client = new DriveClient('good', drive.fetchFn);
    const db = freshDb();
    await addSession(db, '2026-01-01', 'leg day');

    expect(await backupToDrive(db, client, { today: '2026-01-01' })).toBe('uploaded');
    expect(names(drive)).toEqual([FOLDER_NAME, 'workout-backup-2026-01-01.json', LATEST_NAME].sort());
    const latest = [...drive.files.values()].find((f) => f.name === LATEST_NAME)!;
    expect(JSON.parse(latest.content).sessions[0].notes).toBe('leg day');
    expect((await getDriveState(db))?.lastBackupAt).toBeGreaterThan(0);

    expect(await backupToDrive(db, client, { today: '2026-01-01' })).toBe('unchanged');
    await addSession(db, '2026-01-02');
    expect(await backupToDrive(db, client, { today: '2026-01-02' })).toBe('uploaded');
    expect(names(drive)).toContain('workout-backup-2026-01-02.json');
    expect(names(drive).filter((x) => x === LATEST_NAME)).toHaveLength(1);
  });

  it('cleans up same-name copies left by racing backups, keeping the newest', async () => {
    const drive = fakeDrive();
    const client = new DriveClient('good', drive.fetchFn);
    const db = freshDb();
    await addSession(db, '2026-01-01');
    await backupToDrive(db, client, { today: '2026-01-01' });
    // What two racing backups leave behind: second copies of the same names.
    const folder = (await client.findFolder(FOLDER_NAME))!;
    await client.create(folder, LATEST_NAME, '{}');
    await client.create(folder, 'workout-backup-2026-01-01.json', '{}');
    expect(names(drive).filter((x) => x === LATEST_NAME)).toHaveLength(2);

    await addSession(db, '2026-01-02', 'new');
    await backupToDrive(db, client, { today: '2026-01-02' });
    expect(names(drive)).toEqual([FOLDER_NAME, 'workout-backup-2026-01-01.json', 'workout-backup-2026-01-02.json', LATEST_NAME].sort());
    const latest = [...drive.files.values()].find((f) => f.name === LATEST_NAME)!;
    expect(JSON.parse(latest.content).sessions.map((s: { notes: string }) => s.notes)).toContain('new');
  });

  it('never uploads an empty app over a good backup', async () => {
    const drive = fakeDrive();
    expect(await backupToDrive(freshDb(), new DriveClient('good', drive.fetchFn), { today: '2026-01-01' })).toBe('empty');
    expect(drive.files.size).toBe(0);
  });

  it(`keeps only ${KEEP_DAILY} dated copies`, async () => {
    const drive = fakeDrive();
    const client = new DriveClient('good', drive.fetchFn);
    const db = freshDb();
    for (let d = 1; d <= KEEP_DAILY + 5; d++) {
      const day = `2026-02-${String(d).padStart(2, '0')}`.replace('2026-02-3', '2026-03-0');
      await addSession(db, day);
      await backupToDrive(db, client, { today: day });
    }
    const dated = names(drive).filter((x) => /\d{4}-\d{2}-\d{2}/.test(x));
    expect(dated).toHaveLength(KEEP_DAILY);
    expect(dated).not.toContain('workout-backup-2026-02-01.json');
  });

  it('lists and restores backups, without re-uploading the restored data', async () => {
    const drive = fakeDrive();
    const client = new DriveClient('good', drive.fetchFn);
    const phone = freshDb();
    await addSession(phone, '2026-01-01', 'original');
    await backupToDrive(phone, client, { today: '2026-01-01' });

    const newPhone = freshDb();
    const list = await listDriveBackups(client);
    expect(list.map((b) => b.label)).toEqual(['Latest', '2026-01-01']);
    const backup = await downloadDriveBackup(client, list[0].id);
    await restoreBackup(newPhone, backup);
    await markInSync(newPhone, backup);

    expect((await newPhone.sessions.toArray())[0].notes).toBe('original');
    expect(await backupToDrive(newPhone, client, { today: '2026-01-05' })).toBe('unchanged');
  });

  it('reports an expired sign-in distinctly', async () => {
    const drive = fakeDrive();
    const db = freshDb();
    await addSession(db, '2026-01-01');
    await expect(backupToDrive(db, new DriveClient('expired', drive.fetchFn), { today: '2026-01-01' })).rejects.toBeInstanceOf(
      DriveAuthError,
    );
  });
});
