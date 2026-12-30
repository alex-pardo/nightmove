// Ship only the lite single-threaded engine (and its license), not the whole 200 MB package.
import { copyFileSync, mkdirSync } from 'node:fs'

const from = new URL('../node_modules/stockfish/', import.meta.url)
const to = new URL('../public/engine/', import.meta.url)
mkdirSync(to, { recursive: true })
for (const file of ['bin/stockfish-19-lite-single.js', 'bin/stockfish-19-lite-single.wasm', 'Copying.txt']) {
  copyFileSync(new URL(file, from), new URL(file.replace('bin/', ''), to))
}
