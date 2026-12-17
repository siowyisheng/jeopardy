// Clue Sets: named, saved Clues and Responses for both Clue Boards. Each Clue Set is its own shared document
// ("set-<id>"); the list of them, with each one's Clue Set Passcode, and the Jingle live in the site settings document.
import { CATEGORY_COUNT, ROUNDS, VALUES, type RoundNumber } from './rules';

export type ClueKind = 'text' | 'image' | 'audio';

export interface AuthoredClue {
  kind: ClueKind;
  /** The Clue's text: the whole Clue for text Clues, optional beside an image or audio clip. */
  text: string;
  /** Image or audio URL, for image and audio Clues. */
  mediaUrl: string;
  response: string;
  /** An optional image for the Correct Response. Missing in Clue Sets saved before it existed. */
  responseImageUrl?: string;
}

export interface AuthoredCategory {
  name: string;
  clues: AuthoredClue[];
}

export interface ClueSet {
  rounds: Record<RoundNumber, AuthoredCategory[]>;
}

export interface ClueSetEntry {
  id: string;
  name: string;
  /** SHA-256 of the Clue Set Passcode. Missing for Clue Sets made before each had its own: they use the old Host passcode. */
  passcodeHash?: string;
}

export interface Settings {
  /** SHA-256 of the old site-wide Host passcode, now only the passcode of Clue Sets made before each had their own. */
  passcodeHash: string | null;
  /** Optional replacement for the built-in Jingle, for every Clue Set. */
  jingleUrl: string;
  clueSets: ClueSetEntry[];
}

export const SETTINGS_DOC = 'settings';
export const setDocName = (id: string) => `set-${id}`;
export const newSetId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

export const newSettings = (): Settings => ({ passcodeHash: null, jingleUrl: '', clueSets: [] });

const DEFAULT_CATEGORIES: Record<RoundNumber, string[]> = {
  1: ['Not in Your Party', 'Long Before You Arrived', 'Vision Wielders', 'Who Said It', 'When Elements Collide', 'Blades and Baubles'],
  2: ['Ooh Shiny', 'Sounds of Teyvat', 'Where in Teyvat', 'Drip Impact', 'Teyvat Companions', 'Things Trying to Kill You'],
};

const blankClue = (): AuthoredClue => ({ kind: 'text', text: '', mediaUrl: '', response: '', responseImageUrl: '' });

export function newClueSet(): ClueSet {
  const rounds = {} as Record<RoundNumber, AuthoredCategory[]>;
  for (const r of ROUNDS) {
    rounds[r] = Array.from({ length: CATEGORY_COUNT }, (_, i) => ({
      name: DEFAULT_CATEGORIES[r][i],
      clues: VALUES[r].map(blankClue),
    }));
  }
  return { rounds };
}

/** Looks up a Clue by its id, e.g. "2-1-0" (Round 2, Category 1, top row). */
export function findClue(set: ClueSet | null, id: string): { category: AuthoredCategory; clue: AuthoredClue } | null {
  const [r, c, row] = id.split('-').map(Number);
  const category = set?.rounds[r as RoundNumber]?.[c];
  const clue = category?.clues[row];
  return category && clue ? { category, clue } : null;
}

export const isAuthored = (clue: AuthoredClue) => (clue.kind === 'text' ? clue.text.trim() : clue.mediaUrl.trim()) !== '';

export const authoredCount = (set: ClueSet, round: RoundNumber) =>
  set.rounds[round].reduce((n, cat) => n + cat.clues.filter(isAuthored).length, 0);

/** A Clue Set whose Round 2 has no Clues is a one-Round game. */
export const hasRound2 = (set: ClueSet | null) => !set || authoredCount(set, 2) > 0;

/** The first Clue of a Clue Set: Round 1, first Category, top Value. Shown to tell similar Clue Sets apart. */
export const firstClue = (set: ClueSet) => set.rounds[1][0]?.clues[0] ?? null;

// ---------- Changes to the settings document ----------

/** A Clue Set's passcode hash, or null if it has none yet (an old Clue Set on a site that never set a Host passcode). */
export function passcodeOf(settings: Settings, id: string): string | null {
  const entry = settings.clueSets.find((s) => s.id === id);
  if (!entry) return null;
  return entry.passcodeHash ?? settings.passcodeHash ?? null;
}

export function addClueSetEntry(settings: Settings, entry: ClueSetEntry): Settings | string {
  const name = entry.name.trim();
  if (!name) return 'Give the Clue Set a name.';
  if (!entry.passcodeHash) return 'Choose a passcode for the Clue Set.';
  return { ...settings, clueSets: [...settings.clueSets, { id: entry.id, name, passcodeHash: entry.passcodeHash }] };
}

export function setClueSetPasscode(settings: Settings, id: string, passcodeHash: string): Settings | string {
  if (!passcodeHash) return 'Choose a passcode.';
  if (!settings.clueSets.some((s) => s.id === id)) return 'That Clue Set no longer exists.';
  return { ...settings, clueSets: settings.clueSets.map((s) => (s.id === id ? { ...s, passcodeHash } : s)) };
}

export function renameClueSet(settings: Settings, id: string, name: string): Settings | string {
  const clean = name.trim();
  if (!clean) return 'Give the Clue Set a name.';
  if (!settings.clueSets.some((s) => s.id === id)) return 'That Clue Set no longer exists.';
  return { ...settings, clueSets: settings.clueSets.map((s) => (s.id === id ? { ...s, name: clean } : s)) };
}

/** Removes a Clue Set from the list. `playing` is the id of the Clue Set the game in progress uses, if any. */
export function deleteClueSet(settings: Settings, id: string, playing: string | null): Settings | string {
  if (id === playing) return 'That Clue Set is being played. Start a New Game with another Clue Set first.';
  return { ...settings, clueSets: settings.clueSets.filter((s) => s.id !== id) };
}

/** At least this many characters in a passcode. */
export const MIN_PASSCODE = 3;

/** Same salt as Big Meet's Jeopardy, so its passcode carries over. */
export async function hashPasscode(code: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`big-meet-jeopardy:${code.trim()}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
