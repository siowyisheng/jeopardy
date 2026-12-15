// The Host passcode, shared by the Host page and the Clue Sets page: unlocking one unlocks both on this PC.
import { useState, type FormEvent, type ReactNode } from 'react';
import { hashPasscode } from './clueSets';
import { useSettings } from './useJeopardy';

export const UNLOCK_KEY = 'jeopardy:host-unlocked';

export function HostGate({ title, children }: { title: string; children: ReactNode }) {
  const { settings, update } = useSettings(60_000);
  const [unlockedHash, setUnlockedHash] = useState(() => localStorage.getItem(UNLOCK_KEY));

  if (!settings) return <div className="jp-loading">Preparing the stage…</div>;
  if (settings.passcodeHash && unlockedHash === settings.passcodeHash) return <>{children}</>;
  return (
    <PasscodeForm
      title={title}
      settingNew={!settings.passcodeHash}
      expected={settings.passcodeHash}
      onUnlock={async (hash, isNew) => {
        if (isNew) await update((d) => (d ? { ...d, passcodeHash: hash } : 'Not loaded.'));
        localStorage.setItem(UNLOCK_KEY, hash);
        setUnlockedHash(hash);
      }}
    />
  );
}

function PasscodeForm({ title, settingNew, expected, onUnlock }: { title: string; settingNew: boolean; expected: string | null; onUnlock: (hash: string, isNew: boolean) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.trim().length < 3) return setError('Use at least 3 characters.');
    const hash = await hashPasscode(code);
    if (!settingNew && hash !== expected) return setError('Wrong passcode.');
    onUnlock(hash, settingNew);
  };
  return (
    <form className="jp-author-gate" onSubmit={submit}>
      <h1>{title}</h1>
      <p>{settingNew ? 'Choose a Host passcode. It opens the Host page and the Clue Sets, so keep it from the Contestants.' : 'Enter the Host passcode.'}</p>
      <input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
      {error && <p className="jp-warn">{error}</p>}
      <button type="submit">{settingNew ? 'Set passcode' : 'Unlock'}</button>
    </form>
  );
}
