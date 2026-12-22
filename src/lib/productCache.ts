type CacheEntry<T> = {
  promise: Promise<T>
  expiresAt: number
}

const cache = new Map<string, CacheEntry<unknown>>()

/**
 * Cache ringan di memori (per tab) untuk request katalog yang sama.
 * TTL default 60 detik; promise dedupe request yang berjalan bersamaan.
 * Cache hilang saat halaman di-refresh (bukan localStorage).
 */
export function cachedRequest<T>(key: string, loader: () => Promise<T>, ttlMs = 60_000): Promise<T> {
  const now = Date.now()
  const hit = cache.get(key) as CacheEntry<T> | undefined
  if (hit && hit.expiresAt > now) return hit.promise

  const promise = loader()
  cache.set(key, { promise, expiresAt: now + ttlMs })
  promise.catch(() => {
    const current = cache.get(key) as CacheEntry<T> | undefined
    if (current && current.promise === promise) cache.delete(key)
  })
  return promise
}

export function clearRequestCache(keyPrefix: string) {
  for (const key of Array.from(cache.keys())) {
    if (key.startsWith(keyPrefix)) cache.delete(key)
  }
}
