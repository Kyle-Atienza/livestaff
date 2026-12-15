import type { Duration, Note, Score } from '@/music/types'

/** Development seed: "Mary Had a Little Lamb", 8 bars of 4/4. IDs are fixed so tests stay stable. */

let nextId = 1
const note = (step: number, dur: Duration): Note => ({ id: `seed-${nextId++}`, rest: false, step, dur })
const rest = (dur: Duration): Note => ({ id: `seed-${nextId++}`, rest: true, step: 0, dur })

// Steps from E4: C4 = -2, D4 = -1, E4 = 0, G4 = 2.
const C = -2
const D = -1
const E = 0
const G = 2

export const maryHadALittleLamb: Score = {
  title: 'Mary Had a Little Lamb',
  timeSignature: [4, 4],
  bpm: 100,
  notes: [
    // bar 1
    note(E, 1), note(D, 1), note(C, 1), note(D, 1),
    // bar 2
    note(E, 1), note(E, 1), note(E, 2),
    // bar 3
    note(D, 1), note(D, 1), note(D, 2),
    // bar 4
    note(E, 1), note(G, 1), note(G, 2),
    // bar 5
    note(E, 1), note(D, 1), note(C, 1), note(D, 1),
    // bar 6 (quarter rest on beat 4)
    note(E, 1), note(E, 1), note(E, 1), rest(1),
    // bar 7
    note(D, 1), note(D, 1), note(E, 1), note(D, 1),
    // bar 8
    note(C, 4),
  ],
}
