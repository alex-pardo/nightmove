# Checkmate: tasks

Spec: [docs/spec/checkmate.md](../docs/spec/checkmate.md). Plan: [tasks/plan.md](plan.md).

Size: S is 1–2 main files, M is 3–5. Every task also needs `npm test` and `npm run build` to pass.

---

# Phase 1: On your phone

## Task 1: Project setup

A Vite, TypeScript and Preact app that shows a dark page, with tests and a production build. Add the GPL-3.0 license.

**Done when:**

- [ ] `npm run dev`, `npm test` and `npm run build` all work
- [ ] The page is dark from the first paint, with no white flash
- [ ] `LICENSE` is GPL-3.0
- [ ] `npm audit` warnings are reviewed: fixed, or noted as affecting only development tools

**Check:**

- [ ] `npm test && npm run build`
- [ ] Manual: reload with a throttled network and watch for white

**Depends on:** None  
**Files:** `package.json`, `vite.config.ts`, `index.html`, `src/app.tsx`, `LICENSE`  
**Size:** M

## Task 2: A board you can play on

The board component: legal moves only, tap-tap and drag, promotion choice, last move and check highlighted, arrows. Used by every later screen.

**Done when:**

- [ ] Only legal moves can be played, including castling, en passant and all four promotions
- [ ] Tap-tap and drag both work at 375 px width
- [ ] The board can be turned, locked, and given arrows from outside

**Check:**

- [ ] Browser test plays a short game by tapping, including a promotion
- [ ] Manual: play a few moves with one thumb

**Depends on:** 1  
**Files:** `src/chess/Board.tsx`, `src/chess/board.css`, `e2e/board.spec.ts`  
**Size:** M

## Task 3: Saved progress

Load, save, back up and restore the `Save` value from the spec, checking anything read from storage or pasted in.

**Done when:**

- [ ] A save followed by a load gives back the same data
- [ ] Damaged data is kept under a second key and reported, never overwritten
- [ ] Restoring rejects invalid text and leaves current progress untouched

**Check:**

- [ ] `npm test -- save`

**Depends on:** 1  
**Files:** `src/save.ts`, `src/save.test.ts`  
**Size:** S

## Task 4: Live on Vercel, installable

Connect the repository to Vercel. Add the manifest, icons and the Welcome screen with home-screen instructions for iPhone (Safari). Make the GitHub repository public. Alex has approved the public repository, the Vercel project and the push.

**Done when:**

- [ ] The repository is public, after checking that its files and history contain nothing private
- [ ] The Vercel link opens the app on the iPhone
- [ ] Added to the home screen, it opens full screen and dark
- [ ] Welcome shows only in the browser on first visit, and can be passed

**Check:**

- [ ] `npm run build`
- [ ] Manual, on the phone: install, open, make moves

**Depends on:** 2, 3  
**Files:** `public/manifest.webmanifest`, `public/icons/`, `src/screens/Welcome.tsx`, `index.html`, `vercel.json`  
**Size:** M

## Checkpoint A: on your phone

- [ ] Tests and build pass
- [ ] Alex: the app opens from the home screen, and the board feels good with one thumb in a dark room

---

# Phase 2: The opponent (biggest technical risk)

## Task 5: Stockfish in the browser

Run Stockfish in a Web Worker behind one function: give a position, get scored moves. Load it only when needed.

**Done when:**

- [ ] Returns scores for all legal moves in a position, including mate scores
- [ ] A new request cancels the old one; a crash or failed download gives an error the screen can show, with retry
- [ ] The page stays responsive while it thinks

**Check:**

- [ ] `npm test -- engine` (runs the real engine in Node)
- [ ] Manual, on the phone: all moves scored to depth 8 in under 1 second. If slower, lower the depth and record it here

**Depends on:** 4  
**Files:** `src/chess/engine.ts`, `src/chess/engine.test.ts`, `scripts/copy-engine.ts`  
**Size:** M

## Task 6: Opponent strength 0 to 10

Pick a move from the scored list according to strength, as in spec section 7. Add a script that plays settings against each other.

**Done when:**

- [ ] With a fixed random seed, the same position gives the same move
- [ ] Each whole step up scores above 55% against the step below, over 100 games
- [ ] Strength 0 gives away pieces regularly; from strength 3 it always plays mate in one

**Check:**

- [ ] `npm test -- bot`
- [ ] `npm run bot:check`, with the results table saved in `docs/bot-strength.md`

**Depends on:** 5  
**Files:** `src/chess/bot.ts`, `src/chess/bot.test.ts`, `scripts/bot-check.ts`, `docs/bot-strength.md`  
**Size:** M

## Task 7: Play a full game

