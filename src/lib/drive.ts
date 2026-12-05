/** Minimal Google Drive v3 REST client (fetch only). With the drive.file scope it sees only files this app created. */

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class DriveAuthError extends Error {}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export class DriveClient {
  constructor(
    private token: string,
    // Wrapped so fetch is never called with the client as `this` ("Illegal invocation").
    private fetchFn: FetchFn = (input, init) => fetch(input, init),
  ) {}

  private async req(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.fetchFn(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${this.token}` },
    });
    if (res.status === 401) throw new DriveAuthError('Google sign-in expired. Tap again to sign in.');
    if (!res.ok) {
      let detail = '';
      try {
        detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
      } catch {
        // Non-JSON error body.
      }
      throw new Error(`Google Drive error (${res.status})${detail ? `: ${detail}` : '. Try again later.'}`);
    }
    return res;
  }

  private async search(q: string): Promise<DriveFile[]> {
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      fields: 'files(id,name,modifiedTime)',
      orderBy: 'modifiedTime desc',
      pageSize: '200',
    });
    const res = await this.req(`${API}/files?${params}`);
    return ((await res.json()) as { files: DriveFile[] }).files;
  }

  async findFolder(name: string): Promise<string | null> {
    const found = await this.search(`name = ${quote(name)} and mimeType = '${FOLDER_MIME}' and trashed = false`);
    return found[0]?.id ?? null;
  }

  async createFolder(name: string): Promise<string> {
    const res = await this.req(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME }),
    });
    return ((await res.json()) as { id: string }).id;
  }

  list(folderId: string): Promise<DriveFile[]> {
    return this.search(`${quote(folderId)} in parents and trashed = false`);
  }

  async create(folderId: string, name: string, content: string): Promise<string> {
    const boundary = 'wt' + Math.random().toString(36).slice(2);
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name, parents: [folderId], mimeType: 'application/json' }) +
      `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
    const res = await this.req(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return ((await res.json()) as { id: string }).id;
  }

  async update(id: string, content: string): Promise<void> {
    await this.req(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
  }

  async download(id: string): Promise<string> {
    const res = await this.req(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    return res.text();
  }

  async remove(id: string): Promise<void> {
    await this.req(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  /** The signed-in account's email, for display. Optional: returns undefined if not allowed. */
  async email(): Promise<string | undefined> {
    try {
      const res = await this.req(`${API}/about?fields=user(emailAddress)`);
      return ((await res.json()) as { user?: { emailAddress?: string } }).user?.emailAddress;
    } catch {
      return undefined;
    }
  }
}
