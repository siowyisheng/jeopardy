// A Contestant's page, on their own PC: the Clue Board and Clues as the Host plays them, their buzzer, and everyone's Score.
import '@fontsource/bebas-neue';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { NameGate } from '../shared/NameGate';
import { getDeviceId, setPlayerName, usePlayerName } from '../shared/player';
import { findClue } from './clueSets';
import {
  COUNTDOWN_MS, DECIDING_MS, LOCKOUT_MS, barred, buzzKey, chooseTeam, colorOf, eligible, formatMora, formatReaction, join,
  leave, markDeciding, recordLate, rename, scoreOf, settle, teamOf, buzzWindowMs,
  type Contestant, type JeopardyGame,
} from './rules';
import { sendBuzz } from './buzzApi';
import { useGameSounds } from './sounds';
import { ClueBoard, ClueView, FinalScores, ReactionTimes, ScoreList, StageArea, byId } from './Stage';
import { MORA_ICON, useClueSet, useJeopardyGame, useMuted, useSettings, type Act } from './useJeopardy';
import { useReferee } from './useReferee';
import './jeopardy.css';

// Contestants' pages back up the Host's a little later, spread out so they don't all write at once.
const REFEREE_DELAY_MS = 300 + Math.round(Math.random() * 400);

export function PlayPage() {
  const name = usePlayerName();
  const { game, storage, act } = useJeopardyGame(400);
  const { settings } = useSettings(15_000);
  const { clueSet } = useClueSet(game?.clueSetId ?? null, 5000);
  const { muted, toggle } = useMuted();
  const deviceId = getDeviceId();
  const me = game?.contestants.find((c) => c.deviceId === deviceId);
  const removed = !me && !!game?.removed.includes(deviceId);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Join once the game has loaded, unless the Host removed this PC: then it must choose to join again.
  const tried = useRef('');
  useEffect(() => {
    const key = `${game?.id}|${name}`;
    // Once in, forget the attempt, so leaving and coming back with the same name joins again.
    if (me) tried.current = '';
    if (!game || !name || me || removed || tried.current === key) return;
    tried.current = key;
    act((g) => join(g, deviceId, name)).then((error) => setJoinError(error === 'Already joined.' ? null : error));
  }, [game, name, me, removed, deviceId, act]);

  const isAudioClue = !!game?.current && findClue(clueSet, game.current.id)?.clue.kind === 'audio';
  useGameSounds(game, settings?.jingleUrl ?? '', isAudioClue, muted);
  useReferee(game, act, REFEREE_DELAY_MS);

  if (!name)
    return (
      <NameGate className="jp-gate">
        <img src={MORA_ICON} alt="" width={80} />
        <h1 className="jp-gate-title">Genshin Jeopardy</h1>
      </NameGate>
    );
  if (!game) return <div className="jp-loading">Joining…</div>;
  if (removed)
    return (
      <div className="jp-loading jp-removed">
        <p>The Host removed you from the game.</p>
        <button onClick={() => act((g) => join(g, deviceId, name)).then(setJoinError)}>Join again</button>
        {joinError && <p className="jp-warn">{joinError}</p>}
      </div>
    );
  if (!me)
    return (
      <div className="jp-loading jp-removed">
        <p>{joinError ?? 'Joining…'}</p>
        {joinError && <button onClick={() => { tried.current = ''; setJoinError(null); }}>Try again</button>}
      </div>
    );

  const myTeam = teamOf(game, me.deviceId);
  const needsTeam = game.teamsOn && !myTeam;

  return (
    <div className="jp-page" style={{ '--c': colorOf(game, me) } as CSSProperties}>
      <header className="jp-topbar">
        <span className="jp-title">Genshin Jeopardy</span>
        {storage === 'this-browser' && <span className="jp-warn">Server store not set up: nobody else can see this game</span>}
        <SoundHint />
        <button className="ghost jp-mute" onClick={toggle} title="Music and sound effects on this PC">{muted ? '🔇 Sound off' : '🔊 Sound on'}</button>
        <span className="jp-topbar-me">
          <span className="jp-me-name">{me.name}{myTeam && <span className="jp-me-team"> · {myTeam.name}</span>}</span>
          <img src={MORA_ICON} alt="" /> {formatMora(scoreOf(game, me))}
        </span>
      </header>
      <div className="jp-body">
        <StageArea>
          {!game.started ? (
            <LobbyStage game={game} />
          ) : game.showFinal ? (
            <FinalScores game={game} />
          ) : game.current ? (
            <ClueView key={game.current.id} game={game} clue={game.current} clueSet={clueSet} />
          ) : (
            <ClueBoard key={`board-${game.round}`} game={game} clueSet={clueSet} />
          )}
        </StageArea>
        <aside className="jp-panel">
          {!game.started ? (
            <LobbyPanel game={game} me={me} act={act} />
          ) : needsTeam ? (
            <TeamPicker game={game} me={me} act={act} title="Pick a Team to play" />
          ) : (
            <Buzzer game={game} me={me} act={act} />
          )}
          {game.started && <PenaltyNote game={game} />}
          {game.current && <ReactionTimes game={game} clue={game.current} />}
          <ScoreList game={game} me={me.deviceId} />
        </aside>
      </div>
    </div>
  );
}

