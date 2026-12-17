import { describe, expect, it } from 'vitest';
import {
  COUNTDOWN_MS, DECIDING_MS, MAX_CONTESTANTS, TIME_UP_GRACE_MS, adjustScore, begin, buzzKey, chooseClueSet, formatMora,
  formatReaction, join, judgeCorrect, judgeWrong, leave, markDeciding, newJeopardyGame, pickClue, recordLate, removeContestant,
  rename, reopenClue, setTimerSeconds, AFTER_WRONG_MS, buzzWindowMs, settle, start, timeUp, timerMs, undoJudgement, type JeopardyGame, type ServerBuzz,
  addTeam, adjustTeamScore, barred, chooseTeam, colorOf, deleteTeam, moveToTeam, renameTeam, scoreOf, setPenalty, setTeamsOn,
} from './rules';
import { addClueSetEntry, deleteClueSet, hasRound2, newClueSet, newSettings, passcodeOf, renameClueSet, setClueSetPasscode } from './clueSets';

function ok(result: JeopardyGame | string): JeopardyGame {
  if (typeof result === 'string') throw new Error(`Refused: ${result}`);
  return result;
}

function lobby(...names: string[]) {
  let g = newJeopardyGame();
  for (const n of names) g = ok(join(g, n, n));
  return g;
}

const begun = (...names: string[]) => ok(begin(ok(chooseClueSet(lobby(...names), 'set1'))));
const score = (g: JeopardyGame, id: string) => g.contestants.find((c) => c.deviceId === id)!.score;
/** A Clue worth 3M with the Countdown started at t=1000. */
const opened = (...names: string[]) => ok(start(ok(pickClue(begun(...(names.length ? names : ['a', 'b', 'c'])), '1-0-2', 3)), 1000));

describe('the Lobby', () => {
  it('gives each Contestant a different color and refuses a second join', () => {
    const g = lobby('a', 'b', 'c');
    expect(new Set(g.contestants.map((c) => c.color)).size).toBe(3);
    expect(join(g, 'a', 'a')).toMatch(/Already/);
  });

  it('lets Contestants rename and leave only before the game begins', () => {
    let g = lobby('a', 'b');
    g = ok(rename(g, 'a', 'Ayaka'));
    expect(g.contestants[0].name).toBe('Ayaka');
    g = ok(leave(g, 'b'));
    expect(g.contestants.map((c) => c.deviceId)).toEqual(['a']);
    g = ok(begin(ok(chooseClueSet(g, 'set1'))));
    expect(rename(g, 'a', 'Nope')).toMatch(/Lobby/);
    expect(leave(g, 'a')).toMatch(/Lobby/);
  });

  it(`turns away a Contestant beyond ${MAX_CONTESTANTS}`, () => {
    const g = lobby(...Array.from({ length: MAX_CONTESTANTS }, (_, i) => `p${i}`));
    expect(join(g, 'late', 'Late')).toBe('The game is full.');
  });

  it('needs a Clue Set and a Contestant to begin, and fixes the Clue Set after', () => {
    expect(begin(lobby('a'))).toMatch(/Clue Set/);
    expect(begin(ok(chooseClueSet(lobby(), 'set1')))).toMatch(/Contestant/);
    const g = begun('a');
    expect(chooseClueSet(g, 'set2')).toMatch(/New Game/);
    const fresh = newJeopardyGame(ok(adjustScore(g, 'a', 5)));
    expect(fresh).toMatchObject({ started: false, clueSetId: 'set1' });
    expect(score(fresh, 'a')).toBe(0);
  });

  it('removes a Contestant for good: they must join again, at 0', () => {
    let g = ok(adjustScore(begun('a', 'b'), 'b', 4));
    g = ok(removeContestant(g, 'b', 0));
    expect(g.contestants.map((c) => c.deviceId)).toEqual(['a']);
    expect(g.removed).toEqual(['b']);
    g = ok(join(g, 'b', 'b'));
    expect(g.removed).toEqual([]);
    expect(score(g, 'b')).toBe(0);
  });
});

