import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { Db } from 'mongodb';
import { createApp } from '../server/index.js';
import { recordAuditEvent } from '../server/services/auditLedger.js';
import { SwarmStore } from '../server/services/swarmCoordinator.js';
import {
  buildReliefSwarmMongoClientOptions,
  DEFAULT_THEATER_ID,
  SwarmMongoRepository,
} from '../server/storage/mongoStore.js';

interface InMemoryMongoStore {
  collections: Map<string, Map<string, Record<string, unknown>>>;
  createdValidators: string[];
  createdIndexes: Record<string, string[]>;
  failWrites: boolean;
}

function createInMemoryMongoDb(backing?: InMemoryMongoStore) {
  const state: InMemoryMongoStore = backing ?? {
    collections: new Map(),
    createdValidators: [],
    createdIndexes: {},
    failWrites: false,
  };

  const ensureCol = (name: string) => {
    if (!state.collections.has(name)) {
      state.collections.set(name, new Map());
    }
    return state.collections.get(name)!;
  };

  const db = {
    command: async () => ({ ok: 1 }),
    listCollections: () => ({
      toArray: async () =>
        Array.from(state.collections.keys()).map((name) => ({ name })),
    }),
    createCollection: async (name: string) => {
      ensureCol(name);
      state.createdValidators.push(name);
    },
    collection: (name: string) => {
      const col = ensureCol(name);
      return {
        createIndexes: async (specs: Array<{ name?: string }>) => {
          state.createdIndexes[name] = specs.map((s) => s.name ?? 'unnamed');
          return state.createdIndexes[name];
        },
        findOne: async (filter: Record<string, unknown>) => {
          return col.get(String(filter._id)) ?? null;
        },
        find: (filter: Record<string, unknown>) => {
          let rows = Array.from(col.values()).filter((doc) =>
            Object.entries(filter).every(([k, v]) => doc[k] === v)
          );
          return {
            sort: (sortSpec: Record<string, 1 | -1>) => {
              const [[field, dir]] = Object.entries(sortSpec);
              rows = [...rows].sort((a, b) =>
                String(a[field]) < String(b[field]) ? -dir : String(a[field]) > String(b[field]) ? dir : 0
              );
              return {
                limit: (n: number) => ({
                  toArray: async () => rows.slice(0, n),
                }),
              };
            },
          };
        },
        replaceOne: async (filter: Record<string, unknown>, doc: Record<string, unknown>) => {
          if (state.failWrites) throw new Error('MongoNetworkError: connection dropped');
          col.set(String(filter._id), structuredClone(doc));
        },
        bulkWrite: async (
          ops: Array<{
            updateOne: {
              filter: Record<string, unknown>;
              update: { $set?: Record<string, unknown>; $setOnInsert?: Record<string, unknown> };
            };
          }>
        ) => {
          if (state.failWrites) throw new Error('MongoNetworkError: write timeout');
          for (const op of ops) {
            const key = JSON.stringify(op.updateOne.filter);
            const existing = col.get(key) ?? {};
            const next = {
              ...existing,
              ...(op.updateOne.update.$setOnInsert ?? {}),
              ...(op.updateOne.update.$set ?? {}),
            };
            col.set(key, structuredClone(next));
          }
        },
        deleteMany: async (filter: Record<string, unknown>) => {
          for (const [k, doc] of col.entries()) {
            if (Object.entries(filter).every(([fk, fv]) => doc[fk] === fv)) {
              col.delete(k);
            }
          }
        },
      };
    },
  };

  return { db: db as unknown as Db, backing: state };
}

