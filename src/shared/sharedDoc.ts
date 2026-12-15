// Client side of /api/doc: a JSON document several devices read and change at once.
// Falls back to this browser's localStorage when the server store is not set up,
// so all pages still work across tabs of one browser (useful for local development).
import { useCallback, useEffect, useRef, useState } from 'react';

export type Storage = 'server' | 'this-browser';

interface Snapshot<T> {
  doc: T | null;
  version: number;
}

/** A change to apply: return the new document, or a string explaining why the change is not allowed. */
export type Change<T> = (doc: T | null, serverNow: number) => T | string;

const MAX_ATTEMPTS = 10;
export const CONNECTION_ERROR = 'Couldn’t reach the game. Check your connection.';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let serverOffsetMs = 0; // server clock minus this device's clock
export const serverNow = () => Date.now() + serverOffsetMs;

const localKey = (name: string) => `doc:${name}`;

function readLocal<T>(name: string): Snapshot<T> {
  try {
    const saved = JSON.parse(localStorage.getItem(localKey(name)) ?? 'null');
    if (saved && typeof saved.version === 'number') return saved;
  } catch {
    /* fall through */
  }
  return { doc: null, version: 0 };
}

async function fetchServer<T>(name: string): Promise<Snapshot<T> | undefined> {
  try {
    const sent = Date.now();
    const res = await fetch(`/api/doc?name=${name}`, { cache: 'no-store' });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return undefined;
    const body = await res.json();
    serverOffsetMs = body.now - (sent + Date.now()) / 2;
    return { doc: body.doc, version: body.version };
  } catch {
    return undefined;
  }
}

/** Set once the server store has answered: from then on a failed read is a connection problem, not a missing store. */
let serverSeen = false;

async function read<T>(name: string): Promise<{ snapshot: Snapshot<T>; storage: Storage }> {
  const server = await fetchServer<T>(name);
  if (server) {
    serverSeen = true;
    return { snapshot: server, storage: 'server' };
  }
  // Never fall back to this browser mid-game: changes saved there would silently never reach anyone.
  if (serverSeen) throw new Error('Server unreachable');
  return { snapshot: readLocal<T>(name), storage: 'this-browser' };
}

/** Writes `doc` if nobody else wrote since `expectedVersion`. Returns the new version, or null on conflict. */
async function write<T>(name: string, storage: Storage, expectedVersion: number, doc: T): Promise<number | null> {
  if (storage === 'this-browser') {
    if (readLocal(name).version !== expectedVersion) return null;
    localStorage.setItem(localKey(name), JSON.stringify({ doc, version: expectedVersion + 1 }));
    return expectedVersion + 1;
  }
  const res = await fetch('/api/doc', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, expectedVersion, doc }),
  });
  if (res.status === 409) return null;
  if (!res.ok) throw new Error(`Saving failed (${res.status})`);
  return (await res.json()).version;
}

/**
 * Keeps a shared document in sync (polling every `pollMs` while the page is visible)
 * and applies changes with compare-and-set, retrying when another device wrote first.
 */
export function useSharedDoc<T>(name: string | null, pollMs: number) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const [storage, setStorage] = useState<Storage | null>(null);
  const latest = useRef<Snapshot<T> | null>(null);
  const storageRef = useRef<Storage | null>(null);

  const accept = useCallback((s: Snapshot<T>, st: Storage) => {
    storageRef.current = st;
    setStorage(st);
    // Ignore a stale poll that lands after a newer write.
    if (latest.current && s.version < latest.current.version) return;
    latest.current = s;
    setSnapshot(s);
  }, []);

  const refresh = useCallback(async () => {
    if (!name) throw new Error('No document');
    const { snapshot: s, storage: st } = await read<T>(name);
    accept(s, st);
    return { s, st };
  }, [name, accept]);

  // A different document: forget the old one.
  useEffect(() => {
    latest.current = null;
    setSnapshot(null);
  }, [name]);

  useEffect(() => {
    if (!name) return;
    // A failed poll keeps what we have; the next poll tries again.
    const poll = () => refresh().catch(() => undefined);
    poll();
    const timer = setInterval(() => document.visibilityState === 'visible' && poll(), pollMs);
    const onStorage = (e: StorageEvent) => e.key === localKey(name) && poll();
    const onVisible = () => document.visibilityState === 'visible' && poll();
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [name, pollMs, refresh]);

  /**
   * Applies a change. Resolves to an error message if the change was refused or couldn't be saved, otherwise null.
   * When several devices save at once, retries are spread out with random waits so they stop colliding.
   */
  const update = useCallback(
    async (change: Change<T>): Promise<string | null> => {
      let current = latest.current;
      let st = storageRef.current;
      try {
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
          if (attempt > 0) await wait(Math.random() * Math.min(1000, 60 * 2 ** attempt));
          if (!current || !st || attempt > 0) {
            const fresh = await refresh();
            current = fresh.s;
            st = fresh.st;
          }
          const next = change(current.doc, serverNow());
          if (typeof next === 'string') return next;
          const version = await write(name!, st, current.version, next);
          if (version !== null) {
            accept({ doc: next, version }, st);
            return null;
          }
        }
      } catch {
        return CONNECTION_ERROR;
      }
      return 'Too many people changing things at once. Try again.';
    },
    [name, refresh, accept],
  );

  return { doc: snapshot?.doc ?? null, loaded: snapshot !== null, storage, update };
}

/** Reads a document once, without keeping it in sync. Null if it doesn't exist or can't be read. */
export async function readOnce<T>(name: string): Promise<T | null> {
  try {
    return (await read<T>(name)).snapshot.doc;
  } catch {
    return null;
  }
}

/**
 * Writes a whole new document, whatever is there now. For creating Clue Sets, whose ids are new.
 * Resolves to an error message, or null once saved.
 */
export async function overwrite<T>(name: string, doc: T): Promise<string | null> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const { snapshot, storage } = await read<T>(name);
      if ((await write(name, storage, snapshot.version, doc)) !== null) return null;
    } catch {
      return CONNECTION_ERROR;
    }
  }
  return 'Too many people changing things at once. Try again.';
}
