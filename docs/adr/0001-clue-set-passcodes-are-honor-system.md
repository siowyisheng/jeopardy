# Clue Set Passcodes are an honor-system lock, not security

Each Clue Set has its own mandatory passcode, which replaces the single site-wide Host passcode. It opens that Clue Set on `/author`, and it unlocks `/host` for a game playing it. The passcode is checked in the browser only: every Contestant's PC still downloads the whole Clue Set, Correct Responses included, and `/api/doc` reads and writes any document for anyone. We accepted this because the game is played among friends. Enforcing it on the server would mean keeping Correct Responses in a separate document, served only to whoever proves the passcode, and having `/api/doc` refuse unauthenticated writes: a redesign of the document store.

## Consequences

- A Contestant who knows a Clue Set's id can read its Correct Responses (and their images) straight from `/api/doc`.
- Existing Clue Sets take the old site-wide Host passcode as their own, so nothing changes on day one.
- The Jingle stays site-wide and anyone may change it, since no passcode is left to guard it.
