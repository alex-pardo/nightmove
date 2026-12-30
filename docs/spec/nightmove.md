# Nightmove: spec

Status: **building since 2026-12-30**. Intent: [docs/intent/nightmove.md](../intent/nightmove.md). Plan: [tasks/plan.md](../../tasks/plan.md).

## 1. What we're building

A phone web app with one main button: **Continue**. Behind it is a path of 8 levels. A short test places you on the path, and your results decide what Continue opens next.

Each level has four parts:

1. **Lessons:** 3 to 5 minutes each, always moving pieces or answering, never just reading.
2. **Puzzles:** real positions on the level's topics, at your difficulty.
3. **Game:** a full game against a computer opponent near your strength.
4. **Review:** your 2 or 3 biggest mistakes, explained in plain words and replayed until you find a better move.

## 2. Rules for every screen

| Rule | What it means |
|---|---|
| One-handed | Portrait. The board fills the width, and all buttons sit below it in thumb reach. Tap a piece, then tap a square; dragging also works. Buttons are at least 44 px high. |
| Dark | Dark theme only. No white screens, including while loading, and no flashes. |
| Silent | The app contains no sound at all. No vibration either. |
| Interruptible | Every move or answer is saved immediately. Closing the app at any point loses nothing. No clocks or time limits. |
| Short | A lesson step or puzzle takes under about a minute. "Continue" is one tap from opening the app. |
| Clear | Right and wrong are shown with a symbol and words, not only color. |

## 3. Screens

| Screen | Contents |
|---|---|
| **Welcome** (first visit) | How to add the app to the home screen, then "Start the test". See section 9 for why this comes first. |
| **Home** | "Continue" with a line saying what it opens and why ("3 fork puzzles: you missed one in your last game"). Current level and its progress. Links to Path and Settings. |
| **Path** | The 8 levels: done, skipped, current or later. Any lesson can be reopened. "Test out" on the current level. |
| **Lesson** | Board, one or two sentences, one action. |
| **Puzzle** | Board, who is to move, "Hint" and "Show me". |
| **Game** | Board, last move, move list, and a toolbar: "Home", "Undo", "Flip", "New game" (asks to resign first) and "Settings". |
| **Review** | One mistake at a time: what happened, why, and "find a better move". |
| **Settings** | Copy or restore a backup, start over (asks first), licenses and source link. |

## 4. The starting test

- 12 puzzles, about 5 to 8 minutes. It can be stopped and resumed.
- It starts at puzzle difficulty 800. Each answer moves the estimate up or down, in big steps at first and smaller ones later.
- "I don't know" is a button and counts as a miss, so you never have to guess.
- No explanations during the test. It ends with your starting level and a short summary by topic.
- Earlier levels are marked **skipped**, not locked. You can open them any time.
- You can move the starting level up or down by one if the result feels wrong.

Puzzle difficulty numbers come from Lichess. They aren't the same as a playing rating, so the app shows levels and never shows the number as "your rating".

## 5. The 8 levels

"Difficulty" is the Lichess puzzle rating range, and "themes" are the Lichess tags used to pick puzzles.

| # | Level | Lessons | Puzzle themes | Difficulty |
|---|---|---|---|---|
| 1 | **Stop giving pieces away** | Rules people forget (castling, en passant, promotion, stalemate) · What pieces are worth · Is it safe? Counting attackers and defenders · The check before every move | `hangingPiece`, `mateIn1` | 400–700 |
| 2 | **Finish the game** | Checkmate with two rooks · With king and queen · With king and rook · Back-rank mate · Winning without stalemate | `mateIn1`, `backRankMate` | 600–850 |
| 3 | **Two threats at once** | Forks · Pins · Skewers · Checks, captures, threats: how to look for them | `fork`, `pin`, `skewer` | 750–1000 |
| 4 | **Start well** | Center, develop, castle · A simple plan as White (Italian setup) · Answering 1.e4 and 1.d4 as Black · Punishing an early queen attack | `opening`, `fork`, `hangingPiece` | 850–1050 |
| 5 | **Hidden threats** | Discovered attack · Double check · Removing the defender · Trapping a piece | `discoveredAttack`, `doubleCheck`, `capturingDefender`, `trappedPiece` | 950–1200 |
| 6 | **Have a plan** | Improve your worst piece · Open files and strong squares · Weak pawns · Trade when ahead, and when not to | Mixed review of levels 1–5 | 1000–1200 |
| 7 | **Attack and defend** | Mate in two · Attacking a castled king · Defending: find their threat first · When to attack and when to wait | `mateIn2`, `kingsideAttack`, `defensiveMove` | 1050–1300 |
| 8 | **Win the endgame** | Can the king catch the pawn? · King against king (opposition) · Passed pawns · Basic rook endings · Turning an extra piece into a win | `pawnEndgame`, `rookEndgame`, `promotion`, `advancedPawn` | 1100–1400 |

