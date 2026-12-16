// The Host's Clue Sets: make, duplicate, rename and delete them, and write every Clue and Response.
// Behind the Host passcode, since it shows every Response.
import '@fontsource/bebas-neue';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { upload } from '@vercel/blob/client';
import { overwrite, readOnce } from '../shared/sharedDoc';
import {
  addClueSetEntry, authoredCount, deleteClueSet, hashPasscode, isAuthored, newClueSet, newSetId, renameClueSet, setDocName,
  type AuthoredClue, type ClueKind, type ClueSet, type ClueSetEntry,
} from './clueSets';
import { HostGate, UNLOCK_KEY } from './HostGate';
import { ROUNDS, VALUES, formatMora, type RoundNumber } from './rules';
import { playJingle } from './sounds';
import { useClueSet, useJeopardyGame, useSettings } from './useJeopardy';
import './jeopardy.css';

export function AuthorPage() {
  return (
    <HostGate title="Genshin Jeopardy: Clue Sets">
      <Author />
    </HostGate>
  );
}

function Author() {
  const { settings, update } = useSettings(30_000);
  const { game } = useJeopardyGame(5000);
  const [params, setParams] = useSearchParams();
  const [message, setMessage] = useState<string | null>(null);
  if (!settings) return <div className="jp-loading">Loading the Clue Sets…</div>;

  const entries = settings.clueSets;
  const selected = entries.find((e) => e.id === params.get('set')) ?? entries[0] ?? null;
  const select = (id: string) => setParams({ set: id });
  const playing = game?.started ? game.clueSetId : null;

  const create = async (name: string, contents: ClueSet) => {
    const entry = { id: newSetId(), name };
    const error = (await overwrite(setDocName(entry.id), contents)) ?? (await update((s) => (s ? addClueSetEntry(s, entry) : 'Not loaded.')));
    setMessage(error);
    if (!error) select(entry.id);
  };
  const makeNew = () => {
    const name = window.prompt('Name the new Clue Set:');
    if (name?.trim()) create(name, newClueSet());
  };
  const duplicate = async (entry: ClueSetEntry) => {
    const contents = await readOnce<ClueSet>(setDocName(entry.id));
    if (!contents) return setMessage('Couldn’t read that Clue Set. Try again.');
    const name = window.prompt('Name the copy:', `${entry.name} (copy)`);
    if (name?.trim()) create(name, contents);
  };
  const renameSet = async (entry: ClueSetEntry) => {
    const name = window.prompt('Rename the Clue Set:', entry.name);
    if (name?.trim()) setMessage(await update((s) => (s ? renameClueSet(s, entry.id, name) : 'Not loaded.')));
  };
  const remove = async (entry: ClueSetEntry) => {
    if (!window.confirm(`Delete “${entry.name}”? Its Clues and Correct Responses can’t be brought back.`)) return;
    setMessage(await update((s) => (s ? deleteClueSet(s, entry.id, playing) : 'Not loaded.')));
  };

  return (
    <div className="jp-author">
      <header className="jp-author-top">
        <Link to="/host" className="jp-home">← Host page</Link>
        <h1>Genshin Jeopardy: Clue Sets</h1>
      </header>
      {message && <p className="jp-warn" onClick={() => setMessage(null)}>{message}</p>}

      <div className="jp-author-layout">
        <nav className="jp-set-list" aria-label="Clue Sets">
          {entries.map((e) => (
            <div key={e.id} className={`jp-set-item ${selected?.id === e.id ? 'jp-selected' : ''}`}>
              <button className="jp-set-name" onClick={() => select(e.id)}>
                {e.name}
                {e.id === playing && <span className="jp-set-playing">playing</span>}
              </button>
              {selected?.id === e.id && (
                <span className="jp-set-actions">
                  <button className="ghost" onClick={() => duplicate(e)}>Duplicate</button>
                  <button className="ghost" onClick={() => renameSet(e)}>Rename</button>
                  <button className="ghost" disabled={!game || e.id === playing} title={e.id === playing ? 'Being played' : undefined} onClick={() => remove(e)}>Delete</button>
                </span>
              )}
            </div>
          ))}
          <button onClick={makeNew}>+ New Clue Set</button>
        </nav>

        <div className="jp-set-main">
          {selected ? <SetEditor key={selected.id} entry={selected} /> : <p>No Clue Sets yet. Make one to start writing Clues.</p>}
        </div>
      </div>

      <section className="jp-author-jingle">
        <h2>Jingle</h2>
        <p>Plays on every PC while buzzers are open, for every Clue Set. Leave empty to use the built-in tune.</p>
        <MediaField kind="audio" url={settings.jingleUrl} onUrl={(jingleUrl) => update((s) => (s ? { ...s, jingleUrl } : 'Not loaded.'))} />
        <button className="ghost" onClick={() => playJingle(settings.jingleUrl)}>Test Jingle</button>
      </section>
      <ChangePasscode save={async (hash) => {
        const error = await update((s) => (s ? { ...s, passcodeHash: hash } : 'Not loaded.'));
        if (!error) localStorage.setItem(UNLOCK_KEY, hash);
        return error;
      }} />
    </div>
  );
}

function SetEditor({ entry }: { entry: ClueSetEntry }) {
  const { clueSet, loaded, update } = useClueSet(entry.id, 60_000);
  if (!loaded) return <p>Loading…</p>;
  if (!clueSet) return <p className="jp-warn">This Clue Set couldn’t be found.</p>;
  return <Editor initial={clueSet} save={(next) => update(() => next)} />;
}