The Game screen: play, take back, resign, all endings, and resume after closing.

**Done when:**

- [ ] Mate, stalemate, repetition, 50-move and insufficient-material endings are detected and named in plain words
- [ ] Reloading at any point, including while the opponent is thinking, resumes the same game
- [ ] The result changes strength by 0.5, colors alternate, and take-backs stop at 3

**Check:**

- [ ] Browser test: play, reload, continue, resign
- [ ] Manual: one full game on the phone

**Depends on:** 3, 6  
**Files:** `src/screens/Game.tsx`, `src/app.tsx`, `src/save.ts`, `e2e/game.spec.ts`  
**Size:** M

## Checkpoint B: a fair opponent

- [ ] Tests and build pass
- [ ] Alex plays 2 or 3 games: do the mistakes look believable, and is the strength in the right area?
- [ ] Adjust strength settings before going on

---

# Phase 3: Puzzles that follow you

## Task 8: Puzzle files

A script that reads the Lichess download and writes about 300 puzzles per topic, spread evenly over the difficulty range. The 311 MB download is not committed.

**Done when:**

- [ ] Every topic in the spec has at least 200 puzzles across its difficulty range
- [ ] Only well-rated puzzles: popularity 85+, 500+ plays, rating deviation 90 or less
- [ ] All positions and solutions are legal, and all files together are under 1 MB

**Check:**

- [ ] `npm run puzzles`, then `npm test -- puzzles`

**Depends on:** 1  
**Files:** `scripts/build-puzzles.ts`, `public/puzzles/*.json` (generated), `src/puzzles/data.test.ts`, `.gitignore`  
**Size:** S

## Task 9: Solve a puzzle

The Puzzle screen: the opponent's move plays first, then you find each move. Includes Hint and Show me.

**Done when:**

- [ ] Multi-move puzzles work, with the opponent's replies played automatically
- [ ] Any checkmate is accepted, even if it isn't the listed move
- [ ] Reloading in the middle of a puzzle resumes at the same move

**Check:**

- [ ] Browser test: solve one, fail one, reload during one

**Depends on:** 2, 3, 8  
**Files:** `src/screens/Puzzle.tsx`, `src/app.tsx`, `e2e/puzzle.spec.ts`  
**Size:** M

## Task 10: Topic strength and puzzle choice

The rules in spec section 6: strength per topic, choosing by difficulty, struggling, and missed puzzles returning.

**Done when:**

- [ ] Solving raises strength, missing lowers it, and a hint counts as half
- [ ] Chosen puzzles are within 100 points and never already solved; if none are left, the range widens
- [ ] Missed puzzles return after 1, 3 and 7 days; 3 misses in a row lower difficulty by 150

**Check:**

- [ ] `npm test -- rating pick`, including a simulated player who ends within 100 points of their true strength

**Depends on:** 3, 8  
**Files:** `src/puzzles/rating.ts`, `src/puzzles/pick.ts`, tests beside them  
**Size:** M

## Task 11: Explain a bad move

One function that takes a position, the move played and the engine's answer, and returns a sentence, arrows and a topic. Rules are in spec section 8.

**Done when:**

- [ ] Each rule in the spec has at least 3 test positions with the expected text
- [ ] Positions where a rule looks right but isn't (a protected piece, a pinned attacker) are tested too
- [ ] There is always an answer: the general text is used when no rule fits

**Check:**

- [ ] `npm test -- explain`

**Depends on:** 5  
**Files:** `src/chess/explain.ts`, `src/chess/explain.test.ts`  
**Size:** M

## Task 12: Explain wrong puzzle moves

After a wrong move, show the opponent's best answer on the board with the explanation, then let you try again.

**Done when:**

- [ ] A wrong move shows a reason and the reply on the board
- [ ] If the engine isn't available, the puzzle still works with a simple "not this one"

**Check:**

- [ ] Browser test: a wrong move shows an explanation
- [ ] Manual: 10 puzzles on the phone, checking that the explanations are true

**Depends on:** 9, 10, 11  
**Files:** `src/screens/Puzzle.tsx`, `e2e/puzzle.spec.ts`  
**Size:** S

## Checkpoint C: puzzles

- [ ] Tests and build pass
- [ ] Alex solves about 20 puzzles: is the difficulty right, and do the explanations help?

---

# Phase 4: Test, lessons and the path

## Task 13: The starting test

12 puzzles that home in on your level, then a result you can adjust by one level.

**Done when:**

- [ ] A simulated player is placed in the right level or the one next to it at least 90% of the time
- [ ] It can be stopped and resumed, and "I don't know" counts as a miss
- [ ] The result sets topic strengths, the starting level, and the opponent's strength

