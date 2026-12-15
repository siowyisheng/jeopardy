// Moves the game on when time runs out: picks the Responder when Deciding ends, and ends a Clue nobody Buzzed on.
// The Host's page does this; Contestants' pages do it too, a moment later, in case the Host's page is asleep.
import { useEffect } from 'react';
import { serverNow } from '../shared/sharedDoc';
import { readBuzzes } from './buzzApi';
import { buzzKey, settle, timeUp, timeUpAt, type JeopardyGame } from './rules';
import type { Act } from './useJeopardy';

export function useReferee(game: JeopardyGame | null, act: Act, delayMs = 0) {
  const clue = game?.current;
  const due =
    clue?.stage === 'deciding' ? clue.decideAt! : clue?.stage === 'open' && game ? timeUpAt(game, clue) : null;
  const stage = clue?.stage;
  const window = clue?.window ?? 0;
  const key = game ? buzzKey(game) : '';
  useEffect(() => {
    if (due === null) return;
    const fire = async () => {
      const buzzes = await readBuzzes(key);
      if (!buzzes) return;
      // A Buzz may have arrived without anyone saying so: if there are any, pick from them instead of timing out.
      act((g, now) => (buzzes.length > 0 ? settle(g, window, buzzes, now) : timeUp(g, window, now)));
    };
    // Clocks differ a little between PCs: keep trying until the game moves on (which ends this effect).
    let repeat: ReturnType<typeof setInterval> | undefined;
    const t = setTimeout(() => {
      fire();
      repeat = setInterval(fire, 400);
    }, Math.max(0, due - serverNow()) + delayMs);
    return () => {
      clearTimeout(t);
      clearInterval(repeat);
    };
  }, [due, stage, window, key, delayMs, act]);
}
