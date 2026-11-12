// Spec fidelity-proof: blind A/B pairs, chance-aware scoring, numeric style match.

export interface Pair {
  message: string;
  a: string;
  b: string;
  original: 'a' | 'b';
}

/** Small seeded PRNG so a blind test can be replayed exactly (Requirement 1.2). */
export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Requirement 1.1 + 1.2: original first in exactly half (rounded) of the pairs, positions shuffled by the seed. */
export function makeBlindPairs(messages: string[], originals: string[], revived: string[], seed: number): Pair[] {
  const n = Math.min(messages.length, originals.length, revived.length);
  const rnd = mulberry32(seed);
  const firsts = Array.from({ length: n }, (_, i) => i < Math.floor(n / 2) || (i === Math.floor(n / 2) && n % 2 === 1 && rnd() < 0.5));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [firsts[i], firsts[j]] = [firsts[j], firsts[i]];
  }
  return Array.from({ length: n }, (_, i) =>
    firsts[i]
      ? { message: messages[i], a: originals[i], b: revived[i], original: 'a' as const }
      : { message: messages[i], a: revived[i], b: originals[i], original: 'b' as const },
  );
}

/** P(X >= k) for X ~ Binomial(n, 0.5): the chance of scoring at least k by guessing. */
export function chanceAtLeast(k: number, n: number): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let logC = 0; // log C(n, 0)
  let total = 0;
  for (let i = 0; i <= n; i++) {
    if (i > 0) logC += Math.log(n - i + 1) - Math.log(i);
    if (i >= k) total += Math.exp(logC - n * Math.LN2);
  }
  return Math.min(1, Math.max(0, total));
}

export interface GuessScore {
  correct: number;
  n: number;
  accuracy: number;
  pChance: number;
  indistinguishable: boolean;
}

/** Requirement 1.3, 1.4, 2.2: score guesses; a result not better than chance means the voices could not be told apart. */
export function scoreGuesses(pairs: Pair[], guesses: ('a' | 'b' | null)[]): GuessScore {
  const n = pairs.length;
  const correct = pairs.filter((p, i) => guesses[i] === p.original).length;
  const pChance = chanceAtLeast(correct, n);
  return { correct, n, accuracy: n ? correct / n : 0, pChance, indistinguishable: pChance > 0.05 };
}

// ---------- style match (Requirement 3) ----------

const words = (t: string) => t.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

/** Style features, each scaled to roughly 0..1 so no single feature dominates. */
export function styleVector(t: string): number[] {
  const w = words(t);
  const sentences = t.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim()).length || 1;
  const lower = ` ${t.toLowerCase()} `;
  const per = (n: number) => Math.min(1, n / Math.max(1, w.length / 10));
  return [
    Math.min(1, w.length / 200),
    Math.min(1, w.length / sentences / 40),
    /\?["')\]\s]*$/.test(t.trim()) ? 1 : 0,
    per((t.match(/!/g) ?? []).length),
    /^\s*(?:[-*•]|\d+[.)])\s+\S/m.test(t) ? 1 : 0,
    /^\s*#{1,6}\s+\S/m.test(t) ? 1 : 0,
    per((t.match(/\p{Extended_Pictographic}/gu) ?? []).length),
    per((t.match(/,/g) ?? []).length),
    per((lower.match(/\b(i|me|my|i'm|i'd|i'll)\b/g) ?? []).length),
    per((lower.match(/\b(you|your|you're|you'll)\b/g) ?? []).length),
  ];
}

const mean = (vs: number[][]) => vs[0].map((_, i) => vs.reduce((s, v) => s + v[i], 0) / vs.length);

/** 100 * cosine similarity of the mean style vectors; 100 for identical sets, symmetric, within 0..100. */
export function styleMatch(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const x = mean(a.map(styleVector));
  const y = mean(b.map(styleVector));
  const dot = x.reduce((s, v, i) => s + v * y[i], 0);
  const nx = Math.hypot(...x);
  const ny = Math.hypot(...y);
  if (nx === 0 && ny === 0) return 100;
  if (nx === 0 || ny === 0) return 0;
  return Math.round(Math.min(100, Math.max(0, (100 * dot) / (nx * ny))) * 10) / 10;
}
