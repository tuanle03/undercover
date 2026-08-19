# Undercover — Game Guide & Rules Audit

> Source of truth: `server/src/room.ts` + `server/src/rules.ts` as of 2026-08-15.
> Part 1 is the player-facing guide (feeds the in-game "How to Play").
> Part 2 documents exactly where docs/UI disagree with the implementation.

---

## Part 1 — Player guide (How to Play)

### What is Undercover?

A party game of bluffing for **4–10 friends**. Everyone receives a secret
word… but one or two players secretly got a **different** word, and one
player may have got **no word at all**. Talk about your word, listen
carefully, and vote out the fakers — before they outlast you.

### The roles

| Role | You get | Your job |
|------|---------|----------|
| 🧑‍🌾 **Civilian** (majority) | The same word as the other civilians | Find the impostors and vote them out |
| 🕵️ **Undercover** | A *slightly different* word (e.g. Coffee vs Milk tea) | Blend in — pretend you have the same word as everyone |
| 🎭 **Mr. White** | **No word** | Improvise clues, figure out the word, don't get caught |

Nobody knows anyone else's role. Undercover doesn't know they're the odd
one out — the words are close enough that you can't always tell whose is
"the real one".

### One game, step by step

1. **📁 Get your word** — at the start, your secret word appears (Mr. White
   sees "You are Mr. White 🤫" instead). Only you can see it. The host may
   redraw the word pair up to 2 times if it's a bad draw.
2. **✍️ Give your clue** — in a random order, each player types **one
   sentence** about their word (30s per turn by default). Don't say the word
   itself; don't be too obvious either. Chat and microphones are locked
   until everyone has had their turn. Run out of time → your turn is
   skipped.
3. **💬 Discuss** — free talk with voice and chat (3 minutes by default).
   Accuse, defend, bluff. The host can start the vote early.
4. **🗳️ Vote** — tap the player you suspect. You can't vote for yourself,
   and nobody sees who you picked. You may change your vote until everyone
   has voted or time runs out. Not voting counts as a skip.
5. **📣 Verdict** — the player with the most votes is eliminated and their
   role is revealed. **Tie**, or skips ≥ the top count → **nobody is
   eliminated** and a new clue round begins.
6. **🎭 Mr. White's last chance** — if Mr. White is the one voted out, they
   get one guess (20s) at the civilians' word. **Correct → Mr. White
   instantly wins the whole game, alone.** Wrong → the game continues.
7. **👻 After elimination** — eliminated players stay at the table as
   spectators: they can watch and react, but not talk, chat, or vote. If
   nobody has won yet, a new round starts at step 2.

### How you win

- **Civilians win** when every Undercover and Mr. White has been eliminated.
- **The impostor team wins** (Undercover + Mr. White together) when only
  **2 players remain** and at least one of them is an impostor.
- **Mr. White wins solo** by guessing the civilians' word when voted out.

Every winner gets **+1 point**; scores stay on the wall board across
rematches in the same room.

### Rules worth knowing

- Room: 4–10 players; each nickname and character is unique in the room.
- The host configures the game: 1–3 Undercover, 0–2 Mr. White — impostors
  can be at most **half** the table. Also: word pack (VI/EN), place,
  weather, phase timers.
- Guests press **Ready**; the host can start once everyone is ready and
  there are at least 4 players.
- Leaving mid-game (or disconnecting for 2+ minutes) counts as being
  eliminated, and your role is revealed.
- After a game, only the host can start the rematch. Scores carry over;
  chat resets.

---

## Part 2 — Discrepancies found (implementation vs docs/UI)

All resolved in favour of **the implementation** — none of these change
gameplay; they are stale docs or unshipped UI.

1. **Impostor cap** — the original spec
   (`docs/superpowers/specs/2026-08-14-undercover-webgame-design.md`) says
   impostors must be *fewer than* civilians. The implementation
   (`rules.ts:validateStart`) allows impostors **up to half** the table
   (6 players → 3 impostors). README (v2c) documents the current rule; the
   spec is stale.
2. **Skip Vote has no UI** — the server fully supports
   `vote:cast {target:'skip'}` and the tally treats skips as
   elimination-blocking, but the client offers no skip button; the only way
   to skip is to let the timer run out. i18n keys `vote_skip`,
   `skip_label` exist unused. → The redesign adds an explicit skip
   affordance in the voting phase (small "Skip vote" ballot below the
   tray), no server change needed.
3. **Suspicion threads are dead** — `room.setThread` (red suspicion
   threads, describing/discussion phases) and all `board_*` /
   `board_hint*` strings survive on the server and in i18n, but no client
   code calls or renders them since the mockup-parity rebuild. → Either
   render threads in the redesign or remove the server feature; the
   proposal keeps them out of the lobby scope and flags the decision.
4. **Hold-to-reveal was dropped** — mockup and strings (`hold_reveal`,
   `hold_to_peek`, fingerprint button) describe a hold-to-peek
   interaction; production `DossierCard` renders the word instantly
   (`wordzone` hard-coded `revealed`) and the word also stays readable in
   the HUD word chip all game. The hint `hint_reveal` ("Hold the
   fingerprint…") is therefore wrong in production.
5. **Chat gating is stricter in the client than the server** — server only
   blocks chat during *describing*; the client also blocks it during
   reveal/voting/result. Harmless, but the guide documents the client
   behaviour (chat = lobby + discussion).
6. **Unused strings** — `vote_called`, `waiting_ready` variants, board
   strings, `hold_to_peek`: candidates for cleanup during implementation.
7. **Winner subtitle nuance** — when the impostor *team* wins, Mr. White
   also scores (+1) even though the banner credits "Undercover". Guide
   wording ("impostor team wins together") reflects the actual scoring.
