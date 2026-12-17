# Genshin Jeopardy (voice chat)

A Jeopardy-style quiz played over voice chat. Every Contestant plays from their own desktop PC; one Host runs it from theirs.

## Language

**Host**:
The person running the game from their own PC: opens Clues, starts each Countdown, judges Responses. Not a Contestant.
_Avoid_: quizmaster, admin

**Contestant**:
A player buzzing in from their own PC. Each has a color, assigned on joining, and a Score; with Teams on, they take their Team's color and Score instead. At most 9 per game.
_Avoid_: player (too broad)

**Team**:
A named group of Contestants with one color who score together. Only exists when the Host turns Teams on in the Lobby; then every Contestant must be on one before they can Buzz. The Host creates, renames and deletes (empty) Teams, up to 9; Contestants pick one in the Lobby, or on joining late. The Host can move anyone at any time; the Score stays with the Team.
_Avoid_: side, squad

**Lobby**:
The time before the Host begins the game. The Host chooses the Clue Set here; Contestants can rename themselves or leave only here.

**Category**:
One column of a Clue Board.
_Avoid_: topic

**Clue**:
What is shown on every screen for one Category and Value: a text, an image, or an audio clip. An image or audio Clue may also have a text; a Clue never has both an image and audio. An audio Clue plays on each PC, not through voice chat.
_Avoid_: question

**Response**:
What the Responder says to a Clue, right or wrong. The Host judges it.
_Avoid_: answer

**Correct Response**:
The right Response to a Clue, written in the Clue Set: a text, an image, or both. Only the Host sees it while the Clue is open; everyone sees it once someone responds correctly or the Clue ends.
_Avoid_: answer key, solution

**Value**:
What a Clue is worth, in Mora: 1–5 million in Round 1, 2–10 million in Round 2.

**Clue Board**:
The grid of 6 Categories by 5 Values for one Round.
_Avoid_: grid

**Clue Set**:
A named, saved collection of Clues and Correct Responses for both Clue Boards, with their Category names. Each has its own Clue Set Passcode. The Host chooses one Clue Set for each game, in the Lobby. Round 2 may be left empty, for a one-Round game. The first Clue Set is a copy of Big Meet 2026's.
_Avoid_: deck, quiz, pack

**Clue Set Passcode**:
The passcode every Clue Set must have, chosen by whoever creates it. It opens that Clue Set for editing, and it makes whoever enters it in the Lobby the Host of a game playing that Clue Set. There is no site-wide passcode.
_Avoid_: password, Host passcode

**Round**:
Round 1 and Round 2, each with its own Clue Board. The Host moves to Round 2 by hand; if the Clue Set's Round 2 is empty, the game ends after Round 1.

**Jingle**:
The music that plays on every PC while buzzers are open. One Jingle for the whole site, whichever Clue Set is played. Anyone may change it.

**Countdown**:
The count from -2.000s up to 0 that each Contestant's PC shows after the Host clicks Start. It starts when that PC learns of Start, so each Contestant's 0 is their own. A fresh Countdown runs after every wrong Response.
_Avoid_: timer (that is the Buzz Timer)

**Buzz**:
A Contestant clicking their buzzer or pressing Space at or after their own 0, to claim the right to respond. A Buzz carries its Reaction Time.

**Reaction Time**:
How long after their own 0 a Contestant Buzzed, measured on their own PC, to the millisecond. Shown to everyone once the Responder is picked.

**Deciding**:
The 0.75s after the first Buzz reaches the server, while later-arriving Buzzes are still collected. It ends early if every Contestant who may still Buzz has Buzzed.

**Responder**:
The Contestant with the lowest Reaction Time once Deciding ends; on an exact tie, whoever's Buzz reached the server first. They have 5 seconds to answer.

**Lockout**:
The quarter-second a Contestant's buzzer stays disabled after they press it before their own 0. That press is not a Buzz and is not sent.

**Buzz Timer**:
How long after 0 Contestants have to Buzz: 5, 10, 15 or 30 seconds, set by the Host between Clues, for a Clue's first Countdown. Every Countdown after a wrong Response on that Clue is always 5 seconds. If nobody Buzzes in time, the Clue ends.

**Game Record**:
The lowest Reaction Time of any Buzz in the current game, late ones included, with who made it. Runs from Begin game to New Game.

**All-Time Record**:
The lowest Reaction Time of any Buzz in any game on the site, late ones included, kept with the Contestant's name and the date.

**Score**:
A Contestant's Mora total, or a Team's when Teams are on. Rises by the Value on a correct Response. A wrong Response costs nothing unless the Wrong Response Penalty is on. May go below zero.
_Avoid_: money, points

**Wrong Response Penalty**:
A setting the Host changes between Clues: off, half the Value, or the full Value taken from the Score on a wrong Response. Half of an odd Value is a half-million (e.g. 1.5M). Every Contestant can see which is in force.

## Relationships

- A **Contestant** who responds wrongly cannot **Buzz** again on that **Clue**; with Teams on, neither can anyone on their **Team**
- With Teams on, every teammate Buzzes for themselves; a **Team**'s Buzz is its fastest teammate's, and that teammate is the **Responder**, answering alone
- The **Responder** is picked by **Reaction Time**, not by whose **Buzz** reached the server first
- Each **Contestant**'s **Reaction Time** is trusted as their PC reports it
- A game plays exactly one **Clue Set**, fixed once its first **Clue** is opened
- Edits to a **Clue Set** show at once in a game playing it
- A **Clue Set Passcode** unlocks only its own **Clue Set**; anyone may create a new **Clue Set**
- Records belong to the **Contestant** who Buzzed, not their **Team**, and stay after that Contestant is removed; Undo never changes them
- The Host can remove a **Contestant** at any time; their **Score** goes with them (with Teams on, it stays with their **Team**), Undo doesn't bring them back, and they must choose to join again
- A **Team** whose members have all gone keeps its **Score** until the Host deletes it
- New Game keeps the **Teams**, who is on them, the **Wrong Response Penalty** and the **Buzz Timer**; Scores go back to 0
- A **Buzz** that reaches the server after **Deciding** ends is shown, but never makes its **Contestant** the **Responder**
