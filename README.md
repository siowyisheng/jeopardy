# jeopardy

Genshin Jeopardy for friends over voice chat: every Contestant on their own desktop PC, one Host on theirs. Buzzing is decided by **Reaction Time**, so a slow connection doesn't lose you the race. See `CONTEXT.md` for the vocabulary.

Adapted from the Genshin Jeopardy Activity in siowyisheng/big-meet-2026.

| Path | Who | What |
| --- | --- | --- |
| `/` | Contestants | The link to send. Enter a name and wait in the Lobby (change your name, pick your Team, or leave there). See the Clue Board and each Clue on your own screen; buzz by clicking the buzzer or pressing **Space** |
| `/host` | Host | In the Lobby, choose a Clue Set (each shows its first Clue) and enter its passcode: that makes this PC the Host. Anyone who enters another Clue Set's passcode can switch the Lobby to it; once the game begins, only the passcode of the Clue Set being played opens this page. Optionally turn on **Play in Teams**, and click Begin game. Then pick Clues, **Start** (Space), judge **Correct** (C) or **Wrong** (W), back to the board (Esc, or Space once the Correct Response shows). The Correct Response (and its image) shows on your screen only; 👁 hides it for screen sharing. Undo, Buzz Timer, Wrong Response Penalty, New Game; ±, Team and × beside each Score |
| `/author` | Host | Anyone can make a Clue Set, choosing its passcode. Each Clue Set opens only with its own passcode: then duplicate (choosing the copy's passcode), rename, delete or change its passcode, and write its Clues (text, image or audio; an image or audio Clue may also have text) and Correct Responses (text, an image, or both). Leave Round 2 empty for a one-Round game. The Jingle, for every Clue Set, is set here by anyone. Each PC remembers the passcodes entered on it |

## How buzzing works

1. The Host clicks **Start**. Each Contestant's PC counts up from **−2.000** to **0**, starting when that PC learns of Start, so everyone gets a full countdown however slow their connection.
2. Pressing before 0 locks the buzzer for a quarter second (the **Lockout**) and sends nothing.
3. A press after 0 sends its **Reaction Time** (time since that PC's own 0, timed from the click or key press itself) to `/api/buzz`, which stamps when it arrived.
4. **Deciding**: Buzzes are collected for 0.75s after the first one arrives (or until everyone who may Buzz has). Then the lowest Reaction Time responds; an exact tie goes to whoever arrived first.
5. Everyone sees every Reaction Time. After a Wrong Response, the others get a fresh countdown.
6. The fastest Buzz of the game so far, late ones included, gets a **NEW RECORD!** beside it. Only a strictly faster Buzz takes the record; it resets on New Game.

The Buzz Timer (5/10/15/30s) counts from 0 on a Clue's first Countdown; every Countdown after a wrong Response gives 5 seconds. The Responder always has 5 seconds.

## Penalty and Teams

- **Wrong Response Penalty** (Host top bar, between Clues): Free, −½ Value or −Value. Contestants see which is on. Scores can go below zero, and half of an odd Value is a half-million.
- **Teams** (Lobby): the Host turns on Play in Teams, then renames, adds (up to 9) or deletes empty Teams; Contestants pick one, and the Host can move anyone at any time. Teammates share a color and a Score. Everyone buzzes for themselves; the fastest teammate answers alone, and a wrong Response bars the whole Team from that Clue. Late joiners pick a Team before they can buzz. New Game keeps the Teams and settings, with Scores at 0. Sounds and audio Clues play on each PC (🔊 toggles the Jingle and effects).

## Develop

```bash
npm install
npm run dev     # http://localhost:5173
npm test
```

`npm run dev` also serves `/api`. Without the Upstash variables the game only syncs between tabs of one browser, and buzzing needs the server. To run it properly locally, put `KV_REST_API_URL` and `KV_REST_API_TOKEN` for an Upstash database in your shell environment before `npm run dev`.

## Deploy on Vercel

1. Import this repository in Vercel. It detects Vite; no settings to change.
2. In the project, open **Storage** and connect the Big Meet site's **Upstash for Redis** database (or any other). This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Sharing is safe: every key this game saves starts with `jeo:`.
3. Also in **Storage**, connect the Big Meet site's **Blob** store, so the Clue Sets page can upload images and audio. This adds `BLOB_READ_WRITE_TOKEN`.
4. Redeploy, then copy Big Meet's Clues in as the first Clue Set (with its Jingle, and its Host passcode as the Clue Set's passcode):

   ```bash
   node scripts/copy-big-meet-clues.mjs https://<your-site>.vercel.app
   ```

5. Send Contestants the site's address; keep `/host` and `/author` for yourself.

## Editing

- Rules (Countdown, Deciding, Lockout, judging, Penalty, Teams, Lobby): `src/game/rules.ts`, with tests in `src/game/rules.test.ts`.
- The buzzer: `src/game/PlayPage.tsx`. Buzzes are stored apart from the game by `api/buzz.ts`.
- Clue Sets: `src/game/clueSets.ts`.
- Art: `public/art/`. Genshin Impact characters and art belong to HoYoverse. Fan use only.

## Passcodes

Each Clue Set has its own passcode; there is no site-wide one. Clue Sets made before that keep the old Host passcode until it is changed on `/author`. The passcodes are checked in the browser only, so they keep honest friends out, not a determined one: see `docs/adr/0001-clue-set-passcodes-are-honor-system.md`.