/** A Buzz as the server would list it: who, their Reaction Time, and when it arrived. */
const bz = (deviceId: string, reactionMs: number, at: number): ServerBuzz => ({ deviceId, reactionMs, at });

describe('buzzing by Reaction Time', () => {
  it('shows Deciding from the first arrival', () => {
    const g = ok(markDeciding(opened(), 1, 3400));
    expect(g.current).toMatchObject({ stage: 'deciding', decideAt: 3400 + DECIDING_MS });
    expect(markDeciding(g, 1, 3500)).toMatch(/Not open/);
  });

  it('picks the lowest Reaction Time, not the first Buzz to arrive', () => {
    const g = ok(settle(opened(), 1, [bz('b', 240, 3400), bz('a', 180, 3700)], 3400 + DECIDING_MS));
    expect(g.current).toMatchObject({ stage: 'answering', responder: 'a', pickedAt: 3400 + DECIDING_MS });
    expect(g.current?.buzzes).toEqual([{ deviceId: 'b', reactionMs: 240 }, { deviceId: 'a', reactionMs: 180, newRecord: true }]);
  });

  it('refuses to settle before Deciding ends, unless everyone who may Buzz has', () => {
    expect(settle(opened(), 1, [bz('b', 240, 3400)], 3400 + DECIDING_MS - 1)).toMatch(/Still/);
    const all = [bz('a', 300, 3400), bz('b', 200, 3450), bz('c', 250, 3460)];
    expect(ok(settle(opened(), 1, all, 3500)).current).toMatchObject({ stage: 'answering', responder: 'b', pickedAt: 3500 });
  });

  it('breaks an exact tie by who reached the server first', () => {
    const g = ok(settle(opened('a', 'b'), 1, [bz('b', 200, 3400), bz('a', 200, 3450)], 9000));
    expect(g.current?.responder).toBe('b');
  });

  it('counts a Buzz arriving after Deciding as late: shown, but it never responds', () => {
    const g = ok(settle(opened(), 1, [bz('b', 400, 3400), bz('a', 100, 3400 + DECIDING_MS + 1)], 9000));
    expect(g.current).toMatchObject({ responder: 'b' });
    expect(g.current?.buzzes[1]).toEqual({ deviceId: 'a', reactionMs: 100, late: true, newRecord: true });
    const later = ok(recordLate(g, 1, bz('c', 50, 5000)));
    expect(later.current?.buzzes[2]).toEqual({ deviceId: 'c', reactionMs: 50, late: true, newRecord: true });
    expect(recordLate(later, 1, bz('c', 50, 5000))).toMatch(/Already/);
  });

  it('ignores Buzzes from the wrong, the removed, twice, or outside the Buzz Timer', () => {
    let g = ok(judgeWrong(ok(settle(opened(), 1, [bz('a', 100, 3400)], 9000)), 10_000));
    g = ok(removeContestant(g, 'c', 10_000));
    const list = [bz('a', 50, 12_100), bz('c', 60, 12_110), bz('b', -1, 12_120), bz('b', timerMs(g) + 1, 12_130)];
    expect(settle(g, 2, list, 99_999)).toBe('No Buzzes yet.');
    expect(settle(g, 1, [bz('b', 100, 12_100)], 99_999)).toMatch(/Not deciding/);
    expect(ok(settle(g, 2, [bz('b', 100, 12_100), bz('b', 90, 12_200)], 99_999)).current?.buzzes).toEqual([{ deviceId: 'b', reactionMs: 100 }]);
  });

  it('names a separate list of Buzzes for every Countdown', () => {
    const g = opened();
    expect(buzzKey(g)).toBe(`${g.id}-1-0-2-1`);
    expect(buzzKey(ok(judgeWrong(ok(settle(g, 1, [bz('a', 1, 3400)], 9000)), 9500)))).toBe(`${g.id}-1-0-2-2`);
  });

  it('ends an unanswered Clue only after every Contestant’s Buzz Timer must be over', () => {
    const g = opened();
    const end = 1000 + COUNTDOWN_MS + timerMs(g) + TIME_UP_GRACE_MS;
    expect(timeUp(g, 1, end - 1)).toMatch(/still time/);
    expect(ok(timeUp(g, 1, end)).current?.stage).toBe('revealed');
    expect(timeUp(g, 0, end)).toMatch(/Not running/);
  });

  it('only changes the Buzz Timer between Clues', () => {
    expect(ok(setTimerSeconds(begun('a'), 30)).timerSeconds).toBe(30);
    expect(setTimerSeconds(opened(), 30)).toMatch(/between/);
    expect(setTimerSeconds(begun('a'), 7)).toMatch(/Pick/);
  });
});

