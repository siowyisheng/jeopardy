// Sounds, played on every PC: the Jingle (one 5-second tune, repeated to fill the Buzz Timer), a blip when the
// Responder is picked and a time's-up tone. The Jingle is an original tune generated here; the Host can replace it
// with an uploaded file.
import { useEffect, useRef } from 'react';
import { COUNTDOWN_MS, buzzWindowMs, type JeopardyGame } from './rules';

let ctx: AudioContext | null = null;
const audio = () => (ctx ??= new AudioContext());

function tone(freq: number, start: number, duration: number, type: OscillatorType, volume: number) {
  const a = audio();
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(a.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
  return osc;
}

const NOTE = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12);

/** Plays the jingle for `durationMs`; returns a function that stops it early. */
export function playJingle(customUrl: string, durationMs = 5000): () => void {
  if (customUrl) {
    const el = new Audio(customUrl);
    // A short upload repeats until the buzzers close; the page stops it then.
    el.loop = durationMs > 5000;
    el.play().catch(() => {});
    return () => el.pause();
  }
  const a = audio();
  a.resume();
  const t0 = a.currentTime + 0.05;
  // A light, bouncy tune in G major pentatonic: 5 bars of 1 second.
  const melody = [
    [-2, 0], [2, 0.25], [5, 0.5], [2, 0.75],
    [7, 1], [5, 1.25], [2, 1.5], [0, 1.75],
    [-2, 2], [2, 2.25], [5, 2.5], [9, 2.75],
    [7, 3], [5, 3.25], [7, 3.5], [10, 3.75],
    [9, 4.1], [7, 4.4],
  ] as const;
  const bass = [[-14, 0], [-9, 1], [-14, 2], [-9, 3], [-7, 4]] as const;
  const oscs: OscillatorNode[] = [];
  for (let rep = 0; rep * 5 < durationMs / 1000; rep++) {
    const t = t0 + rep * 5;
    oscs.push(...melody.map(([n, at]) => tone(NOTE(n), t + at, 0.35, 'triangle', 0.22)));
    oscs.push(...bass.map(([n, at]) => tone(NOTE(n), t + at, 0.8, 'sine', 0.18)));
  }
  return () => oscs.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } });
}

export function playBuzz() {
  const a = audio();
  a.resume();
  const t = a.currentTime;
  tone(NOTE(3), t, 0.12, 'square', 0.12);
  tone(NOTE(15), t + 0.08, 0.25, 'square', 0.1);
}

export function playTimeUp() {
  const a = audio();
  a.resume();
  const t = a.currentTime;
  tone(NOTE(-5), t, 0.35, 'sawtooth', 0.12);
  tone(NOTE(-10), t + 0.3, 0.6, 'sawtooth', 0.12);
}

/**
 * Plays the game's sounds on this PC as the shared game moves on: the Jingle from Start until the Responder is picked
 * or time runs out (not for audio Clues), a blip when the Responder is picked, a tone when time runs out.
 */
export function useGameSounds(game: JeopardyGame | null, jingleUrl: string, isAudioClue: boolean, muted: boolean) {
  const previous = useRef<{ id: string; stage: string; window: number } | null>(null);
  const stopJingle = useRef<(() => void) | null>(null);
  const clue = game?.current ?? null;
  const key = clue ? `${clue.id}|${clue.stage}|${clue.window}` : 'none';
  useEffect(() => {
    const prev = previous.current;
    previous.current = clue && { id: clue.id, stage: clue.stage, window: clue.window };
    const stop = () => {
      stopJingle.current?.();
      stopJingle.current = null;
    };
    if (!clue || muted) return stop();
    const sameWindow = prev?.id === clue.id && prev.window === clue.window;
    if (clue.stage === 'open' && !sameWindow) {
      stop();
      if (!isAudioClue) stopJingle.current = playJingle(jingleUrl, COUNTDOWN_MS + buzzWindowMs(game!));
    }
    if (clue.stage === 'answering' && prev && prev.stage !== 'answering' && prev.id === clue.id) {
      stop();
      playBuzz();
    }
    if (clue.stage === 'revealed' && prev?.id === clue.id && prev.stage === 'open') {
      stop();
      playTimeUp();
    }
    if (clue.stage === 'revealed' || clue.stage === 'reading') stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, muted]);
  useEffect(() => () => stopJingle.current?.(), []);
}