That's 34 lessons. Eight levels is a starting point: more can be added later as new lesson files, so the code never assumes there are exactly 8. Level 6 is about judgment rather than tactics, so its lessons use more choice questions with explained answers.

### Possible later levels

Not part of this plan. Decide after using the first 8, based on which mistakes still show up in your games:

- **9. See further ahead:** calculating three moves deep, moves in between, quiet moves
- **10. Advanced tactics:** deflection, decoys, overloaded pieces, combined ideas
- **11. Pawns and structure:** isolated and doubled pawns, pawn breaks, good and bad bishops
- **12. A deeper opening set:** typical plans that follow from the openings in level 4

### Lesson steps

| Step | What you do |
|---|---|
| `show` | Read one or two sentences next to arrows on the board, then tap Next. At most two in a row. |
| `move` | Play the right move. Several moves can be accepted. Common wrong moves have their own explanation. |
| `tap` | Tap squares, for example "tap every piece that isn't protected". |
| `choice` | Pick one of 2 to 4 plans. Every option explains why it's right or wrong. |
| `playout` | Win a position against the computer, for example king and rook against king. |

A lesson has 5 to 10 steps. A wrong answer is explained and tried again. It never ends the lesson.

### Finishing a level

A level is done when all of these are true:

- every lesson is finished,
- you solved at least 8 of your last 10 puzzles on the level's topics, at the level's difficulty,
- you finished and reviewed one game. You don't have to win it.

**Test out:** 5 puzzles from the level. Solve 4 and the level is marked skipped.

## 6. How it follows your level

**Topic strength.** Each topic (fork, pin, hanging piece and so on) has its own number, starting from your test result. Solving a puzzle raises it and missing one lowers it, by more when the result is surprising (the standard Elo formula). Using a hint counts as half.

**Choosing puzzles.** Within 100 points of your strength in that topic, never one you've already solved. About 7 in 10 come from the current level, and 3 in 10 from your weakest earlier topics.

**When you struggle.** After 3 misses in a row on a topic, difficulty drops by 150 and the app offers that topic's lesson again.

**Missed puzzles come back** after 1, 3 and 7 days, then leave the queue. A new miss restarts the sequence.

**What Continue opens**, first match wins:

1. Anything unfinished: test, lesson, puzzle, game or review.
2. Topics from your last game review: 3 puzzles on each.
3. Missed puzzles due today, at most 5.
4. The next lesson in the current level.
5. Puzzles, until the level's puzzle goal is met.
6. A game, then its review.
7. The next level. After the last level: mixed puzzles and games, in turn.

Home always shows the reason, so the path never feels random.

## 7. The computer opponent

**The problem.** Stockfish's own "limit strength" setting can't go below 1320, which is too strong for the early levels. (Checked on version 19.0.2.)

**The solution.** Stockfish scores every legal move, and our code picks one. Stronger settings nearly always pick a top move. Weaker settings pick worse moves more often, up to a maximum mistake size. That gives the opponent the kind of mistakes you need to learn to punish.

- Strength goes from 0 to 10 in steps of 0.5. The test result sets the first value.
- A win adds 0.5, a loss removes 0.5, and a draw changes nothing.
- It always takes a mate in one from strength 3 upward.
- It answers within about a second, and never instantly, so you can see its move.
- You alternate colors. The board turns so that you're at the bottom.
- 3 take-backs per game, because mis-taps happen one-handed.

**Known limit:** we can prove that each setting beats the one below it, but not what human rating it equals. That's why strength follows your results.

## 8. Explaining mistakes

Explanations come from rules and Stockfish, not from an AI model. That makes them free, instant and predictable.

**Finding mistakes.** Stockfish checks each of your moves after the game. A mistake is a move that lowers your winning chances by 15 points or more. The review shows the 3 biggest. If there are none, it says so and shows your best move.

**Explaining them.** The first rule that fits is used:

| Rule | Example text |
|---|---|
| You allowed mate | "This lets Black play queen to h2, checkmate." |
| You missed mate | "You had checkmate here with rook to e8." |
| You left a piece unprotected | "Your knight on c3 has no protector, so the bishop takes it for free." |
| You missed a free piece | "The rook on a8 was unprotected. Your bishop could take it." |
| You allowed or missed a fork | "Their knight on c7 attacks your king and rook at the same time." |
| You lost a trade | "You gave a rook (5) for a bishop (3)." |
| None of these | "After this, Black wins a pawn. Better was knight to f3." and the moves play on the board. |

The same rules explain wrong puzzle moves. Moves are written in words first ("knight to f3"), with the notation (Nf3) beside them, so you pick it up over time.

**Known limit:** slow, strategic mistakes will often get the last, general explanation.

