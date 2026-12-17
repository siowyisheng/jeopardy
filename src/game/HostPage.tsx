// The Host's page, on their own PC: the Lobby (choose the Clue Set, begin), then the Clue Board and every control.
// A PC is the Host once it has entered the passcode of the game's Clue Set: in the Lobby, by choosing a Clue Set.
// Keyboard: Space = Start (or back to the board once the Correct Response shows), C = Correct, W = Wrong, Esc = back to the board.
import '@fontsource/bebas-neue';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { readOnce } from '../shared/sharedDoc';
import { findClue, firstClue, hasRound2, passcodeOf, setClueSetPasscode, setDocName, type ClueSet, type ClueSetEntry, type Settings } from './clueSets';
import { PasscodeForm, rememberPasscode, useUnlocked } from './Passcodes';
import {
  COUNTDOWN_MS, MAX_CONTESTANTS, MAX_TEAMS, PENALTIES, TIMER_CHOICES, addTeam, adjustScore, adjustTeamScore, backToBoard,
  begin, chooseClueSet, colorOf, deleteTeam, formatMora, goToRound, judgeCorrect, judgeWrong, moveToTeam, newJeopardyGame,
  pickClue, playAudioAgain, removeContestant, renameTeam, reopenClue, setPenalty, setShowFinal, setTeamsOn, setTimerSeconds,
  start, teamOf, timerMs, buzzWindowMs, undoJudgement, type Contestant, type JeopardyGame, type OpenClue, type Penalty, type Team,
} from './rules';
import { useGameSounds } from './sounds';
import { ClueBoard, ClueView, FinalScores, ReactionTimes, ScoreList, StageArea, byId, useServerClock } from './Stage';
import { useClueSet, useJeopardyGame, useMuted, useSettings, type Act } from './useJeopardy';
import { useReferee } from './useReferee';
import './jeopardy.css';

type SettingsUpdate = ReturnType<typeof useSettings>['update'];

