// Client side of /api/buzz: sends a Buzz and reads the Buzzes for one Countdown.
import type { ServerBuzz } from './rules';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends this PC's Buzz, retrying briefly. Resolves to every Buzz so far, or null if it couldn't be sent. */
export async function sendBuzz(key: string, deviceId: string, reactionMs: number): Promise<ServerBuzz[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await wait(150 * attempt);
    try {
      const res = await fetch('/api/buzz', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key, deviceId, reactionMs }),
      });
      if (res.ok) return (await res.json()).buzzes;
      if (res.status < 500) return null;
    } catch {
      /* try again */
    }
  }
  return null;
}

/** The Buzzes for one Countdown, in the order they reached the server; null if they couldn't be read. */
export async function readBuzzes(key: string): Promise<ServerBuzz[] | null> {
  try {
    const res = await fetch(`/api/buzz?key=${key}`, { cache: 'no-store' });
    return res.ok ? (await res.json()).buzzes : null;
  } catch {
    return null;
  }
}
