const CACHE_NAME = 'vhm-app-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('vhm-app-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        return (await cache.match('/')) ?? Response.error();
      }
      return Response.error();
    }),
  );
});

function openAttendanceDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vhm-offline-attendance', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readAllAttendanceRows(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('key-value', 'readonly').objectStore('key-value').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function currentAttendanceRow(db, key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('key-value', 'readonly').objectStore('key-value').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saveAttendanceRow(db, key, value, remove = false) {
  return new Promise((resolve, reject) => {
    const store = db.transaction('key-value', 'readwrite').objectStore('key-value');
    const request = remove ? store.delete(key) : store.put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function offlineSyncItem(pending) {
  const changes = {};
  if (pending.isNew) {
    Object.assign(changes, pending.input.records);
  } else {
    for (const [memberId, status] of Object.entries(pending.input.records)) {
      if (pending.baseRecords[memberId] !== status) changes[memberId] = status;
    }
    for (const memberId of Object.keys(pending.baseRecords)) {
      if (!(memberId in pending.input.records)) changes[memberId] = null;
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
  };
}

async function syncQueuedAttendance() {
  const db = await openAttendanceDatabase();
  try {
    while (true) {
      const rows = (await readAllAttendanceRows(db)).filter(
        (value) => value && typeof value === 'object' && 'revision' in value && 'input' in value,
      );
      if (!rows.length) return;
      const batch = rows.slice(0, 25);
      const items = batch.map(offlineSyncItem);
      const response = await fetch('/api/offline-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessions: items }),
      });
      if (!response.ok) throw new Error(`Attendance sync failed (${response.status}).`);
      const body = await response.json();
      const savedSessions = body.sessions || [];
      const savedIds = new Set(savedSessions.map((session) => session.id));
      if (savedIds.size !== batch.length) throw new Error('The server did not confirm every attendance session.');

      const cachedBootstrap = await currentAttendanceRow(db, 'bootstrap');
      if (cachedBootstrap) {
        const sessions = [...cachedBootstrap.sessions];
        for (const saved of savedSessions) {
          const index = sessions.findIndex((session) => session.id === saved.id);
          if (index >= 0) sessions[index] = saved;
          else sessions.unshift(saved);
        }
        await saveAttendanceRow(db, 'bootstrap', { ...cachedBootstrap, sessions });
      }

      for (let index = 0; index < batch.length; index += 1) {
        const sent = batch[index];
        const item = items[index];
        const key = `pending:${sent.id}`;
        const current = await currentAttendanceRow(db, key);
        if (!current) continue;
        if (current.revision === sent.revision) {
          await saveAttendanceRow(db, key, undefined, true);
          continue;
        }
        const next = { ...current, isNew: false, baseRecords: { ...current.baseRecords } };
        for (const [memberId, status] of Object.entries(item.changes)) {
          if (status === null) delete next.baseRecords[memberId];
          else next.baseRecords[memberId] = status;
        }
        await saveAttendanceRow(db, key, next);
      }
    }
  } finally {
    db.close();
  }
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'vhm-attendance-sync') {
    event.waitUntil(syncQueuedAttendance());
  }
});