export function HostPage() {
  const { game, storage, act } = useJeopardyGame(300);
  const { settings, update: updateSettings } = useSettings(10_000);
  const unlocked = useUnlocked(settings);
  const hosting = !!game && unlocked(game.clueSetId);
  const { clueSet } = useClueSet(game?.clueSetId ?? null, 4000);
  const { muted, toggle } = useMuted();
  const [error, setError] = useState<string | null>(null);
  const run: Act = async (rule) => {
    const result = await act(rule);
    setError(result);
    return result;
  };
  const isAudioClue = !!game?.current && findClue(clueSet, game.current.id)?.clue.kind === 'audio';
  useGameSounds(hosting ? game : null, settings?.jingleUrl ?? '', isAudioClue, muted);
  useReferee(hosting ? game : null, act);
  useHostKeys(hosting ? game : null, run);

  if (!game || !settings) return <div className="jp-loading">Preparing the stage…</div>;
  const clue = game.current;
  const picker = <LobbyPicker game={game} settings={settings} updateSettings={updateSettings} unlocked={unlocked} run={run} />;

  if (!hosting) {
    const playing = settings.clueSets.find((e) => e.id === game.clueSetId);
    return (
      <div className="jp-page jp-host">
        <header className="jp-topbar">
          <span className="jp-title">Genshin Jeopardy · Host</span>
          <nav><Link to="/author" target="_blank" className="jp-link">Clue Sets ↗</Link></nav>
        </header>
        {error && <p className="jp-error-bar" onClick={() => setError(null)}>{error}</p>}
        <div className="jp-body">
          <StageArea>
            {!game.started ? (
              picker
            ) : playing ? (
              <div className="jp-lobby-stage">
                <h2>A game of “{playing.name}” is being played</h2>
                <PasscodeForm name={playing.name} expected={passcodeOf(settings, playing.id)} onUnlock={(hash) => rememberPasscode(playing.id, hash)} />
              </div>
            ) : (
              <div className="jp-lobby-stage">
                <h2>This game’s Clue Set has been deleted</h2>
              </div>
            )}
          </StageArea>
          <aside className="jp-panel">
            <p className="jp-panel-hint">
              {game.started
                ? 'Enter the passcode of the Clue Set being played to host this game.'
                : 'Choose a Clue Set and enter its passcode to host. Whoever chose one before you then needs that passcode too.'}
            </p>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="jp-page jp-host">
      <HostBar game={game} clueSet={clueSet} run={run} storage={storage} muted={muted} toggleMute={toggle} />
      {error && error !== 'Nothing to start.' && <p className="jp-error-bar" onClick={() => setError(null)}>{error}</p>}
      <div className="jp-body">
        <StageArea>
          {!game.started ? (
            picker
          ) : game.showFinal ? (
            <FinalScores game={game} />
          ) : clue ? (
            <ClueView key={clue.id} game={game} clue={clue} clueSet={clueSet} />
          ) : (
            <ClueBoard
              key={`board-${game.round}`}
              game={game}
              clueSet={clueSet}
              onPick={(id, value) => run((g) => pickClue(g, id, value))}
              onReopen={(id) => run((g) => reopenClue(g, id))}
            />
          )}
        </StageArea>
        <aside className="jp-panel">
          {!game.started ? (
            <BeginBox game={game} entries={settings.clueSets} run={run} />
          ) : clue && !game.showFinal ? (
            <ClueControls game={game} clue={clue} clueSet={clueSet} run={run} />
          ) : (
            <p className="jp-panel-hint">{game.showFinal ? 'Final Scores are on everyone’s screen.' : 'Pick a Clue from the board.'}</p>
          )}
          {clue && <ReactionTimes game={game} clue={clue} />}
          {game.contestants.length === 0 ? (
            <p className="jp-panel-hint">Contestants join at <strong>{location.host}</strong></p>
          ) : (
            <ScoreList
              game={game}
              extra={(c) => <ContestantControls game={game} c={c} step={clue?.value ?? 1} run={run} />}
              teamExtra={(t) => <TeamControls game={game} t={t} step={clue?.value ?? 1} run={run} />}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function useHostKeys(game: JeopardyGame | null, run: Act) {
  const stage = game?.current?.stage;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.target instanceof HTMLElement && (e.target.closest('button') || e.target.getAttribute('role') === 'button') && e.key === ' ') return;
      const k = e.key.toLowerCase();
      if (e.key === ' ' && (stage === 'reading' || stage === 'revealed')) {
        e.preventDefault();
        run((g, t) => (stage === 'reading' ? start(g, t) : backToBoard(g)));
      } else if (k === 'c' && stage === 'answering') run((g) => judgeCorrect(g));
      else if (k === 'w' && stage === 'answering') run((g, t) => judgeWrong(g, t));
      else if (e.key === 'Escape' && stage) run((g) => backToBoard(g));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, run]);
}

// ---------- Top bar ----------

const PENALTY_LABELS: Record<Penalty, string> = { off: 'Free', half: '−½ Value', full: '−Value' };

function HostBar({ game, clueSet, run, storage, muted, toggleMute }: {
  game: JeopardyGame;
  clueSet: ClueSet | null;
  run: Act;
  storage: string | null;
  muted: boolean;
  toggleMute: () => void;
}) {
  const confirmNewGame = () => {
    if (window.confirm('Start a new game? Everyone stays, Scores go back to 0, every Clue becomes available again, and you can choose a Clue Set.'))
      run((g) => newJeopardyGame(g));
  };
  return (
    <header className="jp-topbar">
      <span className="jp-title">Genshin Jeopardy · Host</span>
      {storage === 'this-browser' && <span className="jp-warn">Server store not set up: Contestants can’t connect</span>}
      <nav>
        {game.started && (
          <>
            <button className={game.round === 1 && !game.showFinal ? '' : 'ghost'} onClick={() => run((g) => goToRound(g, 1))}>Round 1</button>
            {hasRound2(clueSet) && (
              <button className={game.round === 2 && !game.showFinal ? '' : 'ghost'} onClick={() => run((g) => goToRound(g, 2))}>Round 2</button>
            )}
            <button className={game.showFinal ? '' : 'ghost'} onClick={() => run((g) => setShowFinal(g, !g.showFinal))}>Final Scores</button>
            <button className="ghost" disabled={!game.beforeLastJudgement} onClick={() => run((g) => undoJudgement(g))}>Undo</button>
          </>
        )}
        <span className="jp-timer-setting" title="Seconds to Buzz after 0. Answering is always 5 seconds.">
          Buzz Timer
          {TIMER_CHOICES.map((s) => (
            <button key={s} className={timerMs(game) === s * 1000 ? '' : 'ghost'} onClick={() => run((g) => setTimerSeconds(g, s))}>{s}s</button>
          ))}
        </span>
        <span className="jp-timer-setting" title="What a wrong Response costs. Contestants see this.">
          Wrong Response
          {PENALTIES.map((p) => (
            <button key={p} className={game.penalty === p ? '' : 'ghost'} onClick={() => run((g) => setPenalty(g, p))}>{PENALTY_LABELS[p]}</button>
          ))}
        </span>
        <Link to="/author" target="_blank" className="jp-link">Clue Sets ↗</Link>
        <button className="ghost" onClick={toggleMute}>{muted ? '🔇' : '🔊'}</button>
        <button className="ghost" onClick={confirmNewGame}>New Game</button>
      </nav>
    </header>
  );
}

// ---------- Lobby ----------

/**
 * Every Clue Set, with its Round 1 Categories and first Clue, so similar ones can be told apart. Choosing one asks for
 * its passcode, unless this PC already knows it.
 */
function LobbyPicker({ game, settings, updateSettings, unlocked, run }: {
  game: JeopardyGame;
  settings: Settings;
  updateSettings: SettingsUpdate;
  unlocked: (id: string) => boolean;
  run: Act;
}) {
  const entries = settings.clueSets;
  const [sets, setSets] = useState<Record<string, ClueSet | null>>({});
  const [asking, setAsking] = useState<ClueSetEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = (e: ClueSetEntry) => {
    if (!unlocked(e.id)) return setAsking(e);
    setAsking(null);
    run((g) => chooseClueSet(g, e.id));
  };
  const ids = entries.map((e) => e.id).join(',');
  useEffect(() => {
    let alive = true;
    Promise.all(entries.map(async (e) => [e.id, await readOnce<ClueSet>(setDocName(e.id))] as const)).then((pairs) => {
      if (alive) setSets(Object.fromEntries(pairs));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  if (entries.length === 0)
    return (
      <div className="jp-lobby-stage">
        <h2>No Clue Sets yet</h2>
        <p><Link to="/author">Make one on the Clue Sets page</Link>.</p>
      </div>
    );
  return (
    <div className="jp-picker">
      <h2>Choose a Clue Set</h2>
      {asking && (
        <PasscodeForm
          key={asking.id}
          name={asking.name}
          expected={passcodeOf(settings, asking.id)}
          onCancel={() => setAsking(null)}
          onUnlock={async (hash, isNew) => {
            const failed = isNew ? await updateSettings((s) => (s ? setClueSetPasscode(s, asking.id, hash) : 'Not loaded.')) : null;
            setError(failed);
            if (failed) return;
            rememberPasscode(asking.id, hash);
            setAsking(null);
            run((g) => chooseClueSet(g, asking.id));
          }}
        />
      )}
      {error && <p className="jp-warn">{error}</p>}
      <div className="jp-picker-list">
        {entries.map((e) => {
          const set = sets[e.id];
          const first = set ? firstClue(set) : null;
          const chosen = game.clueSetId === e.id;
          return (
            <button key={e.id} className={`jp-picker-card ${chosen ? 'jp-chosen' : ''}`} onClick={() => choose(e)} aria-pressed={chosen}>
              <span className="jp-picker-name">{unlocked(e.id) ? '' : '🔒 '}{e.name}</span>
              {set === undefined ? (
                <span className="jp-picker-cats">Loading…</span>
              ) : set === null ? (
                <span className="jp-picker-cats">Couldn’t load this Clue Set.</span>
              ) : (
                <>
                  <span className="jp-picker-cats">{set.rounds[1].map((c) => c.name).join(' · ')}</span>
                  <span className="jp-picker-first">
                    <span className="jp-picker-label">First Clue: {set.rounds[1][0]?.name} {formatMora(1)}</span>
                    {!first || (first.kind === 'text' ? !first.text.trim() : !first.mediaUrl.trim()) ? (
                      <em>(not written)</em>
                    ) : (
                      <>
                        {first.kind === 'image' && <img src={first.mediaUrl} alt="" />}
                        {first.kind === 'audio' && <span>🔊 audio</span>}
                        {first.text.trim() && <span>{first.text}</span>}
                      </>
                    )}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BeginBox({ game, entries, run }: { game: JeopardyGame; entries: ClueSetEntry[]; run: Act }) {
  const chosen = entries.find((e) => e.id === game.clueSetId);
  return (
    <section className="jp-controls-box">
      <h2>Lobby</h2>
      <p>{chosen ? <>Clue Set: <strong>{chosen.name}</strong></> : 'Choose a Clue Set.'}</p>
      <p>{game.contestants.length} of {MAX_CONTESTANTS} Contestants. They join at <strong>{location.host}</strong></p>
      <label className="jp-toggle">
        <input type="checkbox" checked={game.teamsOn} onChange={(e) => {
          const on = e.target.checked;
          run((g) => setTeamsOn(g, on));
        }} />
        Play in Teams
      </label>
      {game.teamsOn && <TeamManager game={game} run={run} />}
      <button
        className="jp-big"
        disabled={!chosen || game.contestants.length === 0 || (game.teamsOn && game.contestants.some((c) => !teamOf(game, c.deviceId)))}
        onClick={() => run((g) => begin(g))}
      >
        Begin game
      </button>
      {game.teamsOn && game.contestants.some((c) => !teamOf(game, c.deviceId)) && <p className="jp-panel-hint">Everyone needs a Team first.</p>}
    </section>
  );
}

/** Rename, add and delete Teams. Contestants pick their own; the Host can move them in the scoreboard below. */
function TeamManager({ game, run }: { game: JeopardyGame; run: Act }) {
  return (
    <div className="jp-team-manager">
      {game.teams.map((t) => (
        <TeamNameField key={t.id} t={t} run={run} />
      ))}
      <button className="ghost" disabled={game.teams.length >= MAX_TEAMS} onClick={() => run((g) => addTeam(g))}>+ Add Team</button>
    </div>
  );
}

function TeamNameField({ t, run }: { t: Team; run: Act }) {
  const [draft, setDraft] = useState(t.name);
  useEffect(() => setDraft(t.name), [t.name]);
  const save = () => draft.trim() && draft !== t.name && run((g) => renameTeam(g, t.id, draft));
  return (
    <span className="jp-team-name-field" style={{ '--c': t.color } as CSSProperties}>
      <span className="jp-score-dot" />
      <input
        value={draft}
        aria-label={`Team name: ${t.name}`}
        maxLength={20}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </span>
  );
}

// ---------- The Clue in play ----------

const HIDE_KEY = 'jeopardy:hide-response';

function ClueControls({ game, clue, clueSet, run }: { game: JeopardyGame; clue: OpenClue; clueSet: ClueSet | null; run: Act }) {
  const found = findClue(clueSet, clue.id);
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === '1');
  const toggleHidden = () => {
    localStorage.setItem(HIDE_KEY, hidden ? '0' : '1');
    setHidden(!hidden);
  };
  const responder = byId(game, clue.responder);
  return (
    <section className="jp-controls-box">
      <div className="jp-response-box">
        <span className="jp-response-box-label">Correct Response</span>
        <button className="jp-eye" onClick={toggleHidden} title={hidden ? 'Show the Correct Response' : 'Hide the Correct Response (for screen sharing)'}>
          {hidden ? '👁 Show' : '👁 Hide'}
        </button>
        <div className="jp-response-box-text">
          {hidden ? '••••••' : found?.clue.response || (found?.clue.responseImageUrl ? '' : '(no Correct Response written)')}
        </div>
        {!hidden && found?.clue.responseImageUrl && <img className="jp-response-box-img" src={found.clue.responseImageUrl} alt="" />}
      </div>

      {clue.stage === 'reading' && <button className="jp-big jp-start" onClick={() => run((g, t) => start(g, t))}>Start <kbd>Space</kbd></button>}
      {clue.stage === 'open' && <OpenStatus game={game} clue={clue} />}
      {clue.stage === 'deciding' && <p className="jp-stage-note">Deciding…</p>}
      {clue.stage === 'answering' && (
        <>
          <p className="jp-stage-note" style={{ '--c': responder && colorOf(game, responder) } as CSSProperties}>
            <strong className="jp-c">{responder?.name}</strong> is answering
          </p>
          <div className="jp-judge">
            <button className="jp-correct" onClick={() => run((g) => judgeCorrect(g))}>Correct <kbd>C</kbd></button>
            <button className="jp-wrong" onClick={() => run((g, t) => judgeWrong(g, t))}>Wrong <kbd>W</kbd></button>
          </div>
        </>
      )}
      {found?.clue.kind === 'audio' && clue.stage !== 'revealed' && (
        <button className="ghost" onClick={() => run((g) => playAudioAgain(g))}>♪ Play again for everyone</button>
      )}
      <button className={clue.stage === 'revealed' ? 'jp-big' : 'ghost'} onClick={() => run((g) => backToBoard(g))}>
        Back to board {clue.stage === 'revealed' ? <kbd>Space</kbd> : <kbd>Esc</kbd>}
      </button>
    </section>
  );
}

/** The Host's view of the Countdown, by their own clock: Contestants' 0s come a little later than this. */
function OpenStatus({ game, clue }: { game: JeopardyGame; clue: OpenClue }) {
  const now = useServerClock(true);
  const t = now - clue.openedAt! - COUNTDOWN_MS;
  const left = Math.ceil((buzzWindowMs(game) - t) / 1000);
  return <p className="jp-stage-note">{t < 0 ? 'Countdown…' : left > 0 ? `Buzzers open · ${left}s` : 'Waiting for the last buzzers…'}</p>;
}

/** Beside each Contestant: their ± (solo only), the Team they're on (Teams only), and remove. */
function ContestantControls({ game, c, step, run }: { game: JeopardyGame; c: Contestant; step: number; run: Act }) {
  const team = teamOf(game, c.deviceId);
  return (
    <span className="jp-score-adjust">
      {!game.teamsOn && (
        <>
          <button title={`Take ${formatMora(step)} from ${c.name}`} onClick={() => run((g) => adjustScore(g, c.deviceId, -step))}>−{formatMora(step)}</button>
          <button title={`Give ${c.name} ${formatMora(step)}`} onClick={() => run((g) => adjustScore(g, c.deviceId, step))}>+{formatMora(step)}</button>
        </>
      )}
      {game.teamsOn && (
        <select
          className="jp-move"
          aria-label={`Team for ${c.name}`}
          value={team?.id ?? ''}
          onChange={(e) => {
            // Read the choice now: the rule runs later, after the select has re-rendered.
            const teamId = e.target.value;
            if (teamId) run((g) => moveToTeam(g, c.deviceId, teamId));
          }}
        >
          {!team && <option value="">Move to…</option>}
          {game.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      <button
        className="jp-remove"
        title={`Remove ${c.name}`}
        onClick={() =>
          window.confirm(`Remove ${c.name} from the game? ${game.teamsOn ? 'Their Team keeps its Score.' : 'Their Score goes with them.'}`) &&
          run((g, t) => removeContestant(g, c.deviceId, t))
        }
      >
        ×
      </button>
    </span>
  );
}

/** Beside each Team: its ±, and delete once nobody is on it. */
function TeamControls({ game, t, step, run }: { game: JeopardyGame; t: Team; step: number; run: Act }) {
  const empty = !game.contestants.some((c) => c.teamId === t.id);
  return (
    <span className="jp-score-adjust">
      <button title={`Take ${formatMora(step)} from ${t.name}`} onClick={() => run((g) => adjustTeamScore(g, t.id, -step))}>−{formatMora(step)}</button>
      <button title={`Give ${t.name} ${formatMora(step)}`} onClick={() => run((g) => adjustTeamScore(g, t.id, step))}>+{formatMora(step)}</button>
      {empty && (
        <button className="jp-remove" title={`Delete ${t.name}`} onClick={() => window.confirm(`Delete ${t.name}? Its Score goes with it.`) && run((g) => deleteTeam(g, t.id))}>
          ×
        </button>
      )}
    </span>
  );
}
