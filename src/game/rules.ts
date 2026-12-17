// Genshin Jeopardy over voice chat: the live game. Every change is a pure function (game, ...) => new game | refusal.
//
// Buzzing: when the Host clicks Start, each Contestant's PC counts up from -2.000s to its own 0 (it starts counting
// when it learns of Start, so slow connections don't matter). A Buzz carries the Contestant's Reaction Time: how long
// after their own 0 they pressed. Buzzes are collected on the server apart from this game (api/buzz.ts), stamped with
// when they arrived. The first one to arrive starts Deciding: 0.75s in which later-arriving Buzzes still count.
// Then the lowest Reaction Time responds.

export type RoundNumber = 1 | 2;
export const ROUNDS: readonly RoundNumber[] = [1, 2];

/** Clue Values in millions of Mora, top row to bottom row. */
export const VALUES: Record<RoundNumber, readonly number[]> = {
  1: [1, 2, 3, 4, 5],
  2: [2, 4, 6, 8, 10],
};
export const CATEGORY_COUNT = 6;

/** Seconds the Host can choose for the Buzz Timer. */
export const TIMER_CHOICES = [5, 10, 15, 30] as const;
export const DEFAULT_TIMER_SECONDS = 5;
/** Seconds to answer once picked as Responder, whatever the Buzz Timer is. */
export const ANSWER_SECONDS = 5;
export const ANSWER_MS = ANSWER_SECONDS * 1000;
/** The Countdown runs from -COUNTDOWN_MS up to each Contestant's own 0. */
export const COUNTDOWN_MS = 2000;
/** How long the buzzer stays disabled after a press before 0. */
export const LOCKOUT_MS = 250;
/** How long after the first Buzz reaches the server other Buzzes are still collected. */
export const DECIDING_MS = 750;
/**
 * Contestants learn of Start up to a poll (0.4s) plus their ping later than the Host, so their own Buzz Timer ends
 * up to that much later too. An unanswered Clue only ends this long after the Host's estimate of the Buzz Timer.
 */
export const TIME_UP_GRACE_MS = 1000;
export const MAX_CONTESTANTS = 9;
export const MAX_TEAMS = 9;
/** Suggested Team names, in order. */
export const TEAM_NAMES = ['Mondstadt', 'Liyue', 'Inazuma', 'Sumeru', 'Fontaine', 'Natlan', 'Snezhnaya', 'Nod-Krai', "Khaenri'ah"];

/** The Wrong Response Penalty: how much of the Value a wrong Response costs. */
export type Penalty = 'off' | 'half' | 'full';
export const PENALTIES: readonly Penalty[] = ['off', 'half', 'full'];

/** Contestant colors, assigned in join order: the seven elements, then extras. */
export const PALETTE = ['#ef7a35', '#3fa9f5', '#4fd1a5', '#b07ce8', '#9ccb3b', '#8fdcef', '#f5b72e', '#ff7fb0', '#e8e2d4'];

export interface Contestant {
  deviceId: string;
  name: string;
  color: string;
  /** In millions of Mora. May be negative, or a half-million. Unused while Teams are on. */
  score: number;
  /** The Team they play for, when Teams are on. */
  teamId?: string;
}

export interface Team {
  id: string;
  name: string;
  color: string;
  /** In millions of Mora. */
  score: number;
}

export type Stage =
  | 'reading' // Clue on screen, Start not clicked yet
  | 'open' // Countdown running or buzzers open: nobody has Buzzed yet
  | 'deciding' // the first Buzz arrived; collecting others until decideAt
  | 'answering' // the Responder has been picked; Host judges
  | 'revealed'; // Response on screen

/** A Buzz as the server collected it: `at` is the server time it arrived. */
export interface ServerBuzz {
  deviceId: string;
  reactionMs: number;
  at: number;
}

