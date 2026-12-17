import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSharedDoc } from '../shared/sharedDoc';
import { SETTINGS_DOC, newSettings, setDocName, type ClueSet, type Settings } from './clueSets';
import { newJeopardyGame, withDefaults, type JeopardyGame } from './rules';

/** The live game, shared by the Host and every Contestant. Polled quickly so Buzzes feel live. */
export function useJeopardyGame(pollMs = 400) {
  const { doc, loaded, storage, update } = useSharedDoc<JeopardyGame>('game', pollMs);
  useEffect(() => {
    if (loaded && !doc) update((d) => d ?? newJeopardyGame());
  }, [loaded, doc, update]);
  const act = useCallback(
    (rule: (game: JeopardyGame, now: number) => JeopardyGame | string) =>
      update((d, now) => (d ? rule(withDefaults(d), now) : 'No game yet.')),
    [update],
  );
  const game = useMemo(() => doc && withDefaults(doc), [doc]);
  return { game, storage, act };
}

export type Act = ReturnType<typeof useJeopardyGame>['act'];

/** The Jingle and the list of Clue Sets, with their passcodes. */
export function useSettings(pollMs = 10_000) {
  const { doc, loaded, update } = useSharedDoc<Settings>(SETTINGS_DOC, pollMs);
  useEffect(() => {
    if (loaded && !doc) update((d) => d ?? newSettings());
  }, [loaded, doc, update]);
  return { settings: doc, update };
}

/** One Clue Set's Clues and Responses, or null while loading or when none is chosen. */
export function useClueSet(id: string | null, pollMs = 5000) {
  const { doc, loaded, update } = useSharedDoc<ClueSet>(id ? setDocName(id) : null, pollMs);
  return { clueSet: doc, loaded, update };
}

const MUTE_KEY = 'jeopardy:muted';

/** Mutes the Jingle and sound effects on this PC (audio Clues still play). */
export function useMuted() {
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1');
  const toggle = useCallback(() => {
    setMuted((m) => {
      localStorage.setItem(MUTE_KEY, m ? '0' : '1');
      return !m;
    });
  }, []);
  return { muted, toggle };
}

export const MORA_ICON = '/art/mora.webp';
