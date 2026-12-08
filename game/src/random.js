// Pocket Street Soccer — small deterministic PRNG (mulberry32).
// Used for kickoff jitter, crowd placement, AI wander, etc., so a
// seeded match can be replayed exactly.

export function createRandom(seed) {
  let state = seed >>> 0;

  // One raw 32-bit step of the mulberry32 sequence.
  function nextUint32() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  function next() {
    return nextUint32() / 4294967296;
  }

  function range(a, b) {
    return a + (b - a) * next();
  }

  function int(a, b) {
    // Inclusive on both ends.
    return Math.floor(range(a, b + 1));
  }

  function pick(arr) {
    return arr[Math.floor(next() * arr.length)];
  }

  return { next, range, int, pick };
}