export interface BuzzRecord {
  deviceId: string;
  /** Milliseconds after this Contestant's own 0, measured on their PC. */
  reactionMs: number;
  /** True for a Buzz that arrived after the Responder was picked: shown, but it never responds. */
  late?: boolean;
  /** True for the Buzz that set a new Game Record. */
  newRecord?: boolean;
}

/** The Game Record: the fastest Buzz of this game, with the Contestant's name as it was then. */
export interface GameRecord {
  deviceId: string;
  name: string;
  reactionMs: number;
}

export interface OpenClue {
  id: string;
  value: number;
  stage: Stage;
  /** Counts the Countdowns run on this Clue (Start, then one after each wrong Response). Buzzes name the one they answer. */
  window: number;
  /** Server time the Host started the current Countdown. */
  openedAt?: number;
  /** Buzzes for the current Countdown, copied in once the Responder is picked. */
  buzzes: BuzzRecord[];
  /** Server time Deciding ends. */
  decideAt?: number;
  responder?: string;
  /** Server time the Responder was picked; their 5 seconds start here. */
  pickedAt?: number;
  /** Contestants who responded wrongly to this Clue. */
  wrong: string[];
  correctBy?: string;
  /** Bumped each time the Host plays an audio Clue, so every PC plays it. */
  audioPlays: number;
}

export interface JeopardyGame {
  id: string;
  /** False while in the Lobby. */
  started: boolean;
  clueSetId: string | null;
  round: RoundNumber;
  contestants: Contestant[];
  /** Devices the Host removed. They must choose to join again. */
  removed: string[];
  /** Ids of Clues already picked. */
  used: string[];
  current: OpenClue | null;
  showFinal: boolean;
  timerSeconds: number;
  penalty: Penalty;
  teamsOn: boolean;
  /** Kept while Teams are off, so turning them back on restores them. */
  teams: Team[];
  /** The fastest Buzz since Begin game, or null before the first. Undo never changes it. */
  record: GameRecord | null;
  /** The game as it was just before the last Correct/Wrong, for Undo. */
  beforeLastJudgement: Omit<JeopardyGame, 'beforeLastJudgement'> | null;
}

type Result = JeopardyGame | string;

export const clueId = (round: RoundNumber, category: number, row: number) => `${round}-${category}-${row}`;

/** Names the server's list of Buzzes for the current Countdown. */
export const buzzKey = (game: JeopardyGame) => (game.current ? `${game.id}-${game.current.id}-${game.current.window}` : '');

/** Milliseconds for the Buzz Timer, counted from 0. */
export const timerMs = (game: Pick<JeopardyGame, 'timerSeconds'>) => game.timerSeconds * 1000;

/** Every Countdown after a wrong Response on a Clue gives this long to Buzz, whatever the Buzz Timer is set to. */
export const AFTER_WRONG_MS = 5000;

/** How long the current Countdown gives to Buzz: the Buzz Timer for a Clue's first, 5s once anyone has responded wrongly. */
export const buzzWindowMs = (game: Pick<JeopardyGame, 'timerSeconds' | 'current'>) =>
  game.current && game.current.wrong.length > 0 ? AFTER_WRONG_MS : timerMs(game);

/** A New Game keeps the Contestants, Teams and settings of `previous`; Scores go back to 0. */
export function newJeopardyGame(previous?: JeopardyGame): JeopardyGame {
  return {
    id: Math.random().toString(36).slice(2, 8) + Date.now().toString(36),
    started: false,
    clueSetId: previous?.clueSetId ?? null,
    round: 1,
    contestants: (previous?.contestants ?? []).map((c) => ({ ...c, score: 0 })),
    removed: previous?.removed ?? [],
    used: [],
    current: null,
    showFinal: false,
    timerSeconds: previous?.timerSeconds ?? DEFAULT_TIMER_SECONDS,
    penalty: previous?.penalty ?? 'off',
    teamsOn: previous?.teamsOn ?? false,
    teams: (previous?.teams ?? []).map((t) => ({ ...t, score: 0 })),
    record: null,
    beforeLastJudgement: null,
  };
}

