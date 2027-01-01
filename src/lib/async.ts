/**
 * Small async helpers for the live (render-time) data sources.
 */

/**
 * Resolve with `promise`, or with `fallback` once `ms` have passed or when
 * `promise` rejects. The slow call keeps running in the background; its result
 * is dropped. Lets one slow upstream give up its own slot on a page instead of
 * holding back everything rendered next to it.
 */
export function withDeadline<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise.catch(() => fallback), deadline]).finally(() =>
    clearTimeout(timer),
  );
}

/**
 * A concurrency limiter: `limit(fn)` runs `fn` once fewer than `max` calls
 * started through the same limiter are still running.
 */
export function createLimiter(
  max: number,
): <T>(fn: () => Promise<T>) => Promise<T> {
  let running = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    running--;
    queue.shift()?.();
  };
  return <T>(fn: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      const start = () => {
        running++;
        fn().then(resolve, reject).finally(next);
      };
      if (running < max) start();
      else queue.push(start);
    });
}
