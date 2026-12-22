import type {
  AttendanceSession,
  AttendanceSessionInput,
  AttendanceStatus,
  BootstrapPayload,
} from '../types';

const DATABASE_NAME = 'vhm-offline-attendance';
const DATABASE_VERSION = 1;
const STORE_NAME = 'key-value';
const BOOTSTRAP_KEY = 'bootstrap';
const PENDING_PREFIX = 'pending:';

export interface PendingAttendanceSession {
  id: string;
  revision: number;
  isNew: boolean;
  input: AttendanceSessionInput;
  baseRecords: Record<string, AttendanceStatus>;
  baseVersions: Record<string, number>;
  syncBlocked?: boolean;
  syncError?: string;
}

export interface OfflineAttendanceSyncItem {
  id: string;
  revision: number;
  isNew: boolean;
  input: Omit<AttendanceSessionInput, 'records'>;
  changes: Record<string, AttendanceStatus | null>;
  expectedVersions: Record<string, number>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('This browser does not support offline storage.'));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open offline storage.'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = run(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline storage request failed.'));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => {
      db.close();
      reject(transaction.error ?? new Error('Offline storage transaction failed.'));
    };
  });
}

export function cacheBootstrap(payload: BootstrapPayload): Promise<IDBValidKey> {
  return withStore('readwrite', (store) => store.put(payload, BOOTSTRAP_KEY));
}

export async function updateCachedSession(session: AttendanceSession): Promise<void> {
  const cached = await readCachedBootstrap().catch(() => undefined);
  if (!cached) return;
  const sessions = cached.sessions.filter((item) => item.id !== session.id);
  sessions.unshift(session);
  await cacheBootstrap({ ...cached, sessions }).catch(() => undefined);
}

export async function deleteCachedSession(id: string): Promise<void> {
  const cached = await readCachedBootstrap().catch(() => undefined);
  if (!cached) return;
  await cacheBootstrap({
    ...cached,
    sessions: cached.sessions.filter((session) => session.id !== id),
  }).catch(() => undefined);
}

export async function updateCachedBootstrap(
  update: Partial<BootstrapPayload>,
): Promise<void> {
  const cached = await readCachedBootstrap().catch(() => undefined);
  if (!cached) return;
  await cacheBootstrap({ ...cached, ...update }).catch(() => undefined);
}

export function readCachedBootstrap(): Promise<BootstrapPayload | undefined> {
  return withStore('readonly', (store) => store.get(BOOTSTRAP_KEY));
}

export async function clearCachedBootstrap(): Promise<void> {
  await withStore('readwrite', (store) => store.delete(BOOTSTRAP_KEY));
}

export async function readPendingSessions(): Promise<PendingAttendanceSession[]> {
  const all = await withStore('readonly', (store) => store.getAll());
  return (all as unknown[]).filter(
    (value): value is PendingAttendanceSession =>
      !!value && typeof value === 'object' && 'revision' in value && 'input' in value,
  );
}

export async function readPendingSession(
  id: string,
): Promise<PendingAttendanceSession | undefined> {
  return withStore('readonly', (store) => store.get(`${PENDING_PREFIX}${id}`));
}

export function writePendingSession(
  pending: PendingAttendanceSession,
): Promise<IDBValidKey> {
  return withStore('readwrite', (store) =>
    store.put(pending, `${PENDING_PREFIX}${pending.id}`),
  );
}

export async function queueAttendanceSession(
  input: AttendanceSessionInput,
  existingId: string | undefined,
  existingSession: AttendanceSession | undefined,
): Promise<PendingAttendanceSession> {
  const id = existingId || crypto.randomUUID();
  const previous = await readPendingSession(id);
  const pending: PendingAttendanceSession = {
    id,
    revision: (previous?.revision ?? 0) + 1,
    isNew: previous?.isNew ?? !existingId,
    input: {
      ...input,
      panel: input.panel ?? existingSession?.panel ?? 'male',
      description: input.description ?? '',
      records: { ...input.records },
    },
    baseRecords: previous?.baseRecords ?? { ...(existingSession?.records ?? {}) },
    baseVersions: previous?.baseVersions ?? { ...(existingSession?.recordVersions ?? {}) },
  };
  await writePendingSession(pending);
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.ready.then((registration) => {
      const syncRegistration = registration as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      };
      return syncRegistration.sync?.register('vhm-attendance-sync');
    }).catch(() => undefined);
  }
  return pending;
}