describe('the Game Record', () => {
  const flagged = (g: JeopardyGame) => g.current!.buzzes.filter((b) => b.newRecord).map((b) => b.deviceId);

  it('goes to the fastest Buzz of the game, and only an outright faster one takes it', () => {
    let g = ok(settle(opened(), 1, [bz('b', 240, 3400), bz('a', 180, 3500)], 9000));
    expect(g.record).toEqual({ deviceId: 'a', name: 'a', reactionMs: 180 });
    expect(flagged(g)).toEqual(['a']);
    g = ok(judgeWrong(g, 10_000));
    g = ok(settle(g, 2, [bz('b', 180, 12_100), bz('c', 200, 12_200)], 99_999));
    expect(g.record?.deviceId).toBe('a');
    expect(flagged(g)).toEqual([]);
    g = ok(judgeWrong(g, 100_000));
    g = ok(settle(g, 3, [bz('c', 179, 102_100)], 199_999));
    expect(g.record).toMatchObject({ deviceId: 'c', reactionMs: 179 });
    expect(flagged(g)).toEqual(['c']);
  });

  it('lets the first of several 0.000s keep it', () => {
    let g = ok(settle(opened(), 1, [bz('b', 0, 3400), bz('a', 0, 3500)], 9000));
    expect(g.record?.deviceId).toBe('b');
    g = ok(recordLate(g, 1, bz('c', 0, 5000)));
    expect(g.record?.deviceId).toBe('b');
    expect(flagged(g)).toEqual(['b']);
  });

  it('counts late Buzzes', () => {
    let g = ok(settle(opened(), 1, [bz('b', 400, 3400)], 9000));
    g = ok(recordLate(g, 1, bz('a', 120, 5000)));
    expect(g.record).toMatchObject({ deviceId: 'a', reactionMs: 120 });
  });

  it('keeps the name it was set under, survives Undo and removal, and resets on New Game', () => {
    let g = ok(settle(opened(), 1, [bz('a', 150, 3400)], 9000));
    g = ok(undoJudgement(ok(judgeCorrect(g))));
    expect(g.record?.deviceId).toBe('a');
    g = ok(removeContestant(g, 'a', 10_000));
    expect(g.record).toEqual({ deviceId: 'a', name: 'a', reactionMs: 150 });
    expect(newJeopardyGame(g).record).toBeNull();
  });
});