/** Fills in settings missing from games saved before they existed. */
export const withDefaults = (game: JeopardyGame): JeopardyGame => ({
  ...game,
  penalty: game.penalty ?? 'off',
  teamsOn: game.teamsOn ?? false,
  teams: game.teams ?? [],
  record: game.record ?? null,
});

const contestant = (game: JeopardyGame, deviceId: string) => game.contestants.find((c) => c.deviceId === deviceId);

/** The Team a Contestant plays for, while Teams are on. */
export const teamOf = (game: JeopardyGame, deviceId: string | undefined): Team | undefined => {
  if (!game.teamsOn) return undefined;
  const id = contestant(game, deviceId ?? '')?.teamId;
  return game.teams.find((t) => t.id === id);
};

/** A Contestant's color: their Team's while Teams are on. */
export const colorOf = (game: JeopardyGame, c: Contestant) => teamOf(game, c.deviceId)?.color ?? c.color;

/** The Score a Contestant plays for: their Team's while Teams are on. */
export const scoreOf = (game: JeopardyGame, c: Contestant) => (game.teamsOn ? teamOf(game, c.deviceId)?.score ?? 0 : c.score);

/** Adds `delta` to the Score the Contestant plays for. */
function addScore(game: JeopardyGame, deviceId: string, delta: number): JeopardyGame {
  if (game.teamsOn) {
    const team = teamOf(game, deviceId);
    return team ? { ...game, teams: game.teams.map((t) => (t.id === team.id ? { ...t, score: t.score + delta } : t)) } : game;
  }
  return { ...game, contestants: game.contestants.map((c) => (c.deviceId === deviceId ? { ...c, score: c.score + delta } : c)) };
}

const betweenClues = (game: JeopardyGame) => !['open', 'deciding', 'answering'].includes(game.current?.stage ?? '');

export function setPenalty(game: JeopardyGame, penalty: Penalty): Result {
  if (!PENALTIES.includes(penalty)) return 'Pick off, half or full.';
  if (!betweenClues(game)) return 'Change the Wrong Response Penalty between Clues.';
  return { ...game, penalty };
}

/** What a wrong Response on a Clue of this Value costs. */
export const penaltyFor = (game: JeopardyGame, value: number) => (game.penalty === 'full' ? value : game.penalty === 'half' ? value / 2 : 0);

export function setTimerSeconds(game: JeopardyGame, seconds: number): Result {
  if (!(TIMER_CHOICES as readonly number[]).includes(seconds)) return 'Pick 5, 10, 15 or 30 seconds.';
  if (!betweenClues(game)) return 'Change the Buzz Timer between Clues.';
  return { ...game, timerSeconds: seconds };
}

// ---------- Lobby and Contestants ----------

/** Joins this device, or re-joins after being removed. Joining is allowed mid-game, at 0 Mora. */
export function join(game: JeopardyGame, deviceId: string, name: string): Result {
  const clean = name.trim().slice(0, 20);
  if (!clean) return 'Enter a name.';
  if (contestant(game, deviceId)) return 'Already joined.';
  if (game.contestants.length >= MAX_CONTESTANTS) return 'The game is full.';
  const taken = new Set(game.contestants.map((c) => c.color));
  const color = PALETTE.find((p) => !taken.has(p)) ?? PALETTE[game.contestants.length % PALETTE.length];
  return {
    ...game,
    removed: game.removed.filter((id) => id !== deviceId),
    contestants: [...game.contestants, { deviceId, name: clean, color, score: 0 }],
  };
}

export function rename(game: JeopardyGame, deviceId: string, name: string): Result {
  const clean = name.trim().slice(0, 20);
  if (!clean) return 'Enter a name.';
  if (game.started) return 'Names can only change in the Lobby.';
  if (!contestant(game, deviceId)) return 'Join first.';
  return { ...game, contestants: game.contestants.map((c) => (c.deviceId === deviceId ? { ...c, name: clean } : c)) };
}

