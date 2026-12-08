function binomCdf(k: number, n: number, p: number): number {
  if (p <= 0) return 1;
  if (p >= 1) return k >= n ? 1 : 0;
  let logTerm = n * Math.log(1 - p);
  let sum = Math.exp(logTerm);
  const logRatio = Math.log(p) - Math.log(1 - p);
  for (let i = 0; i < k; i++) {
    logTerm += Math.log(n - i) - Math.log(i + 1) + logRatio;
    sum += Math.exp(logTerm);
  }
  return sum;
}

export function clopperPearsonUpper(k: number, n: number, delta: number): number {
  if (n <= 0 || k >= n) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    if (binomCdf(k, n, mid) > delta) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function requiredZeroFlipN(epsilon: number, delta: number): number {
  return Math.ceil(Math.log(delta) / Math.log(1 - epsilon));
}