describe('judging', () => {
  const answering = () => ok(settle(opened(), 1, [bz('b', 150, 3400), bz('a', 220, 3500)], 9999));

  it('adds the Value on Correct and shows the Response', () => {
    const g = ok(judgeCorrect(answering()));
    expect(score(g, 'b')).toBe(3);
    expect(g.current).toMatchObject({ stage: 'revealed', correctBy: 'b' });
  });

  it('costs nothing on Wrong and runs a fresh Countdown for the others', () => {
    let g = ok(judgeWrong(answering(), 12_000));
    expect(score(g, 'b')).toBe(0);
    expect(g.current).toMatchObject({ stage: 'open', window: 2, openedAt: 12_000, wrong: ['b'], buzzes: [] });
    g = ok(settle(g, 2, [bz('b', 10, 14_000), bz('a', 100, 14_100), bz('c', 300, 14_200)], 14_300));
    expect(g.current).toMatchObject({ stage: 'answering', responder: 'a' });
    expect(g.current?.buzzes.map((x) => x.deviceId)).toEqual(['a', 'c']);
  });

  it('gives 5s to Buzz after any wrong Response, whatever the Buzz Timer; Undo brings the Buzz Timer back', () => {
    const slow = ok(settle({ ...opened(), timerSeconds: 30 }, 1, [bz('b', 150, 3400), bz('a', 220, 3500)], 9999));
    expect(buzzWindowMs(slow)).toBe(30_000);
    let g = ok(judgeWrong(slow, 12_000));
    expect(buzzWindowMs(g)).toBe(AFTER_WRONG_MS);
    const end = 12_000 + COUNTDOWN_MS + AFTER_WRONG_MS + TIME_UP_GRACE_MS;
    expect(timeUp(g, 2, end - 1)).toMatch(/still time/);
    expect(ok(timeUp(g, 2, end)).current?.stage).toBe('revealed');
    // A Reaction Time past 5s doesn't count on this Countdown.
    expect(settle(g, 2, [bz('a', AFTER_WRONG_MS + 1, 14_100)], 14_200)).toMatch(/No Buzzes/);
    g = ok(settle(g, 2, [bz('a', 100, 14_100)], 15_000));
    expect(g.current?.responder).toBe('a');
    g = ok(judgeWrong(g, 16_000));
    expect(buzzWindowMs(g)).toBe(AFTER_WRONG_MS);
    expect(buzzWindowMs(ok(undoJudgement(ok(judgeWrong(slow, 12_000)))))).toBe(30_000);
  });

  it('shows the Response once everyone has answered wrongly', () => {
    let g = ok(settle(opened('a'), 1, [bz('a', 100, 3200)], 3300));
    g = ok(judgeWrong(g, 4000));
    expect(g.current?.stage).toBe('revealed');
  });

  it('undoes the last judgement but keeps removals', () => {
    let g = ok(judgeCorrect(answering()));
    g = ok(removeContestant(g, 'c', 0));
    g = ok(undoJudgement(g));
    expect(score(g, 'b')).toBe(0);
    expect(g.current?.stage).toBe('answering');
    expect(g.contestants.map((c) => c.deviceId)).toEqual(['a', 'b']);
  });

  it('removing everyone who Buzzed during Deciding goes back to waiting', () => {
    const g = ok(removeContestant(ok(markDeciding(opened(), 1, 3400)), 'a', 3500));
    expect(ok(settle(g, 1, [bz('a', 100, 3400)], 9000)).current).toMatchObject({ stage: 'open' });
  });

  it('removing the Responder moves on as if they answered wrongly', () => {
    const g = ok(removeContestant(answering(), 'b', 20_000));
    expect(g.current).toMatchObject({ stage: 'open', window: 2, wrong: [], openedAt: 20_000 });
  });

  it('re-opens a played Clue', () => {
    const g = ok(pickClue(begun('a'), '1-1-1', 2));
    expect(ok(reopenClue({ ...g, current: null }, '1-1-1')).used).toEqual([]);
  });
});

describe('the Wrong Response Penalty', () => {
  const wrongOn = (penalty: 'off' | 'half' | 'full', value = 3) => {
    let g = ok(setPenalty(begun('a', 'b'), penalty));
    g = ok(start(ok(pickClue(g, '1-0-2', value)), 1000));
    g = ok(settle(g, 1, [bz('a', 100, 3200)], 9000));
    return ok(judgeWrong(g, 9500));
  };

  it('costs nothing when off, half or the full Value when on', () => {
    expect(score(wrongOn('off'), 'a')).toBe(0);
    expect(score(wrongOn('half'), 'a')).toBe(-1.5);
    expect(score(wrongOn('full'), 'a')).toBe(-3);
    expect(formatMora(-1.5)).toBe('−1.5M');
  });

  it('is undone with the judgement', () => {
    expect(score(ok(undoJudgement(wrongOn('full'))), 'a')).toBe(0);
  });

  it('only changes between Clues', () => {
    expect(setPenalty(opened(), 'full')).toMatch(/between/);
    expect(ok(setPenalty(begun('a'), 'half')).penalty).toBe('half');
  });
});