export function leave(game: JeopardyGame, deviceId: string): Result {
  if (game.started) return 'You can only leave in the Lobby.';
  if (!contestant(game, deviceId)) return 'Not in the game.';
  return { ...game, contestants: game.contestants.filter((c) => c.deviceId !== deviceId) };
}

// ---------- Teams ----------

export function setTeamsOn(game: JeopardyGame, on: boolean): Result {
  if (game.started) return 'Teams can only be turned on or off in the Lobby.';
  if (!on) return { ...game, teamsOn: false };
  const g = { ...game, teamsOn: true };
  return g.teams.length > 0 ? g : addTeam(addTeam(g) as JeopardyGame);
}

export function addTeam(game: JeopardyGame): Result {
  if (game.teams.length >= MAX_TEAMS) return `At most ${MAX_TEAMS} Teams.`;
  const colors = new Set(game.teams.map((t) => t.color));
  // Skip a suggestion already in use, even inside a renamed Team ("Liyue Qixing" uses up "Liyue").
  const used = (n: string) => game.teams.some((t) => t.name.toLowerCase().includes(n.toLowerCase()));
  const name = TEAM_NAMES.find((n) => !used(n)) ?? `Team ${game.teams.length + 1}`;
  const color = PALETTE.find((p) => !colors.has(p)) ?? PALETTE[game.teams.length % PALETTE.length];
  const id = Math.random().toString(36).slice(2, 8);
  return { ...game, teams: [...game.teams, { id, name, color, score: 0 }] };
}

export function renameTeam(game: JeopardyGame, teamId: string, name: string): Result {
  const clean = name.trim().slice(0, 20);
  if (!clean) return 'Give the Team a name.';
  if (!game.teams.some((t) => t.id === teamId)) return 'No such Team.';
  return { ...game, teams: game.teams.map((t) => (t.id === teamId ? { ...t, name: clean } : t)) };
}

/** Deletes a Team nobody is on. Its Score goes with it. */
export function deleteTeam(game: JeopardyGame, teamId: string): Result {
  if (game.contestants.some((c) => c.teamId === teamId)) return 'Move everyone off this Team first.';
  return { ...game, teams: game.teams.filter((t) => t.id !== teamId) };
}

/** A Contestant picks their Team: in the Lobby, or once when joining after the game has begun. */
export function chooseTeam(game: JeopardyGame, deviceId: string, teamId: string): Result {
  const c = contestant(game, deviceId);
  if (!c) return 'Join first.';
  if (!game.teamsOn) return 'Teams are off.';
  if (!game.teams.some((t) => t.id === teamId)) return 'No such Team.';
  if (game.started && teamOf(game, deviceId)) return 'Only the Host can move you to another Team now.';
  return moveToTeam(game, deviceId, teamId);
}

/** The Host moves a Contestant to a Team, any time. The Score stays with the Team. */
export function moveToTeam(game: JeopardyGame, deviceId: string, teamId: string): Result {
  if (!contestant(game, deviceId)) return 'No such Contestant.';
  if (!game.teams.some((t) => t.id === teamId)) return 'No such Team.';
  return { ...game, contestants: game.contestants.map((c) => (c.deviceId === deviceId ? { ...c, teamId } : c)) };
}

export function adjustTeamScore(game: JeopardyGame, teamId: string, delta: number): Result {
  if (!game.teams.some((t) => t.id === teamId)) return 'No such Team.';
  return { ...game, teams: game.teams.map((t) => (t.id === teamId ? { ...t, score: t.score + delta } : t)) };
}

