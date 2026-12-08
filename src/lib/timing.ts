export type TimingSummary = { min: number; median: number; p95: number | null; max: number; cold: number; warmMedian: number | null };

export async function timed<T>(fn: () => T | Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  return { result, ms: performance.now() - start };
}

export function createPhaseRecorder() {
  const map: Record<string, number> = {};
  return {
    async record<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
      const { result, ms } = await timed(fn);
      map[name] = (map[name] ?? 0) + ms;
      return result;
    },
    phases: () => ({ ...map }),
  };
}

function medianOf(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarize(values: number[]): TimingSummary {
  if (values.length === 0) throw new Error("Cannot summarize empty timings");
  const sorted = [...values].sort((a, b) => a - b);
  const warm = values.length > 1 ? [...values.slice(1)].sort((a, b) => a - b) : null;
  return {
    min: sorted[0], median: medianOf(sorted),
    p95: sorted.length >= 5 ? sorted[Math.ceil(0.95 * sorted.length) - 1] : null,
    max: sorted[sorted.length - 1], cold: values[0], warmMedian: warm ? medianOf(warm) : null,
  };
}
