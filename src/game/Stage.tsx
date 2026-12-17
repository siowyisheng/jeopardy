// What both the Host and every Contestant see: the Clue Board, the Clue being played, Reaction Times and Scores.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { serverNow } from '../shared/sharedDoc';
import { findClue, isAuthored, type ClueSet } from './clueSets';
import {
  ANSWER_MS, CATEGORY_COUNT, VALUES, clueId, colorOf, formatMora, formatReaction, teamOf,
  type Contestant, type JeopardyGame, type OpenClue, type Team,
} from './rules';
import { MORA_ICON } from './useJeopardy';

/** A server-aligned clock that ticks while `running`. */
export function useServerClock(running: boolean, everyMs = 100) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!running) return;
    setNow(serverNow());
    const t = setInterval(() => setNow(serverNow()), everyMs);
    return () => clearInterval(t);
  }, [running, everyMs]);
  return running ? now : serverNow();
}

export const byId = (game: JeopardyGame, id: string | undefined) => game.contestants.find((c) => c.deviceId === id);

// ---------- The Clue Board ----------

export function ClueBoard({ game, clueSet, onPick, onReopen }: {
  game: JeopardyGame;
  clueSet: ClueSet | null;
  onPick?: (id: string, value: number) => void;
  onReopen?: (id: string) => void;
}) {
  const categories = clueSet?.rounds[game.round];
  const values = VALUES[game.round];
  return (
    <div className="jp-board jp-slide-from-left">
      {Array.from({ length: CATEGORY_COUNT }, (_, c) => (
        <div key={`h${c}`} className="jp-tile jp-category" style={{ gridColumn: c + 1, gridRow: 1 }}>
          {categories?.[c]?.name ?? ''}
        </div>
      ))}
      {values.map((value, row) =>
        Array.from({ length: CATEGORY_COUNT }, (_, c) => {
          const id = clueId(game.round, c, row);
          const used = game.used.includes(id);
          const content = !used && (
            <>
              <img src={MORA_ICON} alt="" />
              {formatMora(value)}
            </>
          );
          const style = { gridColumn: c + 1, gridRow: row + 2 };
          if (!onPick) return <div key={id} className={`jp-tile jp-value ${used ? 'jp-used' : ''}`} style={style}>{content}</div>;
          return (
            <button
              key={id}
              className={`jp-tile jp-value jp-pickable ${used ? 'jp-used' : ''}`}
              style={style}
              onClick={() => !used && onPick(id, value)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (used && onReopen && window.confirm('Re-open this Clue?')) onReopen(id);
              }}
              title={used ? 'Played. Right-click to re-open.' : undefined}
            >
              {content}
            </button>
          );
        }),
      )}
    </div>
  );
}

// ---------- One Clue ----------

/** The Clue as everyone sees it. `children` go in the bottom bar (the Host's buttons). */
export function ClueView({ game, clue, clueSet, children }: {
  game: JeopardyGame;
  clue: OpenClue;
  clueSet: ClueSet | null;
  children?: ReactNode;
}) {
  const found = findClue(clueSet, clue.id);
  const winner = byId(game, clue.correctBy);
  const revealed = clue.stage === 'revealed';
  return (
    <div className="jp-clue jp-slide-from-right">
      <div className="jp-clue-head">
        {found?.category.name} · <img src={MORA_ICON} alt="" /> {formatMora(clue.value)}
      </div>
      <div className="jp-clue-body">
        {!clueSet ? (
          <p className="jp-clue-text jp-clue-loading">Loading…</p>
        ) : !found || (!isAuthored(found.clue) && !revealed) ? (
          <p className="jp-clue-text">This Clue hasn’t been written yet.</p>
        ) : revealed ? (
          <div className="jp-response">
            <div className="jp-response-label">{winner ? `${winner.name} got it! +${formatMora(clue.value)}` : 'Nobody got it.'}</div>
            {found.clue.responseImageUrl ? (
              <div className="jp-response-pair">
                <img className="jp-clue-img jp-response-img" src={found.clue.responseImageUrl} alt="" />
                {found.clue.response.trim() && <div className="jp-response-text">{found.clue.response}</div>}
              </div>
            ) : (
              <div className="jp-response-text">{found.clue.response || '(no Correct Response written)'}</div>
            )}
          </div>
        ) : found.clue.kind === 'text' ? (
          <p className="jp-clue-text">{found.clue.text}</p>
        ) : found.clue.kind === 'image' ? (
          <div className="jp-clue-pair">
            <img className="jp-clue-img" src={found.clue.mediaUrl} alt="" />
            {found.clue.text.trim() && <p className="jp-clue-text jp-clue-caption">{found.clue.text}</p>}
          </div>
        ) : found.clue.text.trim() ? (
          <div className="jp-clue-pair">
            <AudioClue url={found.clue.mediaUrl} plays={clue.audioPlays} small />
            <p className="jp-clue-text">{found.clue.text}</p>
          </div>
        ) : (
          <AudioClue url={found.clue.mediaUrl} plays={clue.audioPlays} />
        )}
      </div>
      <ResponderBanner game={game} clue={clue} />
      {children && <div className="jp-clue-foot">{children}</div>}
    </div>
  );
}

