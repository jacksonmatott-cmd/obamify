/*
 * Browser adaptation of Spu7Nix's Obamify genetic pixel assignment.
 * Original MIT copyright: Copyright (c) 2025 Spu7Nix. See LICENSE.
 * Keeps the weighted RGB + squared spatial heuristic, beneficial pair swaps,
 * 128 trials per cell per generation, shrinking search radius and convergence.
 * Uses a seeded JS PRNG instead of frand; assignments are not bit-identical.
 */
(function (root) {
  'use strict';
  async function assignPixels(input, report = function () {}, cancelled = function () { return false; }) {
    const { size, source, target, weights, proximity = 13 } = input;
    const n = size * size;
    if (!Number.isInteger(size) || size < 2 || size > 256 || source.length !== n * 4 || target.length !== n * 4 || weights.length !== n) {
      throw new Error('Invalid transformation image buffers.');
    }
    const assignments = new Uint32Array(n);
    const scores = new Float64Array(n);
    const sx = new Uint16Array(n), sy = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
      assignments[i] = i; sx[i] = i % size; sy[i] = (i / size) | 0;
    }
    let seed = 12345;
    function random() {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = seed;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
    function cost(src, dst, dx, dy) {
      const si = src * 4, ti = dst * 4;
      const r = source[si] - target[ti], g = source[si + 1] - target[ti + 1], b = source[si + 2] - target[ti + 2];
      const x = sx[src] - dx, y = sy[src] - dy;
      const spatial = (x * x + y * y) * proximity;
      return (r * r + g * g + b * b) * weights[dst] + spatial * spatial;
    }
    for (let i = 0; i < n; i++) scores[i] = cost(i, i, sx[i], sy[i]);
    const initialScore = scores.reduce((a, b) => a + b, 0);
    const pause = () => new Promise(resolve => setTimeout(resolve, 0));
    let radius = size, generations = 0, totalSwaps = 0;
    while (true) {
      let swaps = 0;
      for (let trial = 0; trial < 128 * n; trial++) {
        const a = (random() * n) | 0;
        const ax = a % size, ay = (a / size) | 0;
        const bx = Math.max(0, Math.min(size - 1, ax + ((random() * (radius * 2 + 1)) | 0) - radius));
        const by = Math.max(0, Math.min(size - 1, ay + ((random() * (radius * 2 + 1)) | 0) - radius));
        const b = by * size + bx;
        const aOnB = cost(assignments[a], b, bx, by);
        const bOnA = cost(assignments[b], a, ax, ay);
        if (scores[a] + scores[b] > aOnB + bOnA) {
          const oldA = assignments[a];
          assignments[a] = assignments[b]; assignments[b] = oldA;
          scores[a] = bOnA; scores[b] = aOnB; swaps++;
        }
        // Let fallback mode remain interactive, including Cancel and navigation.
        if (trial > 0 && trial % 131072 === 0) {
          if (cancelled()) throw new Error('Cancelled');
          await pause();
        }
      }
      generations++; totalSwaps += swaps;
      if (cancelled()) throw new Error('Cancelled');
      if (radius < 4 && swaps < 10) {
        const finalScore = scores.reduce((a, b) => a + b, 0);
        return { assignments, initialScore, finalScore, generations, totalSwaps };
      }
      report({ progress: 1 - radius / size, generations, swaps });
      // Rust uses an f32 product followed by a truncating cast.
      radius = Math.trunc(Math.max(2, Math.fround(Math.fround(radius) * Math.fround(0.99))));
      await pause();
    }
  }
  root.FormaEngine = { assignPixels };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.FormaEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