**Check:**

- [ ] `npm test -- placement`
- [ ] Browser test: finish the test, with a reload in the middle

**Depends on:** 7, 9, 10  
**Files:** `src/screens/Placement.tsx`, `src/puzzles/placement.ts`, `src/puzzles/placement.test.ts`, `e2e/placement.spec.ts`  
**Size:** M

## Task 14: Lesson player

Play lessons made of `show`, `move`, `tap` and `choice` steps.

**Done when:**

- [ ] All four step types work, and a wrong answer explains and lets you retry
- [ ] Reloading resumes at the same step
- [ ] A lesson is only data: adding one needs no new screen code

**Check:**

- [ ] Browser test with a small sample lesson covering all four types

**Depends on:** 2, 3  
**Files:** `src/screens/Lesson.tsx`, `src/lessons/types.ts`, `src/app.tsx`, `e2e/lesson.spec.ts`  
**Size:** M

## Task 15: Level 1 lessons, and the lesson checker

Write the 4 lessons of level 1, plus the test that checks every lesson's chess with Stockfish.

**Done when:**

- [ ] 4 lessons of 5 to 10 steps, with at most two `show` steps in a row
- [ ] The checker fails on an illegal position, an illegal move, or an accepted move that Stockfish says is bad
- [ ] Common wrong moves have their own explanation

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all 4 on the phone, each about 3 to 5 minutes

**Depends on:** 5, 14  
**Files:** `src/lessons/level1.ts`, `src/lessons/lessons.test.ts`  
**Size:** M

## Task 16: "Win this position" step

Add the `playout` step: win a position against full-strength Stockfish.

**Done when:**

- [ ] The goal (checkmate or promotion) is recognized
- [ ] Stalemate or losing the winning piece is explained and restarts the position
- [ ] Reloading resumes the position

**Check:**

- [ ] Browser test: finish a two-rook checkmate, and cause a stalemate

**Depends on:** 7, 14  
**Files:** `src/screens/Lesson.tsx`, `src/lessons/types.ts`, `e2e/lesson.spec.ts`  
**Size:** S

## Task 17: Level 2 lessons

Write the 5 lessons on finishing the game.

**Done when:**

- [ ] 5 lessons that pass the lesson checker
- [ ] The three basic checkmates each end with a `playout`

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all 5 on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level2.ts`  
**Size:** S

## Task 18: Home and "what's next"

The Continue button and the ordered rules from spec section 6, with a visible reason. Levels finish by the rules in section 5.

**Done when:**

- [ ] Each rule has a test, and the first match wins
- [ ] The number of levels comes from the lesson files: a test adds a 9th level without changing other code
- [ ] A level without lessons yet still offers puzzles and a game
- [ ] Home reaches the activity in one tap

**Check:**

- [ ] `npm test -- next`
- [ ] Browser test: finish level 1 from start to end with prepared data

**Depends on:** 7, 12, 13, 17  
**Files:** `src/next.ts`, `src/next.test.ts`, `src/screens/Home.tsx`, `src/app.tsx`  
**Size:** M

## Task 19: Path screen and testing out

The list of all levels, reopening lessons, and the 5-puzzle test to skip a level.

**Done when:**

- [ ] Status of every level is shown in words
- [ ] 4 of 5 correct skips the level; fewer changes nothing except topic strengths
- [ ] Skipped and finished lessons can be reopened

**Check:**

- [ ] Browser test: test out of a level

**Depends on:** 18  
**Files:** `src/screens/Path.tsx`, `src/next.ts`, `src/app.tsx`, `e2e/path.spec.ts`  
**Size:** M

## Task 20: Settings and backup

Copy and restore a backup, start over, licenses and source link.

**Done when:**

- [ ] A backup from one browser restores in another
- [ ] Restore and start over ask before replacing anything
- [ ] Licenses for Stockfish, chessground, chess.js and the puzzles are listed

**Check:**

- [ ] Browser test: back up, start over, restore

**Depends on:** 3, 18  
**Files:** `src/screens/Settings.tsx`, `src/app.tsx`, `e2e/settings.spec.ts`  
**Size:** S

## Checkpoint D: first real version

- [ ] Tests and build pass
- [ ] Alex takes the test and uses the app for about a week
- [ ] Choose which level's lessons to write first, based on where the test placed Alex
- [ ] From here on, a change to the saved format needs a migration

---

# Phase 5: Learn from your games

## Task 21: Find the mistakes in a game

Check each of your moves with Stockfish after a game and keep the 3 biggest mistakes, with explanations.

**Done when:**

- [ ] Finds the planted mistakes in 3 prepared games and reports none in a clean one
- [ ] A 40-move game takes under 30 seconds on the phone, with visible progress
- [ ] Closing during analysis continues or restarts it without losing the game

**Check:**

- [ ] `npm test -- analyze`
- [ ] Manual: time it on the phone

**Depends on:** 7, 11  
**Files:** `src/chess/analyze.ts`, `src/chess/analyze.test.ts`  
**Size:** S

## Task 22: Review screen

Show each mistake, why it was one, and let you find a better move.

**Done when:**

- [ ] Any move about as good as the best one is accepted, not just the top move
- [ ] A game without mistakes shows your best move instead
- [ ] Reloading resumes at the same mistake, and finishing marks the game reviewed

**Check:**

- [ ] Browser test with a prepared game
- [ ] Manual: review 2 real games and check that the explanations are true

**Depends on:** 21  
**Files:** `src/screens/Review.tsx`, `src/screens/Game.tsx`, `src/app.tsx`, `e2e/review.spec.ts`  
**Size:** M

## Task 23: Mistakes shape what comes next

Topics from the review lower that topic's strength and add 3 puzzles each. Level completion now requires the review.

**Done when:**

- [ ] A missed fork in a game leads to fork puzzles next, and Home says why
- [ ] Mistakes with no topic add nothing
- [ ] Mistakes per game are stored

**Check:**

- [ ] `npm test -- next`
- [ ] Browser test: review, then Continue opens the right puzzles

**Depends on:** 18, 22  
**Files:** `src/next.ts`, `src/next.test.ts`, `src/save.ts`, `src/screens/Review.tsx`  
**Size:** S

## Checkpoint E: the full loop

- [ ] Tests and build pass
- [ ] Lesson, puzzles, game, review and follow-up puzzles work in sequence on the phone
- [ ] Alex: did the review teach you something true?

---

# Phase 6: The other levels (any order, can run in parallel)

## Task 24: Level 3 lessons: Two threats at once

Write the 4 lessons listed for level 3 in spec section 5.

**Done when:**

- [ ] 4 lessons that pass the lesson checker
- [ ] Each lesson ends with 2 or more positions solved without help

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all lessons on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level3.ts`  
**Size:** S

