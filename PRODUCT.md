# Product

<!-- impeccable:product-schema 1 -->

Confirmed with Alex on 2026-12-30. Details live in [docs/intent/nightmove.md](docs/intent/nightmove.md) and [docs/spec/nightmove.md](docs/spec/nightmove.md). Where they describe the audience as Alex only, this file is newer.

## Platform

web

## Users

Adults who know the basics of chess and want to beat casual players on purpose. They train alone on a phone, one-handed, in the dark, without sound, in bursts of 2 to 10 minutes, and may have to stop at any moment. Alex is the first of them and checks the app on a real phone.

Their job: get better without having to decide what to study next.

Not the audience: people who don't yet know how the pieces move, and tournament players.

## Product Purpose

A chess trainer that tests your level, skips what you already know, and always tells you what to do next.

Success, after about three months: the player beats casual players and can say what the plan was, makes clearly fewer mistakes per game than in their first five games, and faces a stronger computer opponent than at the start.

## Positioning

One Continue button always opens the right next thing and says why. A starting test, puzzle results and games all feed that choice. Existing sites feel scattered and don't follow the player's level.

## Operating Context

- Opened from the phone's home screen, in portrait. Installing comes before the starting test, because Safari deletes a site's data after 7 days without a visit and the installed app has separate storage.
- Sessions get interrupted, even mid-game. Every move or answer is saved immediately, and the app resumes exactly where it stopped.
- The path has levels, each with lessons, puzzles, a game against the computer, and a review of the biggest mistakes.

## Capabilities and Constraints

**Built:** Welcome, the starting test, Home with Continue, Path, testing out of a level, lessons for levels 1 and 2, puzzles for all 8 levels, full games against a computer opponent (strength 0 to 10), explanations of wrong puzzle moves, and Settings with backup, restore and start over.

**Planned, not built:** the Review screen and mistakes shaping what comes next, and lessons for levels 3 to 8. Do not present these as available.

**Constraints:**
- Static web app: Vite, TypeScript, Preact, chess.js, chessground, Stockfish. No server, database, analytics or AI calls. It needs a connection to open.
- Progress stays in the browser on the player's own phone and is never sent anywhere. It is never deleted or overwritten without asking.
- Silent: no sound and no vibration. Dark only: no light screens or flashes, including while loading.
- One-handed: the board fills the width, with buttons below it in thumb reach.
- No clocks or time limits.
- Desktop works but isn't designed for.
- GPL-3.0, with a link to the source in Settings.

**Out of scope (reconfirmed for the wider audience):** accounts, syncing between devices, playing other people, leaderboards, deep opening theory, tournament preparation. The spec also excludes offline use, an AI coach, streaks, notifications, daily goals and a light theme.

**Terminology:** Levels are shown by name and number. Puzzle difficulty comes from Lichess and is never shown as "your rating". Level statuses are done, skipped, current and later; earlier levels are skipped, not locked.

**Open:** the Welcome screen only explains installing with Safari on iPhone. Whether other phones get their own instructions is undecided.

## Brand Commitments

- **Name:** Nightmove.
- **Icon:** the existing app icon (`assets/icon.svg`, `public/icons/`).
- **Voice:** plain words and short everyday sentences, with no hype. Moves are written in words first ("knight to f3"), with the notation (Nf3) beside them. The app is in English.

The rest of the current look is not a commitment.

## Evidence on Hand

- 5,400 Lichess puzzles in `public/puzzles/` (CC0).
- Computer opponent test results in `docs/bot-strength.md`. They show how each strength does against the one below, not a human rating.
- Lessons for levels 1 and 2 in `src/lessons/`, with their chess checked against Stockfish.

There are no testimonials, user numbers, press or proof of learning results yet. Do not invent any.

## Product Principles

1. **Always say what's next, and why.** The player never has to choose what to study, and the path never feels random.
2. **Losing nothing beats everything else.** Any screen can be dropped at any moment.
3. **Explain, don't just mark wrong.** Mistakes get a true reason in plain words and another try.
4. **Do, don't read.** Lessons mean moving pieces or answering.
5. **Wrong chess is the worst bug.** Check chess content with the engine before it ships.

## Accessibility & Inclusion

WCAG 2.2 AA on every screen, including screen reader and keyboard use, plus the project's own rules:

- Buttons at least 44 px high, and labeled.
- Right and wrong shown with a symbol and words, never color alone.
- Reduced motion respected.
- Lighthouse accessibility score of 95 or more.

This is the target. The current screens, including the board, have not been audited against it.