/** Browsers stay silent until the person has clicked on the page. */
function SoundHint() {
  const [active, setActive] = useState(() => navigator.userActivation?.hasBeenActive ?? true);
  useEffect(() => {
    if (active) return;
    const on = () => setActive(true);
    window.addEventListener('pointerdown', on, { once: true });
    window.addEventListener('keydown', on, { once: true });
    return () => {
      window.removeEventListener('pointerdown', on);
      window.removeEventListener('keydown', on);
    };
  }, [active]);
  return active ? null : <span className="jp-sound-hint">Click anywhere to turn on sound</span>;
}

// ---------- Lobby ----------

function LobbyStage({ game }: { game: JeopardyGame }) {
  return (
    <div className="jp-lobby-stage">
      <img src={MORA_ICON} alt="" />
      <h2>Waiting for the Host to begin</h2>
      <p>{game.contestants.length} Contestant{game.contestants.length === 1 ? '' : 's'} here</p>
      <p className="jp-lobby-tip">Buzz by clicking your buzzer or pressing <kbd>Space</kbd>. After the Host clicks Start, your buzzer counts up from −2.000 to 0: press before 0 and it locks for a quarter second.</p>
    </div>
  );
}

/** Tells Contestants what a wrong Response costs, when it costs anything. */
function PenaltyNote({ game }: { game: JeopardyGame }) {
  if (game.penalty === 'off') return null;
  return <p className="jp-penalty-note">Wrong Responses lose {game.penalty === 'half' ? 'half the Value' : 'the Value'}</p>;
}

/** Lets a Contestant choose their Team: in the Lobby, or once if they joined after the game began. */
function TeamPicker({ game, me, act, title }: { game: JeopardyGame; me: Contestant; act: Act; title: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="jp-team-picker">
      <h2>{title}</h2>
      <div className="jp-team-choices">
        {game.teams.map((t) => (
          <button
            key={t.id}
            className={me.teamId === t.id ? 'jp-team-choice jp-chosen' : 'jp-team-choice'}
            style={{ '--c': t.color } as CSSProperties}
            aria-pressed={me.teamId === t.id}
            onClick={() => act((g) => chooseTeam(g, me.deviceId, t.id)).then(setError)}
          >
            {t.name}
          </button>
        ))}
      </div>
      {error && <p className="jp-warn">{error}</p>}
    </section>
  );
}

