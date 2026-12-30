# Checkmate: implementation plan

Status: **planning only. Questions answered 2026-12-30; building waits for Alex to say go**. Spec: [docs/spec/checkmate.md](../docs/spec/checkmate.md). Full tasks with checkboxes: [tasks/todo.md](todo.md).

## Overview

30 tasks in 7 phases build a static web app on Vercel. Each phase ends with something to try on the phone. The first version worth using daily is **checkpoint D**, after task 20: the starting test, levels 1 and 2 in full, and puzzles and games for every level. Phases 5 and 6 add game reviews and the other lessons.

## Decisions

| Decision | Reason |
|---|---|
| Static app, no server | One user, and progress stays on the phone. Nothing to maintain or pay for. |
| `localStorage`, saved after every action | Writes are immediate, so closing the app never loses a move. |
| Home-screen install before the test | iPhones delete unused website data after 7 days, and an installed app doesn't share Safari's data. |
| Our own move choice on top of Stockfish | Stockfish's weakest rated setting is 1320, too strong for early levels. |
| Rule-based explanations | Free, instant and testable. An AI coach could be added later if the general text shows up too often. |
| Lichess puzzles, chosen ahead of time | Free to use, already rated by difficulty and tagged by topic. |
| Lessons are data, checked by Stockfish | Lessons can be added without code, and wrong chess gets caught. |
| GPL-3.0 | Required by Stockfish and chessground. |

## What depends on what

```
1 Setup
├─ 2 Board ──────────┬─ 9 Puzzle screen ─┐
├─ 3 Saved progress ─┤                   ├─ 12 Explained puzzles ─┐
├─ 8 Puzzle files ───┴─ 10 Strength ─────┤                        │
│                                        └─ 13 Starting test ─────┤
└─ 4 Vercel ─ 5 Stockfish ─┬─ 6 Opponent ─ 7 Game ────────────────┤
                           └─ 11 Explain ─ (12, 21)               │
   14 Lesson player ─ 15 Level 1 ─ 16 Win a position ─ 17 Level 2 ┤
                                                                  │
                              18 Home ─ 19 Path, 20 Settings ─────┘
   7 + 11 ─ 21 Find mistakes ─ 22 Review ─ 23 Shapes what's next
   15 + 16 ─ 24–29 Levels 3–8
   everything ─ 30 Final check
```

The diagram shows the main lines. The exact dependencies are in the task list.

## Task list

### Phase 1: On your phone

- Task 1: Project setup (M; needs nothing)
- Task 2: A board you can play on (M; needs 1)
- Task 3: Saved progress (S; needs 1)
- Task 4: Live on Vercel, installable (M; needs 2, 3)
- **Checkpoint A: on your phone**

### Phase 2: The opponent (biggest technical risk)

- Task 5: Stockfish in the browser (M; needs 4)
- Task 6: Opponent strength 0 to 10 (M; needs 5)
- Task 7: Play a full game (M; needs 3, 6)
- **Checkpoint B: a fair opponent**

### Phase 3: Puzzles that follow you

- Task 8: Puzzle files (S; needs 1)
- Task 9: Solve a puzzle (M; needs 2, 3, 8)
- Task 10: Topic strength and puzzle choice (M; needs 3, 8)
- Task 11: Explain a bad move (M; needs 5)
- Task 12: Explain wrong puzzle moves (S; needs 9, 10, 11)
- **Checkpoint C: puzzles**

### Phase 4: Test, lessons and the path

- Task 13: The starting test (M; needs 7, 9, 10)
- Task 14: Lesson player (M; needs 2, 3)
- Task 15: Level 1 lessons, and the lesson checker (M; needs 5, 14)
- Task 16: "Win this position" step (S; needs 7, 14)
- Task 17: Level 2 lessons (S; needs 15, 16)
- Task 18: Home and "what's next" (M; needs 7, 12, 13, 17)
- Task 19: Path screen and testing out (M; needs 18)
- Task 20: Settings and backup (S; needs 3, 18)
- **Checkpoint D: first real version**

### Phase 5: Learn from your games

- Task 21: Find the mistakes in a game (S; needs 7, 11)
- Task 22: Review screen (M; needs 21)
- Task 23: Mistakes shape what comes next (S; needs 18, 22)
- **Checkpoint E: the full loop**

### Phase 6: The other levels (any order, can run in parallel)

- Task 24: Level 3 lessons: Two threats at once (S; needs 15, 16)
- Task 25: Level 4 lessons: Start well (S; needs 15, 16)
- Task 26: Level 5 lessons: Hidden threats (S; needs 15, 16)
- Task 27: Level 6 lessons: Have a plan (S; needs 15, 16)
- Task 28: Level 7 lessons: Attack and defend (S; needs 15, 16)
- Task 29: Level 8 lessons: Win the endgame (S; needs 15, 16)

### Phase 7: Finish

- Task 30: Final phone check (M; needs 19, 20, 23, 24–29)
- **Checkpoint F: finished**

## What can run in parallel

- Task 8 can run beside tasks 2 to 7.
- Tasks 11 and 14 are independent of each other.
- Tasks 24 to 29 are independent of each other.
- Tasks that change `src/app.tsx`, `src/next.ts` or `src/save.ts` should run one after another.

## Risks

| Risk | Impact | What we do |
|---|---|---|
| The opponent's mistakes feel random, not human | High | Built early (task 6), judged by Alex at checkpoint B before anything depends on it. |
| A lesson or explanation teaches something false | High | Stockfish checks all lessons. Explanation rules are tested on tricky positions. Alex checks real ones at C and E. |
| Lessons are correct but dull | High | Alex tries levels 1 and 2 for a week before the other 25 are written. |
| Progress is lost | High | Home-screen install, a request to keep data, backup, and no silent overwriting. |
| Stockfish is slow or drains the phone's battery | Medium | Measured on the real phone in task 5. Lower depth if needed. |
| The test places Alex in a level whose lessons don't exist yet | Medium | Puzzles and games work at every level from checkpoint D, and that level's lessons get written first. |
| Brand-new major versions (Vite 8, Preact 11, TypeScript 7) don't work together | Low | Task 1 proves it. Step back one major version if needed. |

## Answers from Alex (2026-12-30)

1. **Levels:** start with these 8. They may be too few, so more can follow. Nothing in the code may assume there are exactly 8.
2. **Phone:** iPhone.
3. **Source code:** the GitHub repository can be public.
4. **Vercel:** creating the project and pushing is approved.