## 9. Saving progress

- Everything is one JSON value in `localStorage`, written after every action. It's small, and writing is immediate, so nothing is lost when the app closes.
- **iPhone risk:** Safari deletes a site's saved data after 7 days without a visit. Apps added to the home screen are exempt, but they have *separate* storage from Safari. So the app asks you to add it to the home screen **before** the test, or the test result would stay behind in Safari.
- The app also asks the browser to keep its data (`navigator.storage.persist()`).
- **Backup:** Settings can copy your progress as text to paste into your notes, and restore from it.
- If the saved data can't be read, the app keeps the damaged copy, tells you, and offers restore. It never overwrites it silently.

```ts
interface Save {
  version: 1
  placement: { done: boolean; answers: Answer[]; estimate: number }
  topics: Record<Topic, { strength: number; recent: boolean[]; missesInRow: number }>
  levels: Record<number, { status: 'later' | 'current' | 'done' | 'skipped'; lessonsDone: string[]; recent: boolean[]; gameReviewed: boolean }>
  current: Activity | null          // the unfinished test, lesson, puzzle, game or review
  solved: string[]                  // puzzle ids
  comeBack: { id: string; topic: Topic; due: string; step: 0 | 1 | 2 }[]
  repair: { topic: Topic; left: number }[]   // from the last game review
  bot: { strength: number; nextColor: 'w' | 'b' }
  games: { date: string; pgn: string; result: 'win' | 'loss' | 'draw'; strength: number; mistakes: number }[]
}
```

## 10. Technology

| Need | Choice | Why |
|---|---|---|
| App | Vite, TypeScript, Preact | Small and static. No server needed. |
| Chess rules | `chess.js` | Legal moves, check, mate, draws, PGN. |
| Board | `chessground` | Lichess's board. Handles touch, arrows and highlights. |
| Engine | `stockfish` 19, "lite single" build | 1.2 MB compressed. Runs in a Web Worker on any static host. Only these two files are shipped; the full package is about 200 MB. |
| Puzzles | Lichess puzzle database | CC0 license. A script picks about 300 per topic, and the result is committed as small JSON files. |
| Tests | Vitest, and Playwright for phone-size checks | |
| Hosting | Vercel, static | Deploys on push. |

No backend, database, analytics or AI calls. No service worker, so the app needs a connection to open.

**Puzzle supply** is not a concern. In a sample of about 10% of the database, after keeping only well-rated puzzles, forks alone had 3,476 under difficulty 1000. The thinnest topics at our difficulty are trapped piece (236 under 1200) and removing the defender (289), before counting the other 90%.

**License.** Stockfish and chessground are GPL-3.0, so Nightmove will be GPL-3.0 too, with a link to its source in Settings.

### Commands (set up in task 1)

```
npm run dev         # local server
npm test            # unit tests and lesson checks
npm run test:e2e    # phone-size browser tests
npm run build       # type check and production build
npm run puzzles     # rebuild puzzle files from the Lichess download
npm run bot:check   # play bot settings against each other
```

### Folders

```
src/
  app.tsx  save.ts  next.ts        # screens switch, saved progress, "what's next"
  chess/   Board.tsx engine.ts bot.ts explain.ts analyze.ts
  screens/ Welcome Home Path Placement Lesson Puzzle Game Review Settings
  lessons/ level1.ts … level8.ts   # content only
  puzzles/ rating.ts pick.ts
public/    puzzles/*.json  engine/  manifest.webmanifest  icons
scripts/   build-puzzles.ts  bot-check.ts
```

## 11. Testing

- **Logic** (rating, choosing, next step, bot, explanations, saving): unit tests.
- **Lessons:** one test goes through every lesson and checks that positions are legal, accepted moves are legal, and Stockfish agrees that they're good. Wrong chess content is the worst bug this app can have.
- **Resuming:** a browser test reloads the page in the middle of each activity and checks that nothing changed.
- **Phone feel:** checked by Alex at each checkpoint, on the real phone.

## 12. How we'll know it works

**The app is finished when** all 8 levels work from test to review on Alex's phone, and closing it at any point loses nothing.

**It teaches when**, after about three months:

- Alex beats casual players and can say what the plan was. This is the real test.
- Mistakes per game (stored for every game) are clearly fewer than in the first five games.
- The opponent's strength setting has gone up.

## 13. Boundaries

- **Always:** save after every action, run the tests before each commit, check lesson content with Stockfish.
- **Ask first:** adding a dependency, adding a server or database, changing the saved-data format after real use has begun, changing the levels.
- **Never:** play sound, use a light screen, send progress anywhere, delete saved progress without asking.

## 14. Not included

Everything the intent rules out, plus: offline use, an AI coach, streaks and notifications, daily goals, clocks, light theme, desktop layout (it works, but isn't designed for).