describe('Teams', () => {
  /** Ying and Hu Tao on Mondstadt, Kaeya on Liyue, game begun. */
  const teamGame = () => {
    let g = ok(setTeamsOn(lobby('ying', 'hu', 'kaeya'), true));
    const [m, l] = g.teams;
    g = ok(chooseTeam(g, 'ying', m.id));
    g = ok(chooseTeam(g, 'hu', m.id));
    g = ok(chooseTeam(g, 'kaeya', l.id));
    return { g: ok(begin(ok(chooseClueSet(g, 'set1')))), m: m.id, l: l.id };
  };
  const teamScore = (g: JeopardyGame, id: string) => g.teams.find((t) => t.id === id)!.score;

  it('starts with Mondstadt and Liyue, and adds Teams up to 9', () => {
    let g = ok(setTeamsOn(lobby('a'), true));
    expect(g.teams.map((t) => t.name)).toEqual(['Mondstadt', 'Liyue']);
    for (let i = 0; i < 7; i++) g = ok(addTeam(g));
    expect(g.teams.at(-1)?.name).toBe("Khaenri'ah");
    expect(new Set(g.teams.map((t) => t.color)).size).toBe(9);
    expect(addTeam(g)).toMatch(/At most 9/);
  });

  it('needs everyone on a Team to begin', () => {
    const g = ok(chooseClueSet(ok(setTeamsOn(lobby('a', 'b'), true)), 'set1'));
    expect(begin(ok(chooseTeam(g, 'a', g.teams[0].id)))).toMatch(/Team first/);
  });

  it('turns on and off only in the Lobby, keeping the Teams', () => {
    const { g } = teamGame();
    expect(setTeamsOn(g, false)).toMatch(/Lobby/);
    const off = ok(setTeamsOn(ok(setTeamsOn(lobby('a'), true)), false));
    expect(off.teams).toHaveLength(2);
    expect(ok(setTeamsOn(off, true)).teams).toHaveLength(2);
  });

  it('scores the Team, in its color', () => {
    let { g, m } = teamGame();
    g = ok(start(ok(pickClue(g, '1-0-2', 3)), 1000));
    g = ok(settle(g, 1, [bz('hu', 150, 3400)], 9000));
    g = ok(judgeCorrect(g));
    expect(teamScore(g, m)).toBe(3);
    expect(scoreOf(g, g.contestants[0])).toBe(3);
    expect(score(g, 'hu')).toBe(0);
    expect(colorOf(g, g.contestants[0])).toBe(g.teams[0].color);
  });

  it('lets the fastest teammate respond, and bars the whole Team after a wrong Response', () => {
    let { g, m, l } = teamGame();
    g = ok(setPenalty(g, 'full'));
    g = ok(start(ok(pickClue(g, '1-0-2', 3)), 1000));
    g = ok(settle(g, 1, [bz('ying', 300, 3400), bz('hu', 120, 3500), bz('kaeya', 200, 3450)], 3600));
    expect(g.current?.responder).toBe('hu');
    g = ok(judgeWrong(g, 4000));
    expect(teamScore(g, m)).toBe(-3);
    expect(barred(g, 'ying')).toBe(true);
    expect(barred(g, 'kaeya')).toBe(false);
    // Only Kaeya may Buzz now, so a Buzz from Kaeya decides at once.
    g = ok(settle(g, 2, [bz('ying', 50, 6100), bz('kaeya', 400, 6200)], 6300));
    expect(g.current?.responder).toBe('kaeya');
    g = ok(judgeWrong(g, 7000));
    expect(g.current?.stage).toBe('revealed');
    expect(teamScore(g, l)).toBe(-3);
  });

  it('lets the Host move anyone any time; the Score stays with the Team', () => {
    let { g, m, l } = teamGame();
    g = ok(adjustTeamScore(g, m, 5));
    expect(chooseTeam(g, 'ying', l)).toMatch(/Host/);
    g = ok(moveToTeam(g, 'ying', l));
    expect(teamScore(g, m)).toBe(5);
    expect(teamScore(g, l)).toBe(0);
  });

  it('makes a late joiner pick a Team before they can Buzz', () => {
    let { g, l } = teamGame();
    g = ok(join(g, 'late', 'Late'));
    g = ok(pickClue(g, '1-0-0', 1));
    expect(barred(g, 'late')).toBe(true);
    g = ok(chooseTeam(g, 'late', l));
    expect(barred(g, 'late')).toBe(false);
  });

  it('keeps an emptied Team and its Score until the Host deletes it', () => {
    let { g, l } = teamGame();
    g = ok(adjustTeamScore(g, l, 4));
    expect(deleteTeam(g, l)).toMatch(/Move everyone/);
    g = ok(removeContestant(g, 'kaeya', 0));
    expect(teamScore(g, l)).toBe(4);
    expect(ok(deleteTeam(g, l)).teams).toHaveLength(1);
    const renamed = ok(renameTeam(g, l, 'Liyue Qixing'));
    expect(renamed.teams[1].name).toBe('Liyue Qixing');
    expect(ok(addTeam(renamed)).teams[2].name).toBe('Inazuma');
  });

  it('keeps Teams and settings in a New Game, with Scores at 0', () => {
    let { g, m } = teamGame();
    g = ok(setPenalty(ok(adjustTeamScore(g, m, 6)), 'half'));
    const fresh = newJeopardyGame(g);
    expect(fresh).toMatchObject({ started: false, teamsOn: true, penalty: 'half' });
    expect(fresh.teams.map((t) => t.score)).toEqual([0, 0]);
    expect(fresh.contestants[0].teamId).toBe(m);
  });
});

