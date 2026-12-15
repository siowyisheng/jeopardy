import { useState, type FormEvent, type ReactNode } from 'react';
import { setPlayerName } from './player';
import './nameGate.css';

/** Asks for the Player Name. Shown by any page that needs one before it has been chosen. */
export function NameGate({ className = '', children }: { className?: string; children?: ReactNode }) {
  const [draft, setDraft] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim()) setPlayerName(draft);
  };
  return (
    <form className={`name-gate ${className}`} onSubmit={submit}>
      {children}
      <label>
        Your name
        <input value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus maxLength={20} />
      </label>
      <p className="name-gate-hint">Remembered in this browser.</p>
      <button type="submit">Continue</button>
    </form>
  );
}
