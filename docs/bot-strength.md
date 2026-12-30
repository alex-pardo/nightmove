# Opponent strength check

Each row plays strength n+1 against strength n, 100 games per pair (colors alternate; games 2k and 2k+1 share an opening). Engine depth 6, seed 2026.
Games that reach 200 plies are scored as draws. Loss is the engine's cp loss from its own analysis; mates count as 1000 cp; big mistakes lose more than 300 cp.

## Each step

| Step (stronger vs weaker) | Score % of stronger | Wins | Draws | Losses |
| --- | ---: | ---: | ---: | ---: |
| 1 vs 0 | 85.0 | 75 | 20 | 5 |
| 2 vs 1 | 79.5 | 68 | 23 | 9 |
| 3 vs 2 | 86.0 | 78 | 16 | 6 |
| 4 vs 3 | 79.5 | 68 | 23 | 9 |
| 5 vs 4 | 80.0 | 69 | 22 | 9 |
| 6 vs 5 | 67.0 | 54 | 26 | 20 |
| 7 vs 6 | 59.5 | 46 | 27 | 27 |
| 8 vs 7 | 61.5 | 45 | 33 | 22 |
| 9 vs 8 | 56.5 | 43 | 27 | 30 |
| 10 vs 9 | 55.0 | 43 | 24 | 33 |

## Per strength

| Strength | Average cp loss per game | Big mistakes per game |
| ---: | ---: | ---: |
| 0 | 133.2 | 6.36 |
| 1 | 99.9 | 4.14 |
| 2 | 65.2 | 1.82 |
| 3 | 44.9 | 0.80 |
| 4 | 26.9 | 0.17 |
| 5 | 16.0 | 0.07 |
| 6 | 9.4 | 0.04 |
| 7 | 6.1 | 0.03 |
| 8 | 3.2 | 0.01 |
| 9 | 2.0 | 0.01 |
| 10 | 1.4 | 0.03 |
