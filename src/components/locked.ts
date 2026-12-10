/**
 * Runs `write` under the browser's lock named `key`, so two tabs saving at once don't overwrite
 * each other. Without locks, or when they are denied, it runs unlocked: progress still counts.
 */
export async function lockedWrite<T>(key: string, write: () => T): Promise<T> {
  try {
    if (globalThis.navigator?.locks) return await navigator.locks.request(key, write);
  } catch {
    // Denied locks still allow progress for this visit.
  }
  return write();
}
