import { level1Lessons } from './level1.ts'
import { level2Lessons } from './level2.ts'
import { sample } from './sample.ts'
import type { Lesson, Level } from './types.ts'

export const levels: Level[] = [
  {
    id: 1,
    title: 'Stop giving pieces away',
    topics: ['hangingPiece', 'mateIn1'],
    difficulty: [400, 700],
    lessons: level1Lessons,
  },
  { id: 2, title: 'Finish the game', topics: ['mateIn1', 'backRankMate'], difficulty: [600, 850], lessons: level2Lessons },
  { id: 3, title: 'Two threats at once', topics: ['fork', 'pin', 'skewer'], difficulty: [750, 1000], lessons: [] },
  { id: 4, title: 'Start well', topics: ['opening', 'fork', 'hangingPiece'], difficulty: [850, 1050], lessons: [] },
  {
    id: 5,
    title: 'Hidden threats',
    topics: ['discoveredAttack', 'doubleCheck', 'capturingDefender', 'trappedPiece'],
    difficulty: [950, 1200],
    lessons: [],
  },
  {
    id: 6,
    title: 'Have a plan',
    // Mixed review of levels 1-5.
    topics: [
      'hangingPiece', 'mateIn1', 'backRankMate', 'fork', 'pin', 'skewer', 'opening',
      'discoveredAttack', 'doubleCheck', 'capturingDefender', 'trappedPiece',
    ],
    difficulty: [1000, 1200],
    lessons: [],
  },
  {
    id: 7,
    title: 'Attack and defend',
    topics: ['mateIn2', 'kingsideAttack', 'defensiveMove'],
    difficulty: [1050, 1300],
    lessons: [],
  },
  {
    id: 8,
    title: 'Win the endgame',
    topics: ['pawnEndgame', 'rookEndgame', 'promotion', 'advancedPawn'],
    difficulty: [1100, 1400],
    lessons: [],
  },
]

export function findLesson(id: string): { level: Level; lesson: Lesson } | undefined {
  for (const level of levels) {
    const lesson = level.lessons.find((l) => l.id === id)
    if (lesson) return { level, lesson }
  }
  if (import.meta.env?.DEV && id === sample.id) return { level: levels[0], lesson: sample }
}