type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

function Editor({ initial, save }: { initial: ClueSet; save: (next: ClueSet) => Promise<string | null> }) {
  const [draft, setDraft] = useState(initial);
  const [round, setRound] = useState<RoundNumber>(1);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Autosave shortly after the last edit.
  const change = (next: ClueSet) => {
    setDraft(next);
    setSaveState('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaveState('saving');
      setSaveState((await save(next)) ? 'error' : 'saved');
    }, 700);
  };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => saveState !== 'saved' && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  const setClue = (c: number, row: number, patch: Partial<AuthoredClue>) => {
    const rounds = { ...draft.rounds };
    rounds[round] = rounds[round].map((cat, ci) =>
      ci !== c ? cat : { ...cat, clues: cat.clues.map((cl, ri) => (ri === row ? { ...cl, ...patch } : cl)) },
    );
    change({ ...draft, rounds });
  };
  const setCategoryName = (c: number, name: string) => {
    const rounds = { ...draft.rounds };
    rounds[round] = rounds[round].map((cat, ci) => (ci === c ? { ...cat, name } : cat));
    change({ ...draft, rounds });
  };

  const done = authoredCount(draft, round);

  return (
    <>
      <div className="jp-editor-top">
        <nav>
          {ROUNDS.map((r) => (
            <button key={r} className={round === r ? '' : 'ghost'} onClick={() => setRound(r)}>Round {r}</button>
          ))}
        </nav>
        <span className={`jp-save jp-save-${saveState}`}>
          {{ saved: 'All changes saved', saving: 'Saving…', unsaved: 'Unsaved changes', error: 'Couldn’t save. Try again.' }[saveState]}
        </span>
      </div>
      <p className="jp-author-progress">
        {done} of 30 Clues written in Round {round}.
        {round === 2 && done === 0 && ' Leave Round 2 empty for a one-Round game.'}
      </p>

      <div className="jp-author-grid">
        {draft.rounds[round].map((cat, c) => (
          <section key={c} className="jp-author-category">
            <input className="jp-author-catname" value={cat.name} onChange={(e) => setCategoryName(c, e.target.value)} aria-label={`Category ${c + 1}`} />
            {cat.clues.map((clue, row) => (
              <ClueEditor key={row} value={VALUES[round][row]} clue={clue} onChange={(patch) => setClue(c, row, patch)} />
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

function ClueEditor({ value, clue, onChange }: { value: number; clue: AuthoredClue; onChange: (patch: Partial<AuthoredClue>) => void }) {
  return (
    <div className={`jp-author-clue ${isAuthored(clue) ? 'jp-authored' : ''}`}>
      <div className="jp-author-clue-head">
        <strong>{formatMora(value)}</strong>
        <span className="jp-kind-pick">
          {(['text', 'image', 'audio'] as ClueKind[]).map((k) => (
            <button key={k} className={clue.kind === k ? '' : 'ghost'} onClick={() => onChange({ kind: k })}>
              {k}
            </button>
          ))}
        </span>
      </div>
      {clue.kind === 'text' ? (
        <textarea placeholder="Clue text" value={clue.text} onChange={(e) => onChange({ text: e.target.value })} rows={3} />
      ) : (
        <>
          <MediaField kind={clue.kind} url={clue.mediaUrl} onUrl={(mediaUrl) => onChange({ mediaUrl })} />
          <textarea placeholder="Text (optional)" value={clue.text} onChange={(e) => onChange({ text: e.target.value })} rows={2} />
        </>
      )}
      <input placeholder="Correct Response" value={clue.response} onChange={(e) => onChange({ response: e.target.value })} />
    </div>
  );
}

function MediaField({ kind, url, onUrl }: { kind: 'image' | 'audio'; url: string; onUrl: (url: string) => void }) {
  const [status, setStatus] = useState('');
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setStatus('Uploading…');
    try {
      const blob = await upload(`jeopardy/${file.name}`, file, { access: 'public', handleUploadUrl: '/api/upload' });
      onUrl(blob.url);
      setStatus('');
    } catch (error) {
      setStatus(`Upload failed: ${(error as Error).message}. You can paste a URL instead.`);
    }
  };
  return (
    <div className="jp-media">
      <input placeholder={`Paste an ${kind} URL, or upload →`} value={url} onChange={(e) => onUrl(e.target.value.trim())} />
      <label className="jp-upload">
        Upload
        <input type="file" accept={`${kind}/*`} onChange={(e) => pick(e.target.files?.[0])} hidden />
      </label>
      {status && <p className="jp-warn">{status}</p>}
      {url && (kind === 'image' ? <img className="jp-media-preview" src={url} alt="" /> : <audio controls src={url} />)}
    </div>
  );
}

function ChangePasscode({ save }: { save: (hash: string) => Promise<string | null> }) {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.trim().length < 3) return setStatus('Use at least 3 characters.');
    const error = await save(await hashPasscode(code));
    setStatus(error ?? 'Passcode changed. Other PCs will need the new one.');
    if (!error) setCode('');
  };
  return (
    <form className="jp-author-jingle" onSubmit={submit}>
      <h2>Host passcode</h2>
      <p>Opens the Host page and these Clue Sets.</p>
      <input type="password" placeholder="New passcode" value={code} onChange={(e) => setCode(e.target.value)} />
      <button type="submit">Change passcode</button>
      {status && <p>{status}</p>}
    </form>
  );
}