## Task 25: Level 4 lessons: Start well

Write the 4 lessons listed for level 4 in spec section 5.

**Done when:**

- [ ] 4 lessons that pass the lesson checker
- [ ] No line to memorize is longer than 6 moves, and each move has its reason

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all lessons on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level4.ts`  
**Size:** S

## Task 26: Level 5 lessons: Hidden threats

Write the 4 lessons listed for level 5 in spec section 5.

**Done when:**

- [ ] 4 lessons that pass the lesson checker
- [ ] Each lesson ends with 2 or more positions solved without help

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all lessons on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level5.ts`  
**Size:** S

## Task 27: Level 6 lessons: Have a plan

Write the 4 lessons listed for level 6 in spec section 5.

**Done when:**

- [ ] 4 lessons that pass the lesson checker
- [ ] Every `choice` option explains why it is right or wrong, and Stockfish agrees with the recommended plan

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all lessons on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level6.ts`  
**Size:** S

## Task 28: Level 7 lessons: Attack and defend

Write the 4 lessons listed for level 7 in spec section 5.

**Done when:**

- [ ] 4 lessons that pass the lesson checker
- [ ] Each lesson ends with 2 or more positions solved without help

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all lessons on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level7.ts`  
**Size:** S

## Task 29: Level 8 lessons: Win the endgame

Write the 5 lessons listed for level 8 in spec section 5.

**Done when:**

- [ ] 5 lessons that pass the lesson checker
- [ ] At least 3 lessons end with a `playout`

**Check:**

- [ ] `npm test -- lessons`
- [ ] Manual: play all lessons on the phone

**Depends on:** 15, 16  
**Files:** `src/lessons/level8.ts`  
**Size:** S

---

# Phase 7: Finish

## Task 30: Final phone check

Go through every screen against the rules in spec section 2 and fix what fails.

**Done when:**

- [ ] Every activity survives a reload at every step
- [ ] All text has readable contrast, all buttons are at least 44 px and labeled, and reduced motion is respected
- [ ] Home is usable within 2 seconds on a slow 4G connection, and the engine never delays it

**Check:**

- [ ] `npm test && npm run test:e2e && npm run build`
- [ ] Lighthouse on the live site: accessibility 95 or more

**Depends on:** 19, 20, 23, 24–29  
**Files:** `e2e/resume.spec.ts` and small fixes  
**Size:** M

## Checkpoint F: finished

- [ ] All 8 levels work from test to review on the phone
- [ ] Everything in spec section 12, "the app is finished when", is true
- [ ] README explains how to run and update the app
