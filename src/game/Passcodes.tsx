// Clue Set Passcodes: each Clue Set has its own. Entering one opens that Clue Set on the Clue Sets page, and makes
// this PC the Host of a game playing it. Each PC remembers the passcodes it has entered, until they change.
// Checked in the browser only: see docs/adr/0001-clue-set-passcodes-are-honor-system.md.
import { useEffect, useState, type FormEvent } from 'react';
import { MIN_PASSCODE, hashPasscode, passcodeOf, type Settings } from './clueSets';

const unlockKey = (id: string) => `jeopardy:unlocked:${id}`;
/** Where a PC remembered the old site-wide Host passcode. It still opens Clue Sets that use it. */
const OLD_UNLOCK_KEY = 'jeopardy:host-unlocked';
const UNLOCK_EVENT = 'jeopardy-unlock';

export function rememberPasscode(id: string, hash: string) {
  localStorage.setItem(unlockKey(id), hash);
  window.dispatchEvent(new Event(UNLOCK_EVENT));
}

/** Whether this PC has entered the current passcode of a Clue Set. Re-renders when any passcode is entered here. */
export function useUnlocked(settings: Settings | null): (id: string | null | undefined) => boolean {
  const [, bump] = useState(0);
  useEffect(() => {
    const changed = () => bump((n) => n + 1);
    window.addEventListener(UNLOCK_EVENT, changed);
    window.addEventListener('storage', changed);
    return () => {
      window.removeEventListener(UNLOCK_EVENT, changed);
      window.removeEventListener('storage', changed);
    };
  }, []);
  return (id) => {
    if (!settings || !id) return false;
    const expected = passcodeOf(settings, id);
    if (!expected) return false;
    const usesOld = !settings.clueSets.find((s) => s.id === id)?.passcodeHash;
    return localStorage.getItem(unlockKey(id)) === expected || (usesOld && localStorage.getItem(OLD_UNLOCK_KEY) === expected);
  };
}

/** Checks a passcode is long enough and hashes it, or says what's wrong. */
export async function readPasscode(code: string): Promise<{ hash: string } | { error: string }> {
  if (code.trim().length < MIN_PASSCODE) return { error: `Use at least ${MIN_PASSCODE} characters.` };
  return { hash: await hashPasscode(code) };
}

/**
 * Asks for a Clue Set's passcode, and calls `onUnlock` with its hash once it matches `expected`.
 * With `expected` null (an old Clue Set that never had one), it asks to choose one instead: `onUnlock(hash, true)`.
 */
export function PasscodeForm({ name, expected, onUnlock, onCancel }: {
  name: string;
  expected: string | null;
  onUnlock: (hash: string, isNew: boolean) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const choosing = !expected;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const read = await readPasscode(code);
    if ('error' in read) return setError(read.error);
    if (!choosing && read.hash !== expected) return setError('Wrong passcode.');
    await onUnlock(read.hash, choosing);
  };
  return (
    <form className="jp-passcode" onSubmit={submit}>
      <p>
        {choosing ? <>“{name}” has no passcode yet. Choose one: it opens this Clue Set and lets you host it, so keep it from the Contestants.</> : <>Enter the passcode for “{name}”.</>}
      </p>
      <input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoFocus aria-label={`Passcode for ${name}`} />
      {error && <p className="jp-warn">{error}</p>}
      <span className="jp-passcode-buttons">
        <button type="submit">{choosing ? 'Set passcode' : 'Unlock'}</button>
        {onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}
      </span>
    </form>
  );
}
