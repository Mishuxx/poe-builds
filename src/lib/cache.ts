// Simple in-memory TTL cache with in-flight request de-duplication.
// Keeps us polite with upstream APIs (poe.ninja, poe.watch, GGG) by never
// hitting them more than once per TTL window per key.

type Entry<T> = { value: T; expires: number; fetchedAt: number };

const store = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<{ value: T; fetchedAt: number }> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > now) return { value: hit.value, fetchedAt: hit.fetchedAt };

  let p = inflight.get(key) as Promise<T> | undefined;
  if (!p) {
    p = loader()
      .then((value) => {
        store.set(key, { value, expires: Date.now() + ttlMs, fetchedAt: Date.now() });
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  try {
    const value = await p;
    return { value, fetchedAt: (store.get(key) as Entry<T>)?.fetchedAt ?? Date.now() };
  } catch (err) {
    // Serve stale data if we have it rather than failing hard.
    if (hit) return { value: hit.value, fetchedAt: hit.fetchedAt };
    throw err;
  }
}
