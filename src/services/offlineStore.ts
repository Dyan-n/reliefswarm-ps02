import type { OfflineLeaseRecord, OutboxOperation, SwarmState } from '../types/domain';

const KEYS = {
  lease: 'ps02_offline_lease',
  state: 'ps02_cached_swarm_state',
  outbox: 'ps02_crdt_outbox',
  mapVerified: 'ps02_map_tiles_verified',
} as const;

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Graceful noop if storage quota is restricted
  }
}

/**
 * Local-first edge persistence store caching time-bounded shift auth leases,
 * regional map status, last verified swarm snapshot, and CRDT offline outbox bundles.
 */
export const offlineStore = {
  saveLease(lease: OfflineLeaseRecord): void {
    safeWriteJson(KEYS.lease, lease);
  },

  getValidLease(): OfflineLeaseRecord | null {
    const lease = safeReadJson<OfflineLeaseRecord>(KEYS.lease);
    if (!lease) return null;
    if (new Date(lease.expiresAt).getTime() <= Date.now()) return null;
    return lease;
  },

  saveSwarmState(state: SwarmState): void {
    safeWriteJson(KEYS.state, state);
  },

  getCachedSwarmState(): SwarmState | null {
    return safeReadJson<SwarmState>(KEYS.state);
  },

  getOutbox(): OutboxOperation[] {
    return safeReadJson<OutboxOperation[]>(KEYS.outbox) ?? [];
  },

  enqueueOutbox(op: OutboxOperation): OutboxOperation[] {
    const list = offlineStore.getOutbox();
    const next = [...list, op];
    safeWriteJson(KEYS.outbox, next);
    return next;
  },

  clearOutbox(): void {
    safeWriteJson(KEYS.outbox, []);
  },

  setMapCacheVerified(ready: boolean): void {
    safeWriteJson(KEYS.mapVerified, { ready, verifiedAt: new Date().toISOString() });
  },

  isMapCacheVerified(): boolean {
    const rec = safeReadJson<{ ready?: boolean }>(KEYS.mapVerified);
    return Boolean(rec?.ready);
  },

  async verifyCachedPin(pin: string): Promise<boolean> {
    const lease = offlineStore.getValidLease();
    if (!lease?.clientSalt || !lease?.pinDigest || typeof crypto === 'undefined' || !crypto.subtle) {
      return false;
    }
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(pin),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(lease.clientSalt),
        iterations: 100_000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const hex = Array.from(new Uint8Array(derivedBits))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex === lease.pinDigest;
  },
};