/** The Host removes a Contestant, any time. Their Score goes with them (their Team keeps its); Undo doesn't bring them back. */
export function removeContestant(game: JeopardyGame, deviceId: string, now: number): Result {
  if (!contestant(game, deviceId)) return 'No such Contestant.';
  const without = <G extends Omit<JeopardyGame, 'beforeLastJudgement'>>(g: G): G => ({
    ...g,
    contestants: g.contestants.filter((c) => c.deviceId !== deviceId),
  });
  const next: JeopardyGame = {
    ...without(game),
    removed: [...game.removed.filter((id) => id !== deviceId), deviceId],
    beforeLastJudgement: game.beforeLastJudgement ? without(game.beforeLastJudgement) : null,
  };
  const clue = next.current;
  if (!clue || !['open', 'deciding', 'answering'].includes(clue.stage)) return next;
  // A removed Responder's turn ends as if they had answered wrongly. (Their Buzzes are ignored when Deciding ends.)
  if (clue.responder === deviceId) return reopenOrReveal(next, clue.wrong, now);
  return { ...next, current: { ...clue, buzzes: clue.buzzes.filter((b) => b.deviceId !== deviceId) } };
}

export function chooseClueSet(game: JeopardyGame, clueSetId: string): Result {
  if (game.started) return 'The Clue Set is fixed once the game begins. Start a New Game to change it.';
  return { ...game, clueSetId };
}

export function begin(game: JeopardyGame): Result {
  if (game.started) return 'Already begun.';
  if (!game.clueSetId) return 'Choose a Clue Set first.';
  if (game.contestants.length === 0) return 'Wait for at least one Contestant.';
  if (game.teamsOn && game.contestants.some((c) => !teamOf(game, c.deviceId))) return 'Everyone needs a Team first.';
  return { ...game, started: true };
}

export function adjustScore(game: JeopardyGame, deviceId: string, delta: number): Result {
  if (!contestant(game, deviceId)) return 'No such Contestant.';
  return {
    ...game,
    contestants: game.contestants.map((c) => (c.deviceId === deviceId ? { ...c, score: c.score + delta } : c)),
  };
}

// ---------- Moving around the Clue Board ----------

export function pickClue(game: JeopardyGame, id: string, value: number): Result {
  if (!game.started) return 'Begin the game first.';
  if (game.current) return 'Finish the current Clue first.';
  if (game.used.includes(id)) return 'That Clue has been played.';
  return {
    ...game,
    current: { id, value, stage: 'reading', window: 0, buzzes: [], wrong: [], audioPlays: 1 },
    used: [...game.used, id],
  };
}

export function backToBoard(game: JeopardyGame): Result {
  return { ...game, current: null };
}

export function reopenClue(game: JeopardyGame, id: string): Result {
  return { ...game, used: game.used.filter((u) => u !== id) };
}

export function goToRound(game: JeopardyGame, round: RoundNumber): Result {
  if (!game.started) return 'Begin the game first.';
  if (game.current) return 'Finish the current Clue first.';
  return { ...game, round, showFinal: false };
}

export function setShowFinal(game: JeopardyGame, showFinal: boolean): Result {
  if (!game.started) return 'Begin the game first.';
  return { ...game, showFinal, current: showFinal ? null : game.current };
}

export function playAudioAgain(game: JeopardyGame): Result {
  if (!game.current) return 'No Clue open.';
  return { ...game, current: { ...game.current, audioPlays: game.current.audioPlays + 1 } };
}

// ---------- Playing a Clue ----------

/** True if a Contestant may not Buzz on the current Clue: they (or, with Teams on, a teammate) responded wrongly, or they have no Team yet. */
export function barred(game: JeopardyGame, deviceId: string): boolean {
  const wrong = game.current?.wrong ?? [];
  if (!game.teamsOn) return wrong.includes(deviceId);
  const team = teamOf(game, deviceId);
  return !team || wrong.some((id) => id === deviceId || teamOf(game, id)?.id === team.id);
}

/** Contestants who may still Buzz on the current Clue. */
export const eligible = (game: JeopardyGame) => game.contestants.filter((c) => !barred(game, c.deviceId)).map((c) => c.deviceId);