function LobbyPanel({ game, me, act }: { game: JeopardyGame; me: Contestant; act: Act }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(me.name);
  const [error, setError] = useState<string | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const result = await act((g) => rename(g, me.deviceId, draft));
    setError(result);
    if (!result) {
      setPlayerName(draft);
      setEditing(false);
    }
  };
  const quit = async () => {
    if (!window.confirm('Leave the game?')) return;
    const result = await act((g) => leave(g, me.deviceId));
    if (result) setError(result);
    else setPlayerName('');
  };
  return (
    <section className="jp-lobby-panel">
      <h2>You’re in!</h2>
      {editing ? (
        <form className="jp-rename" onSubmit={save}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={20} autoFocus aria-label="Your name" />
          <button type="submit">Save</button>
          <button type="button" className="ghost" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <div className="jp-lobby-actions">
          <button className="ghost" onClick={() => { setDraft(me.name); setEditing(true); }}>Change name</button>
          <button className="ghost" onClick={quit}>Leave</button>
        </div>
      )}
      {error && <p className="jp-warn">{error}</p>}
      {game.teamsOn && <TeamPicker game={game} me={me} act={act} title={teamOf(game, me.deviceId) ? 'Your Team' : 'Pick a Team'} />}
    </section>
  );
}

// ---------- The buzzer ----------

type Phase = 'before' | 'open' | 'over';
interface MyBuzz { key: string; reactionMs: number; error?: string }

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);

/**
 * The Countdown and buzzer. This PC's own 0 is COUNTDOWN_MS after it first sees Start (or a fresh Countdown after a
 * wrong Response); a Buzz sends how long after that 0 the press was, timed from the click or key event itself.
 */