describe('MongoDB Atlas Schema, Connection Pool & Hybrid Failover Persistence', () => {
  it('configures M0-safe connection pool sizing and fast-failover blackout timeouts', () => {
    const opts = buildReliefSwarmMongoClientOptions();
    expect(opts.maxPoolSize).toBe(15);
    expect(opts.minPoolSize).toBe(2);
    expect(opts.serverSelectionTimeoutMS).toBe(5_000);
    expect(opts.socketTimeoutMS).toBe(15_000);
    expect(opts.retryWrites).toBe(true);
    expect(opts.w).toBe('majority');
  });

  it('creates schema collections, query indexes, bounded docs, and reloads state across restarts', async () => {
    const { db, backing } = createInMemoryMongoDb();
    const repo1 = new SwarmMongoRepository(db, 'reliefswarm');
    await repo1.connect();

    expect(backing.createdValidators).toEqual([
      'swarm_theaters',
      'audit_events',
      'quarantine_events',
      'dispatch_ledger',
    ]);
    expect(backing.createdIndexes.audit_events).toContain('ix_audit_theater_time');
    expect(backing.createdIndexes.dispatch_ledger).toContain('ux_dispatch_theater_decision');

    const store1 = new SwarmStore(':memory:', repo1);
    store1.state.appliedOutboxIds = Array.from({ length: 240 }, (_, i) => `op-${i}`);
    const targetId = store1.state.decisions[0].id;
    store1.applyDecisionAction(targetId, 'approve');
    recordAuditEvent(store1.state, {
      actor: 'Mongo Test Lead',
      role: 'commander',
      mode: 'live',
      standardTag: 'EDXL-RM',
      summary: `Dispatched ${targetId} via MongoDB`,
    });
    store1.persist();
    await store1.flushMongoSync();

    const theaterDoc = backing.collections.get('swarm_theaters')?.get(DEFAULT_THEATER_ID) as {
      appliedOutboxIds?: string[];
      schemaVersion?: number;
    };
    expect(theaterDoc?.schemaVersion).toBe(1);
    expect(theaterDoc?.appliedOutboxIds?.length).toBe(200);
    expect(backing.collections.get('dispatch_ledger')?.size).toBeGreaterThan(0);

    // Simulate clean restart loading strictly from MongoDB into a fresh store
    const { db: db2 } = createInMemoryMongoDb(backing);
    const repo2 = new SwarmMongoRepository(db2, 'reliefswarm');
    const store2 = new SwarmStore(':memory:', repo2);
    const status = await store2.initMongo();

    expect(status.primary).toBe('mongodb_atlas');
    expect(status.status).toBe('connected');
    expect(store2.state.decisions.find((d) => d.id === targetId)?.status).toBe('approved');
    expect(store2.state.auditLog.some((a) => a.summary.includes(`Dispatched ${targetId} via MongoDB`))).toBe(true);
  });

  it('survives MongoDB network drops seamlessly on SQLite WAL and recovers cleanly when back online', async () => {
    const { db, backing } = createInMemoryMongoDb();
    const repo = new SwarmMongoRepository(db, 'reliefswarm');
    const store = new SwarmStore(':memory:', repo);
    await store.initMongo();

    // Simulate WAN drop mid-disaster
    backing.failWrites = true;
    const decId = store.state.decisions[0].id;
    store.applyDecisionAction(decId, 'approve');
    await store.flushMongoSync();

    const degraded = store.getDatabaseStatus();
    expect(degraded.status).toBe('degraded_offline');
    expect(degraded.pendingSync).toBe(true);
    expect(store.state.decisions.find((d) => d.id === decId)?.status).toBe('approved');

    // Restore network & flush pending sync
    backing.failWrites = false;
    const recovered = await store.flushMongoSync();
    expect(recovered.status).toBe('connected');
    expect(recovered.pendingSync).toBe(false);
  });

  it('reports database telemetry cleanly on /api/health and /api/swarm/db-sync without leaking secrets', async () => {
    const { db } = createInMemoryMongoDb();
    const repo = new SwarmMongoRepository(db, 'reliefswarm_test');
    const { app, store } = createApp(':memory:', repo);
    await store.initMongo();

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.database.primary).toBe('mongodb_atlas');
    expect(health.body.database.dbName).toBe('reliefswarm_test');
    expect(JSON.stringify(health.body)).not.toContain('mongodb+srv://');

    const login = await request(app).post('/api/auth/login').send({
      role: 'auditor',
      agency: 'EOC Audit',
      mode: 'live',
    });
    const token = login.body.token as string;

    const syncRes = await request(app)
      .post('/api/swarm/db-sync')
      .set('Authorization', `Bearer ${token}`);
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.databaseStatus.status).toBe('connected');
  });
});
