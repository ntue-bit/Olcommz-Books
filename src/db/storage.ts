import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { ensureSchemaMigrations, SCHEMA_SQL } from './schema.ts';
import { seedOlcommzDatabase } from './seed.ts';

const IDB_NAME = 'olcommz-books-sqlite';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'main_db';
const IDB_UPDATED_KEY = 'main_db_updated_at';
const IDB_PASSCODE_KEY = 'workspace_passcode_hash';

export type SyncStatus = 'synced' | 'offline' | 'syncing';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

function getSqlModule(): Promise<SqlJsStatic> {
  if (!sqlModulePromise) {
    sqlModulePromise = initSqlJs({
      locateFile: () => '/sql-wasm.wasm',
    });
  }
  return sqlModulePromise;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const idb = await openIdb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const idb = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function fetchServerSnapshot(): Promise<{ bytes: Uint8Array; updatedAt: number } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch('/api/db/sync', { signal: controller.signal });
    if (res.status === 200) {
      const arr = new Uint8Array(await res.arrayBuffer());
      const updatedHeader = res.headers.get('X-DB-Updated-At');
      const updatedAt = updatedHeader ? Number.parseInt(updatedHeader, 10) : Date.now();
      return { bytes: arr, updatedAt };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function pushServerSnapshot(bytes: Uint8Array): Promise<SyncStatus> {
  try {
    const bodyCopy = new Uint8Array(bytes.byteLength);
    bodyCopy.set(bytes);
    const res = await fetch('/api/db/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bodyCopy.buffer,
    });
    if (res.ok) {
      const json = (await res.json()) as { updatedAt?: number };
      if (json.updatedAt) {
        await idbSet(IDB_UPDATED_KEY, json.updatedAt);
      }
      return 'synced';
    }
    return 'offline';
  } catch {
    return 'offline';
  }
}

function isDatabaseHealthy(db: Database): boolean {
  try {
    const res = db.exec(
      "SELECT (SELECT COUNT(*) FROM organization_settings) AS s, (SELECT COUNT(*) FROM accounts) AS a;"
    );
    if (!res.length || !res[0].values.length) return false;
    const [s, a] = res[0].values[0];
    return Number(s) === 1 && Number(a) > 0;
  } catch {
    return false;
  }
}

export async function initLocalDatabase(): Promise<{ db: Database; syncStatus: SyncStatus }> {
  const SQL = await getSqlModule();
  const [localBytes, localUpdatedAt, serverSnap] = await Promise.all([
    idbGet<Uint8Array>(IDB_KEY),
    idbGet<number>(IDB_UPDATED_KEY),
    fetchServerSnapshot(),
  ]);

  let db: Database;
  let syncStatus: SyncStatus = 'offline';

  if (localBytes && serverSnap) {
    const useServer = serverSnap.updatedAt > (localUpdatedAt ?? 0);
    db = new SQL.Database(useServer ? serverSnap.bytes : localBytes);
    db.run('PRAGMA foreign_keys = ON;');
    if (!isDatabaseHealthy(db)) {
      db.close();
      db = new SQL.Database();
      db.run(SCHEMA_SQL);
      seedOlcommzDatabase(db);
      const freshBytes = db.export();
      await idbSet(IDB_KEY, freshBytes);
      await idbSet(IDB_UPDATED_KEY, Date.now());
      syncStatus = await pushServerSnapshot(freshBytes);
    } else if (useServer) {
      await idbSet(IDB_KEY, serverSnap.bytes);
      await idbSet(IDB_UPDATED_KEY, serverSnap.updatedAt);
      syncStatus = 'synced';
    } else {
      syncStatus = await pushServerSnapshot(localBytes);
    }
  } else if (localBytes) {
    db = new SQL.Database(localBytes);
    db.run('PRAGMA foreign_keys = ON;');
    if (!isDatabaseHealthy(db)) {
      db.close();
      db = new SQL.Database();
      db.run(SCHEMA_SQL);
      seedOlcommzDatabase(db);
      const freshBytes = db.export();
      await idbSet(IDB_KEY, freshBytes);
      await idbSet(IDB_UPDATED_KEY, Date.now());
      syncStatus = await pushServerSnapshot(freshBytes);
    } else {
      syncStatus = await pushServerSnapshot(localBytes);
    }
  } else if (serverSnap) {
    db = new SQL.Database(serverSnap.bytes);
    db.run('PRAGMA foreign_keys = ON;');
    if (!isDatabaseHealthy(db)) {
      db.close();
      db = new SQL.Database();
      db.run(SCHEMA_SQL);
      seedOlcommzDatabase(db);
      const freshBytes = db.export();
      await idbSet(IDB_KEY, freshBytes);
      await idbSet(IDB_UPDATED_KEY, Date.now());
      syncStatus = await pushServerSnapshot(freshBytes);
    } else {
      await idbSet(IDB_KEY, serverSnap.bytes);
      await idbSet(IDB_UPDATED_KEY, serverSnap.updatedAt);
      syncStatus = 'synced';
    }
  } else {
    db = new SQL.Database();
    db.run(SCHEMA_SQL);
    seedOlcommzDatabase(db);
    const initialBytes = db.export();
    await idbSet(IDB_KEY, initialBytes);
    await idbSet(IDB_UPDATED_KEY, Date.now());
    syncStatus = await pushServerSnapshot(initialBytes);
  }

  ensureSchemaMigrations(db);
  return { db, syncStatus };
}

export async function persistDatabase(db: Database): Promise<SyncStatus> {
  const bytes = db.export();
  await idbSet(IDB_KEY, bytes);
  await idbSet(IDB_UPDATED_KEY, Date.now());
  return pushServerSnapshot(bytes);
}

export async function restoreFromSqliteBytes(bytes: Uint8Array): Promise<{ db: Database; syncStatus: SyncStatus }> {
  const SQL = await getSqlModule();
  const candidate = new SQL.Database(bytes);
  candidate.run('PRAGMA foreign_keys = ON;');
  // Smoke check required core tables
  const check = candidate.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('accounts','journal_entries','invoices');"
  );
  if (!check.length || check[0].values.length < 3) {
    candidate.close();
    throw new Error('Selected file is not a valid Olcommz Books SQLite backup.');
  }
  ensureSchemaMigrations(candidate);
  const migratedBytes = candidate.export();
  await idbSet(IDB_KEY, migratedBytes);
  await idbSet(IDB_UPDATED_KEY, Date.now());
  const syncStatus = await pushServerSnapshot(migratedBytes);
  return { db: candidate, syncStatus };
}

export async function resetDatabaseToSeed(): Promise<{ db: Database; syncStatus: SyncStatus }> {
  const SQL = await getSqlModule();
  const db = new SQL.Database();
  db.run(SCHEMA_SQL);
  seedOlcommzDatabase(db);
  const bytes = db.export();
  await idbSet(IDB_KEY, bytes);
  await idbSet(IDB_UPDATED_KEY, Date.now());
  const syncStatus = await pushServerSnapshot(bytes);
  return { db, syncStatus };
}

export async function getStoredPasscodeHash(): Promise<string | null> {
  return idbGet<string>(IDB_PASSCODE_KEY);
}

export async function setStoredPasscodeHash(hash: string | null): Promise<void> {
  await idbSet(IDB_PASSCODE_KEY, hash);
}

export async function hashPasscode(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`olcommz-local-lock::${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
