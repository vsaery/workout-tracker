/**
 * Resolves with the promise's value, or with `fallback` once `ms` have passed.
 * Used where waiting forever is worse than going on (e.g. browser storage that stopped responding).
 */
export function withTimeout<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export const TIMED_OUT = Symbol('timed out');
