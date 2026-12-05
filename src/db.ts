import Dexie, { type EntityTable } from 'dexie';
import type { MetaEntry, Session, Template } from './types';

export class WorkoutDB extends Dexie {
  sessions!: EntityTable<Session, 'date'>;
  templates!: EntityTable<Template, 'id'>;
  meta!: EntityTable<MetaEntry, 'key'>;

  constructor(name = 'workout-tracker') {
    super(name);
    // Bump the version and add an upgrade() when the schema changes; never break old data.
    this.version(1).stores({
      sessions: 'date, updatedAt',
      templates: '++id, name',
      meta: 'key',
    });
  }
}

export const db = new WorkoutDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