describe('Clue Sets', () => {
  it('adds, renames and deletes entries, but not the one being played', () => {
    let s = newSettings();
    s = addClueSetEntry(s, { id: 'x', name: ' Big Meet ', passcodeHash: 'h1' }) as typeof s;
    expect(s.clueSets).toEqual([{ id: 'x', name: 'Big Meet', passcodeHash: 'h1' }]);
    s = renameClueSet(s, 'x', 'Big Meet 2026') as typeof s;
    expect(s.clueSets[0].name).toBe('Big Meet 2026');
    expect(deleteClueSet(s, 'x', 'x')).toMatch(/being played/);
    expect((deleteClueSet(s, 'x', null) as typeof s).clueSets).toEqual([]);
  });

  it('needs a passcode for every new Clue Set, and keeps each one’s own', () => {
    let s = newSettings();
    expect(addClueSetEntry(s, { id: 'x', name: 'X' })).toMatch(/passcode/);
    s = addClueSetEntry(s, { id: 'x', name: 'X', passcodeHash: 'hx' }) as typeof s;
    s = addClueSetEntry(s, { id: 'y', name: 'Y', passcodeHash: 'hy' }) as typeof s;
    s = setClueSetPasscode(s, 'y', 'hy2') as typeof s;
    expect([passcodeOf(s, 'x'), passcodeOf(s, 'y'), passcodeOf(s, 'gone')]).toEqual(['hx', 'hy2', null]);
    expect(setClueSetPasscode(s, 'gone', 'h')).toMatch(/no longer exists/);
  });

  it('gives Clue Sets made before passcodes the old Host passcode', () => {
    const s = { ...newSettings(), passcodeHash: 'old', clueSets: [{ id: 'big', name: 'Big Meet' }] };
    expect(passcodeOf(s, 'big')).toBe('old');
    expect(passcodeOf({ ...s, passcodeHash: null }, 'big')).toBeNull();
  });

  it('treats an empty Round 2 as a one-Round game', () => {
    const set = newClueSet();
    expect(hasRound2(set)).toBe(false);
    set.rounds[2][0].clues[0].text = 'A Clue';
    expect(hasRound2(set)).toBe(true);
  });
});

describe('display', () => {
  it('formats Mora and Reaction Times', () => {
    expect(formatMora(-2)).toBe('−2M');
    expect(formatReaction(183)).toBe('0.183s');
  });
});