export async function acknowledgePendingSession(
  sent: OfflineAttendanceSyncItem,
  saved: AttendanceSession,
): Promise<PendingAttendanceSession | undefined> {
  const current = await readPendingSession(sent.id);
  if (!current) return undefined;
  if (current.revision === sent.revision) {
    await withStore('readwrite', (store) => store.delete(`${PENDING_PREFIX}${sent.id}`));
    return undefined;
  }

  const next: PendingAttendanceSession = {
    ...current,
    isNew: false,
    baseRecords: { ...current.baseRecords },
    baseVersions: { ...current.baseVersions },
  };
  for (const [memberId, status] of Object.entries(sent.changes)) {
    if (status === null) delete next.baseRecords[memberId];
    else next.baseRecords[memberId] = status;
    next.baseVersions[memberId] = (sent.expectedVersions[memberId] ?? 0) + 1;
  }
  await writePendingSession(next);
  return next;
}

export async function acknowledgePendingChanges(
  sent: OfflineAttendanceSyncItem,
  saved: AttendanceSession,
  conflictedMemberIds: Set<string>,
): Promise<void> {
  const current = await readPendingSession(sent.id);
  if (!current) return;
  const next: PendingAttendanceSession = {
    ...current,
    baseRecords: { ...current.baseRecords },
    baseVersions: { ...(current.baseVersions ?? {}) },
  };
  for (const memberId of Object.keys(sent.changes)) {
    if (conflictedMemberIds.has(memberId)) continue;
    const savedStatus = saved.records[memberId];
    if (savedStatus === undefined) delete next.baseRecords[memberId];
    else next.baseRecords[memberId] = savedStatus;
    next.baseVersions[memberId] = saved.recordVersions?.[memberId] ?? ((sent.expectedVersions[memberId] ?? 0) + 1);
  }
  await writePendingSession(next);
}

export async function clearPendingSession(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(`${PENDING_PREFIX}${id}`));
}

export async function resolvePendingRecordConflict(
  sessionId: string,
  memberId: string,
  selectedStatus: AttendanceStatus | null,
  latestStatus: AttendanceStatus | null,
  latestVersion: number,
): Promise<void> {
  const pending = await readPendingSession(sessionId);
  if (!pending) return;
  const next: PendingAttendanceSession = {
    ...pending,
    revision: pending.revision + 1,
    input: { ...pending.input, records: { ...pending.input.records } },
    baseRecords: { ...pending.baseRecords },
    baseVersions: { ...(pending.baseVersions ?? {}) },
    syncBlocked: false,
    syncError: undefined,
  };
  if (selectedStatus === null) delete next.input.records[memberId];
  else next.input.records[memberId] = selectedStatus;
  if (latestStatus === null) delete next.baseRecords[memberId];
  else next.baseRecords[memberId] = latestStatus;
  next.baseVersions[memberId] = latestVersion;
  await writePendingSession(next);
}

export async function blockPendingSession(id: string, error: string): Promise<void> {
  const pending = await readPendingSession(id);
  if (!pending) return;
  await writePendingSession({ ...pending, syncBlocked: true, syncError: error });
}

export async function retryBlockedPendingSessions(): Promise<void> {
  for (const pending of await readPendingSessions()) {
    if (pending.syncBlocked) await writePendingSession({ ...pending, syncBlocked: false, syncError: undefined });
  }
}

export function makeLocalSession(
  pending: PendingAttendanceSession,
): AttendanceSession {
  return {
    id: pending.id,
    category: pending.input.category,
    panel: pending.input.panel ?? 'male',
    date: pending.input.date,
    description: pending.input.description ?? '',
    records: { ...pending.input.records },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function mergePendingWithServer(
  saved: AttendanceSession,
  pending: PendingAttendanceSession,
): AttendanceSession {
  const records = { ...saved.records };
  for (const [memberId, status] of Object.entries(pending.input.records)) {
    if (pending.baseRecords[memberId] !== status) records[memberId] = status;
  }
  for (const memberId of Object.keys(pending.baseRecords)) {
    if (!(memberId in pending.input.records)) delete records[memberId];
  }
  return { ...saved, records };
}

export function toSyncItem(
  pending: PendingAttendanceSession,
): OfflineAttendanceSyncItem {
  const changes: Record<string, AttendanceStatus | null> = {};
  const expectedVersions: Record<string, number> = {};
  if (pending.isNew) {
    Object.assign(changes, pending.input.records);
    for (const memberId of Object.keys(pending.input.records)) expectedVersions[memberId] = 0;
  } else {
    for (const [memberId, status] of Object.entries(pending.input.records)) {
      if (pending.baseRecords[memberId] !== status) {
        changes[memberId] = status;
        expectedVersions[memberId] = pending.baseVersions[memberId] ?? 0;
      }
    }
    for (const memberId of Object.keys(pending.baseRecords)) {
      if (!(memberId in pending.input.records)) {
        changes[memberId] = null;
        expectedVersions[memberId] = pending.baseVersions[memberId] ?? 0;
      }
    }
  }
  return {
    id: pending.id,
    revision: pending.revision,
    isNew: pending.isNew,
    input: {
      category: pending.input.category,
      panel: pending.input.panel,
      date: pending.input.date,
      description: pending.input.description,
    },
    changes,
    expectedVersions,
  };
}