export function start(game: JeopardyGame, now: number): Result {
  const clue = game.current;
  if (clue?.stage !== 'reading') return 'Nothing to start.';
  return { ...game, current: { ...clue, stage: 'open', window: clue.window + 1, openedAt: now, buzzes: [] } };
}

/** Starts Deciding once the first Buzz has reached the server, so every screen can show it. */
export function markDeciding(game: JeopardyGame, window: number, firstAt: number): Result {
  const clue = game.current;
  if (clue?.stage !== 'open' || clue.window !== window) return 'Not open.';
  return { ...game, current: { ...clue, stage: 'deciding', decideAt: firstAt + DECIDING_MS } };
}

/**
 * Picks the Responder from the server's Buzzes once Deciding is over (or at once if everyone who may Buzz has).
 * Only Buzzes that arrived within Deciding count; the lowest Reaction Time wins, and on a tie the earlier arrival.
 */
export function settle(game: JeopardyGame, window: number, buzzes: ServerBuzz[], now: number): Result {
  const clue = game.current;
  if (!clue || clue.window !== window || (clue.stage !== 'open' && clue.stage !== 'deciding')) return 'Not deciding.';
  const may = new Set(eligible(game));
  const seen = new Set<string>();
  const valid = buzzes.filter((b) => {
    const fine = may.has(b.deviceId) && !seen.has(b.deviceId) && b.reactionMs >= 0 && b.reactionMs <= buzzWindowMs(game);
    seen.add(b.deviceId);
    return fine;
  });
  if (valid.length === 0) {
    // Everyone who had Buzzed was removed: back to waiting for Buzzes.
    return clue.stage === 'deciding' ? { ...game, current: { ...clue, stage: 'open', decideAt: undefined } } : 'No Buzzes yet.';
  }
  const decideAt = Math.min(...valid.map((b) => b.at)) + DECIDING_MS;
  const onTime = valid.filter((b) => b.at <= decideAt);
  const everyone = [...may].every((id) => onTime.some((b) => b.deviceId === id));
  if (!everyone && now < decideAt) return 'Still deciding.';
  const best = onTime.reduce((x, b) => (b.reactionMs < x.reactionMs || (b.reactionMs === x.reactionMs && b.at < x.at) ? b : x));
  const records: BuzzRecord[] = valid.map((b) => ({
    deviceId: b.deviceId,
    reactionMs: b.reactionMs,
    ...(b.at > decideAt ? { late: true } : {}),
  }));
  const claimed = claimRecord(game, records);
  return { ...claimed.game, current: { ...clue, stage: 'answering', buzzes: claimed.buzzes, decideAt, responder: best.deviceId, pickedAt: now } };
}

/**
 * Gives the Game Record to the fastest of these Buzzes, if it beats the record outright, and flags that Buzz.
 * `buzzes` are in the order they reached the server, so on a tie the first to arrive takes it; a tie with the
 * standing record never takes it.
 */
function claimRecord(game: JeopardyGame, buzzes: BuzzRecord[]): { game: JeopardyGame; buzzes: BuzzRecord[] } {
  const best = buzzes.reduce<BuzzRecord | null>((x, b) => (!x || b.reactionMs < x.reactionMs ? b : x), null);
  const holder = best && contestant(game, best.deviceId);
  if (!best || !holder || (game.record && best.reactionMs >= game.record.reactionMs)) return { game, buzzes };
  return {
    game: { ...game, record: { deviceId: best.deviceId, name: holder.name, reactionMs: best.reactionMs } },
    buzzes: buzzes.map((b) => (b === best ? { ...b, newRecord: true } : b)),
  };
}

