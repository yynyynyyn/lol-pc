import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const CACHE_DIR = new URL('./.cache/matches/', import.meta.url);

export class MemoryTtlCache {
  constructor({ ttlMs = 180_000, maxEntries = 500 } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses++;
      return null;
    }
    // Refresh recency
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    if (this.store.has(key)) this.store.delete(key);
    else if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  delete(key) {
    this.store.delete(key);
  }

  stats() {
    return { size: this.store.size, maxEntries: this.maxEntries, hits: this.hits, misses: this.misses };
  }
}

export class PersistentMatchCache {
  constructor(dirUrl = CACHE_DIR) {
    this.dirUrl = dirUrl;
    this.mem = new MemoryTtlCache({ ttlMs: 3_600_000, maxEntries: 1000 });
    this.diskHits = 0;
    this.diskWrites = 0;
  }

  #fileFor(key) {
    const hash = createHash('sha256').update(key).digest('hex').slice(0, 32);
    return new URL(`${hash}.json`, this.dirUrl);
  }

  async get(key) {
    const memHit = this.mem.get(key);
    if (memHit) return { value: memHit, layer: 'memory' };
    try {
      const raw = await readFile(this.#fileFor(key), 'utf8');
      const parsed = JSON.parse(raw);
      this.mem.set(key, parsed);
      this.diskHits++;
      return { value: parsed, layer: 'disk' };
    } catch {
      return null;
    }
  }

  async set(key, value) {
    this.mem.set(key, value);
    try {
      await mkdir(this.dirUrl, { recursive: true });
      await writeFile(this.#fileFor(key), JSON.stringify(value) + '\n', 'utf8');
      this.diskWrites++;
    } catch {
      // Disk cache failure should never break live responses
    }
  }

  stats() {
    return { memory: this.mem.stats(), diskHits: this.diskHits, diskWrites: this.diskWrites };
  }
}

const inflight = new Map();

/**
 * Coalesces concurrent requests with the same key into a single upstream call.
 */
export function singleFlight(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}