function Buzzer({ game, me, act }: { game: JeopardyGame; me: Contestant; act: Act }) {
  const clue = game.current;
  const live = !!clue && (clue.stage === 'open' || clue.stage === 'deciding' || clue.stage === 'answering') && clue.window > 0;
  const key = live ? `${game.id}|${clue.id}|${clue.window}` : '';

  // Start this PC's Countdown the moment it learns of a new one.
  const zero = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  if (key && zero.current.key !== key) zero.current = { key, at: performance.now() + COUNTDOWN_MS };
  const zeroAt = zero.current.at;
  const limit = buzzWindowMs(game);

  const [mine, setMine] = useState<MyBuzz | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const phase = usePhase(key ? zeroAt : null, limit);

  const serverBuzz = clue?.buzzes.find((b) => b.deviceId === me.deviceId);
  const myBuzz = mine?.key === key && !mine.error ? mine : null;
  const reaction = serverBuzz?.reactionMs ?? myBuzz?.reactionMs;
  // Barred: they (or a teammate) responded wrongly to this Clue.
  const wrong = !!clue && barred(game, me.deviceId);
  const canPress = live && !wrong && reaction === undefined;

  // Pressing reads the latest state through a ref, so a key press between renders still sees it.
  const serverKey = buzzKey(game);
  const latest = useRef({ canPress, key, serverKey, zeroAt, limit, lockedUntil, window: clue?.window ?? 0, game });
  latest.current = { canPress, key, serverKey, zeroAt, limit, lockedUntil, window: clue?.window ?? 0, game };

  const press = (at: number) => {
    const s = latest.current;
    if (!s.canPress || at < s.lockedUntil) return;
    const elapsed = at - s.zeroAt;
    if (elapsed < 0) {
      setLockedUntil(at + LOCKOUT_MS);
      setNote('Too early!');
      setTimeout(() => setLockedUntil(0), LOCKOUT_MS);
      return;
    }
    if (elapsed > s.limit) return setNote('Too late.');
    const reactionMs = Math.round(elapsed);
    setNote(null);
    setMine({ key: s.key, reactionMs });
    sendBuzz(s.serverKey, me.deviceId, reactionMs).then((buzzes) => {
      if (!buzzes) {
        // Couldn't send: let them press again (with a new time).
        setMine({ key: s.key, reactionMs, error: 'not sent' });
        setNote('Your Buzz didn’t reach the game. Press again.');
        return;
      }
      const mineOnServer = buzzes.find((b) => b.deviceId === me.deviceId);
      const firstAt = Math.min(...buzzes.map((b) => b.at));
      const w = s.window;
      // Let every screen show Deciding; decide at once if everyone who may Buzz has; show a late Buzz.
      act((g) => markDeciding(g, w, firstAt));
      const may = eligible(s.game);
      if (may.every((id) => buzzes.some((b) => b.deviceId === id))) act((g, now) => settle(g, w, buzzes, now));
      if (mineOnServer && mineOnServer.at > firstAt + DECIDING_MS) act((g) => recordLate(g, w, mineOnServer));
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || isTyping(e.target)) return;
      e.preventDefault();
      if (!e.repeat) press(e.timeStamp);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A fresh Countdown clears the last one's messages.
  useEffect(() => setNote(null), [key]);

  const locked = lockedUntil > 0;
  const responder = clue?.stage === 'answering' ? byId(game, clue.responder) : undefined;
  let label: string;
  let kind: string;
  if (game.showFinal) [label, kind] = ['Final Scores', 'idle'];
  else if (!clue) [label, kind] = ['Waiting for the Host to pick a Clue', 'idle'];
  else if (clue.stage === 'reading') [label, kind] = ['Get ready…', 'idle'];
  else if (clue.stage === 'revealed')
    [label, kind] = clue.correctBy === me.deviceId ? [`Correct! +${formatMora(clue.value)}`, 'done'] : ['Next Clue soon', 'idle'];
  else if (wrong) [label, kind] = [clue.wrong.includes(me.deviceId) ? 'Already answered' : 'Your Team answered', 'idle'];
  else if (responder?.deviceId === me.deviceId) [label, kind] = ['Answer now!', 'answering'];
  else if (reaction !== undefined) [label, kind] = [clue.stage === 'deciding' ? 'Buzzed! Deciding…' : 'Buzzed', 'buzzed'];
  else if (locked) [label, kind] = ['Too early!', 'locked'];
  else if (phase === 'before') [label, kind] = ['Wait for 0…', 'waiting'];
  else if (phase === 'open') [label, kind] = ['BUZZ', 'ready'];
  else [label, kind] = ['Time’s up', 'idle'];

  return (
    <section className="jp-buzzer-box">
      <Readout zeroAt={key ? zeroAt : null} limit={limit} frozen={reaction} />
      <button
        className={`jp-buzzer jp-buzzer-${kind}`}
        disabled={!canPress}
        onPointerDown={(e) => {
          e.preventDefault();
          press(e.timeStamp);
        }}
      >
        {label}
      </button>
      <p className="jp-buzzer-note">
        {note ?? (responder && responder.deviceId !== me.deviceId ? `${responder.name} is answering` : canPress ? 'Click or press Space' : ' ')}
      </p>
    </section>
  );
}

/** Which part of this PC's Countdown it is now: before 0, buzzers open, or the Buzz Timer has run out. */
function usePhase(zeroAt: number | null, limit: number): Phase {
  const [phase, setPhase] = useState<Phase>('before');
  useEffect(() => {
    if (zeroAt === null) return;
    let frame = 0;
    const tick = () => {
      const t = performance.now() - zeroAt;
      setPhase(t < 0 ? 'before' : t <= limit ? 'open' : 'over');
      if (t <= limit) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [zeroAt, limit]);
  return zeroAt === null ? 'before' : phase;
}

/** The big −2.000 → 0 → +… number. Drawn every frame without re-rendering the page. */
function Readout({ zeroAt, limit, frozen }: { zeroAt: number | null; limit: number; frozen: number | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (frozen !== undefined) {
      el.textContent = formatReaction(frozen);
      el.dataset.phase = 'frozen';
      return;
    }
    if (zeroAt === null) {
      el.textContent = '';
      el.dataset.phase = 'idle';
      return;
    }
    let frame = 0;
    const tick = () => {
      const t = Math.min(performance.now() - zeroAt, limit);
      el.textContent = `${t < 0 ? '−' : '+'}${(Math.abs(t) / 1000).toFixed(3)}`;
      el.dataset.phase = t < 0 ? 'before' : t < limit ? 'open' : 'over';
      if (t < limit) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [zeroAt, limit, frozen]);
  return <div ref={ref} className="jp-readout" aria-live="off" />;
}