/** Shows a Buzz that reached the server after the Responder was picked. It never responds. */
export function recordLate(game: JeopardyGame, window: number, b: ServerBuzz): Result {
  const clue = game.current;
  if (!clue || clue.window !== window || (clue.stage !== 'answering' && clue.stage !== 'revealed')) return 'Not picked yet.';
  if (clue.buzzes.some((x) => x.deviceId === b.deviceId) || !contestant(game, b.deviceId)) return 'Already shown.';
  const claimed = claimRecord(game, [{ deviceId: b.deviceId, reactionMs: b.reactionMs, late: true }]);
  return { ...claimed.game, current: { ...clue, buzzes: [...clue.buzzes, ...claimed.buzzes] } };
}

/** The latest moment any Contestant's own Buzz Timer can still be running, by the server's clock. */
export const timeUpAt = (game: JeopardyGame, clue: OpenClue) =>
  clue.openedAt! + COUNTDOWN_MS + buzzWindowMs({ ...game, current: clue }) + TIME_UP_GRACE_MS;

/** Ends an unanswered Clue. Refuses until every Contestant's Buzz Timer must have run out. */
export function timeUp(game: JeopardyGame, window: number, now: number): Result {
  const clue = game.current;
  if (clue?.stage !== 'open' || clue.window !== window) return 'Not running.';
  if (now < timeUpAt(game, clue)) return 'There is still time.';
  return { ...game, current: { ...clue, stage: 'revealed' } };
}

const snapshot = (game: JeopardyGame) => {
  const { beforeLastJudgement: _ignored, ...rest } = game;
  return rest;
};

export function judgeCorrect(game: JeopardyGame): Result {
  const clue = game.current;
  if (clue?.stage !== 'answering') return 'Nobody is answering.';
  const responder = clue.responder!;
  return { ...addScore(game, responder, clue.value), beforeLastJudgement: snapshot(game), current: { ...clue, stage: 'revealed', correctBy: responder } };
}

/** After a wrong Response: a fresh Countdown for those who may still Buzz, or the Response if nobody can. */
function reopenOrReveal(game: JeopardyGame, wrong: string[], now: number): JeopardyGame {
  const clue = game.current!;
  const cleared = { ...clue, wrong, buzzes: [], decideAt: undefined, responder: undefined, pickedAt: undefined };
  const everyoneWrong = eligible({ ...game, current: cleared }).length === 0;
  return {
    ...game,
    current: everyoneWrong ? { ...cleared, stage: 'revealed' } : { ...cleared, stage: 'open', window: clue.window + 1, openedAt: now },
  };
}

export function judgeWrong(game: JeopardyGame, now: number): Result {
  const clue = game.current;
  if (clue?.stage !== 'answering') return 'Nobody is answering.';
  // The Contestant (and their Team) can't Buzz again on this Clue, and the Wrong Response Penalty applies.
  const responder = clue.responder!;
  const charged = addScore(game, responder, -penaltyFor(game, clue.value));
  return reopenOrReveal({ ...charged, beforeLastJudgement: snapshot(game) }, [...clue.wrong, responder], now);
}

/**
 * Puts the Clue and the Scores back as they were before the last Correct/Wrong. Who is in the game, the Teams and the
 * settings stay as they are now: removed Contestants stay removed, newcomers stay.
 */
export function undoJudgement(game: JeopardyGame): Result {
  const before = game.beforeLastJudgement;
  if (!before) return 'Nothing to undo.';
  return {
    ...game,
    round: before.round,
    used: before.used,
    current: before.current,
    showFinal: before.showFinal,
    contestants: game.contestants.map((c) => ({ ...c, score: before.contestants.find((b) => b.deviceId === c.deviceId)?.score ?? c.score })),
    teams: game.teams.map((t) => ({ ...t, score: (before.teams ?? []).find((b) => b.id === t.id)?.score ?? t.score })),
    beforeLastJudgement: null,
  };
}

// ---------- Display ----------

/** "3M", "−2M", "10M". Values are always whole millions. */
export const formatMora = (millions: number) => `${millions < 0 ? '−' : ''}${Math.abs(millions)}M`;

/** "0.183s" */
export const formatReaction = (ms: number) => `${(ms / 1000).toFixed(3)}s`;