/** Plays an audio Clue on this PC each time the Host plays it for everyone. */
function AudioClue({ url, plays, small }: { url: string; plays: number; small?: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  const play = () => {
    const el = ref.current;
    if (!el) return;
    el.currentTime = 0;
    el.play().then(() => setBlocked(false), () => setBlocked(true));
  };
  useEffect(play, [url, plays]);
  return (
    <div className={small ? 'jp-audio jp-audio-small' : 'jp-audio'}>
      <div className="jp-audio-icon">♪</div>
      <audio ref={ref} src={url} />
      {blocked && <button onClick={play}>Click to play the sound</button>}
    </div>
  );
}

function ResponderBanner({ game, clue }: { game: JeopardyGame; clue: OpenClue }) {
  const answering = clue.stage === 'answering';
  const now = useServerClock(answering);
  const responder = answering ? byId(game, clue.responder) : undefined;
  if (clue.stage === 'deciding') return <div className="jp-deciding">Deciding…</div>;
  if (!responder) return null;
  return (
    <div className="jp-responder" style={{ '--c': colorOf(game, responder) } as CSSProperties}>
      <span className="jp-responder-name">{responder.name}</span>
      <span className="jp-responder-time">{Math.max(0, Math.ceil((clue.pickedAt! + ANSWER_MS - now) / 1000))}</span>
    </div>
  );
}

/** Everyone's Reaction Time for the current Countdown, fastest first, once the Responder is picked. */
export function ReactionTimes({ game, clue }: { game: JeopardyGame; clue: OpenClue }) {
  if (clue.stage !== 'answering' && clue.stage !== 'revealed') return null;
  if (clue.buzzes.length === 0) return null;
  const sorted = [...clue.buzzes].sort((a, b) => Number(!!a.late) - Number(!!b.late) || a.reactionMs - b.reactionMs);
  return (
    <ol className="jp-reactions" aria-label="Reaction Times">
      {sorted.map((b) => {
        const c = byId(game, b.deviceId);
        if (!c) return null;
        return (
          <li key={b.deviceId} style={{ '--c': colorOf(game, c) } as CSSProperties} className={b.deviceId === clue.responder ? 'jp-fastest' : ''}>
            <span className="jp-reaction-name">{c.name}</span>
            <span className="jp-reaction-time">{formatReaction(b.reactionMs)}</span>
            {b.late && <span className="jp-reaction-late" title="Reached the server after the Responder was picked">late</span>}
            {b.newRecord && <span className="jp-new-record" title="The fastest Buzz of this game so far">NEW RECORD!</span>}
          </li>
        );
      })}
    </ol>
  );
}

// ---------- Scores ----------

/** What a Contestant is doing on the current Clue, for the scoreboard. */
function statusOf(game: JeopardyGame, c: Contestant) {
  const clue = game.current;
  if (!clue) return '';
  const buzzed = clue.buzzes.find((b) => b.deviceId === c.deviceId);
  if (clue.wrong.includes(c.deviceId)) return '✗';
  if (clue.responder === c.deviceId) return 'answering';
  if (buzzed) return formatReaction(buzzed.reactionMs);
  return '';
}

/**
 * One row per Contestant, or with Teams on, one row per Team with its members under it.
 * `extra` and `teamExtra` add controls to a row (the Host's ±, move and remove).
 */
export function ScoreList({ game, me, extra, teamExtra }: {
  game: JeopardyGame;
  me?: string;
  extra?: (c: Contestant) => ReactNode;
  teamExtra?: (t: Team) => ReactNode;
}) {
  const row = (c: Contestant, withScore: boolean) => {
    const status = statusOf(game, c);
    return (
      <li key={c.deviceId} className={`${c.deviceId === me ? 'jp-me' : ''} ${withScore ? '' : 'jp-member'}`} style={{ '--c': colorOf(game, c) } as CSSProperties}>
        {withScore && <span className="jp-score-dot" />}
        <span className="jp-score-name">{c.name}</span>
        {status && <span className="jp-score-status">{status}</span>}
        {withScore && <span className="jp-score-value"><img src={MORA_ICON} alt="" /> {formatMora(c.score)}</span>}
        {extra?.(c)}
      </li>
    );
  };
  if (!game.teamsOn) return <ul className="jp-scorelist">{game.contestants.map((c) => row(c, true))}</ul>;
  const unassigned = game.contestants.filter((c) => !teamOf(game, c.deviceId));
  return (
    <div className="jp-teamlist">
      {game.teams.map((t) => (
        <ul key={t.id} className="jp-scorelist jp-team" style={{ '--c': t.color } as CSSProperties}>
          <li className="jp-team-head">
            <span className="jp-score-dot" />
            <span className="jp-score-name">{t.name}</span>
            <span className="jp-score-value"><img src={MORA_ICON} alt="" /> {formatMora(t.score)}</span>
            {teamExtra?.(t)}
          </li>
          {game.contestants.filter((c) => c.teamId === t.id).map((c) => row(c, false))}
        </ul>
      ))}
      {unassigned.length > 0 && (
        <ul className="jp-scorelist jp-team jp-unassigned">
          <li className="jp-team-head"><span className="jp-score-name">No Team yet</span></li>
          {unassigned.map((c) => row(c, false))}
        </ul>
      )}
    </div>
  );
}

interface Placing { key: string; name: string; color: string; score: number; members?: string[] }

export function FinalScores({ game }: { game: JeopardyGame }) {
  const entries: Placing[] = game.teamsOn
    ? game.teams.map((t) => ({
        key: t.id, name: t.name, color: t.color, score: t.score,
        members: game.contestants.filter((c) => c.teamId === t.id).map((c) => c.name),
      }))
    : game.contestants.map((c) => ({ key: c.deviceId, name: c.name, color: c.color, score: c.score }));
  // Equal Scores share a place (1, 1, 3), so a tie never looks like a loss.
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  const ranked = sorted.map((e) => ({ e, place: sorted.findIndex((x) => x.score === e.score) + 1 }));
  const at = (place: number) => ranked.filter((r) => r.place === place).map((r) => r.e);
  const rest = ranked.filter((r) => r.place > 3);
  return (
    <div className="jp-final jp-slide-from-right">
      <h2>Final Scores</h2>
      <div className="jp-podium">
        {[2, 1, 3].map((place) => {
          const group = at(place);
          return group.length === 0 ? (
            <div key={place} />
          ) : (
            <div key={place} className={`jp-step jp-step-${place}`} style={{ '--c': group[0].color } as CSSProperties}>
              {group.map((e) => (
                <div key={e.key} className="jp-step-entry" style={{ '--c': e.color } as CSSProperties}>
                  <div className="jp-step-name">{e.name}</div>
                  {e.members && <div className="jp-step-members">{e.members.join(' · ')}</div>}
                  <div className="jp-step-score"><img src={MORA_ICON} alt="" /> {formatMora(e.score)}</div>
                </div>
              ))}
              <div className="jp-step-block">{place}</div>
            </div>
          );
        })}
      </div>
      {rest.length > 0 && (
        <ol className="jp-rest">
          {rest.map(({ e, place }) => (
            <li key={e.key} value={place} style={{ color: e.color }}>{e.name}: {formatMora(e.score)}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The main area: Final Scores, the Clue in play, or the Clue Board. */
export function StageArea({ children }: { children: ReactNode }) {
  return <main className="jp-stage">{children}</main>;
}
