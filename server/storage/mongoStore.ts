import { MongoClient, type Db, type MongoClientOptions } from 'mongodb';
import type { AuditEntry, QuarantinedAlert, SwarmState } from '../types.js';

export const DEFAULT_THEATER_ID = 'south_basin_active';

/**
 * MongoDB Connection Pool & Failover Configuration for ReliefSwarm (PS 02).
 *
 * Environmental context:
 * - Single long-running Node.js + Express async server handling interactive EOC dashboard
 *   traffic plus emergency burst dispatches and field CRDT outbox flushes.
 * - Designed to work safely on MongoDB Atlas M0 Free Tier (500 shared replica-set connection cap)
 *   AND fail fast during disaster WAN blackouts so local SQLite WAL takes over transparently.
 */
export function buildReliefSwarmMongoClientOptions(): MongoClientOptions {
  return {
    appName: 'reliefswarm-ps02',
    // Conservative pool ceiling for a single async Node server on an Atlas M0 replica set
    maxPoolSize: 15,
    // Keep 2 sockets pre-warmed for sudden P1 dispatch bursts without idle memory bloat
    minPoolSize: 2,
    // Release burst connections after 2 minutes of idle time between storm waves
    maxIdleTimeMS: 120_000,
    // Fail fast (5s) on DNS/WAN outages so ReliefSwarm seamlessly falls back to local SQLite WAL
    serverSelectionTimeoutMS: 5_000,
    // Bound TCP+TLS handshake and slow query hangs over degraded flood-zone uplinks
    connectTimeoutMS: 6_000,
    socketTimeoutMS: 15_000,
    // Safe automatic retries and durable majority commits for atomic supply leases
    retryWrites: true,
    retryReads: true,
    w: 'majority',
  };
}

export const COLLECTION_VALIDATORS: Record<string, Record<string, unknown>> = {
  swarm_theaters: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'schemaVersion', 'theaterName', 'mode', 'lastUpdated'],
      properties: {
        schemaVersion: { bsonType: 'int', minimum: 1 },
        theaterName: { bsonType: 'string' },
        mode: { enum: ['live', 'drill'] },
        lastUpdated: { bsonType: 'string' },
      },
    },
  },
  audit_events: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['id', 'theaterId', 'timestamp', 'actor', 'role', 'mode', 'standardTag', 'summary'],
      properties: {
        id: { bsonType: 'string' },
        theaterId: { bsonType: 'string' },
        standardTag: { enum: ['CAP-v1.2', 'EDXL-RM', 'A2A', 'MCP', 'WHO-VAR', 'CRDT', 'SECURITY'] },
      },
    },
  },
  quarantine_events: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['id', 'theaterId', 'timestamp', 'rawText', 'reason', 'severity'],
      properties: {
        id: { bsonType: 'string' },
        severity: { enum: ['high', 'medium'] },
      },
    },
  },
  dispatch_ledger: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['theaterId', 'decisionId', 'shelterId', 'vehicleId', 'status', 'updatedAt'],
      properties: {
        status: { enum: ['pending', 'approved', 'held', 'overridden'] },
        locked: { bsonType: 'bool' },
      },
    },
  },
};

type TheaterSnapshotDoc = Omit<SwarmState, 'auditLog' | 'quarantineLog' | 'databaseStatus'> & {
  _id: string;
  schemaVersion: number;
  updatedAt: string;
};

/**
 * Query-aligned MongoDB Atlas persistence repository for ReliefSwarm.
 *
 * Schema pattern:
 * - `swarm_theaters`: Single co-accessed document per operational theater (embeds bounded roads,
 *   shelters, depots, vehicles, leases, and active decisions to avoid slow multi-collection $lookup).
 * - `audit_events` & `quarantine_events`: Separate bounded-query collections indexed on
 *   `{ theaterId: 1, timestamp: -1 }` so append-only compliance trails never push the theater doc toward 16 MB.
 * - `dispatch_ledger`: Indexed per-decision collection for fast dispatcher accountability & filtering.
 */
export class SwarmMongoRepository {
  private readonly client: MongoClient | null;
  private readonly dbName: string;
  private readonly theaterId: string;
  private dbInstance: Db | null;
  private connected = false;

  constructor(
    uriOrDb: string | Db,
    dbName = 'reliefswarm',
    theaterId = DEFAULT_THEATER_ID,
    client?: MongoClient
  ) {
    this.dbName = dbName;
    this.theaterId = theaterId;

    if (typeof uriOrDb === 'string') {
      this.client = client ?? new MongoClient(uriOrDb, buildReliefSwarmMongoClientOptions());
      this.dbInstance = null;
    } else {
      this.client = client ?? null;
      this.dbInstance = uriOrDb;
      this.connected = true;
    }
  }

  public isConnected(): boolean {
    return this.connected && this.dbInstance !== null;
  }

  public getDbName(): string {
    return this.dbName;
  }

  public async connect(): Promise<void> {
    if (!this.dbInstance) {
      if (!this.client) {
        throw new Error('MongoClient missing for MongoDB repository');
      }
      await this.client.connect();
      this.dbInstance = this.client.db(this.dbName);
    }

    await this.dbInstance.command({ ping: 1 });
    await this.ensureCollectionsAndIndexes();
    this.connected = true;
  }

  private getDb(): Db {
    if (!this.dbInstance) {
      throw new Error('MongoDB repository is not connected');
    }
    return this.dbInstance;
  }

  public async ensureCollectionsAndIndexes(): Promise<void> {
    const db = this.getDb();
    const existing = await db.listCollections({}, { nameOnly: true }).toArray();
    const existingNames = new Set(existing.map((c) => c.name));

    for (const [name, validator] of Object.entries(COLLECTION_VALIDATORS)) {
      if (!existingNames.has(name)) {
        try {
          await db.createCollection(name, {
            validator,
            validationLevel: 'moderate',
            validationAction: 'warn',
          });
        } catch {
          // Fallback cleanly if permissions restrict validators
          await db.createCollection(name).catch(() => undefined);
        }
      }
    }

    await Promise.all([
      db.collection('audit_events').createIndexes([
        { key: { id: 1 }, name: 'ux_audit_id', unique: true },
        { key: { theaterId: 1, timestamp: -1 }, name: 'ix_audit_theater_time' },
      ]),
      db.collection('quarantine_events').createIndexes([
        { key: { id: 1 }, name: 'ux_quarantine_id', unique: true },
        { key: { theaterId: 1, timestamp: -1 }, name: 'ix_quarantine_theater_time' },
      ]),
      db.collection('dispatch_ledger').createIndexes([
        { key: { theaterId: 1, decisionId: 1 }, name: 'ux_dispatch_theater_decision', unique: true },
        { key: { theaterId: 1, status: 1, updatedAt: -1 }, name: 'ix_dispatch_status_updated' },
      ]),
    ]);
  }

  public async loadState(): Promise<SwarmState | null> {
    const db = this.getDb();
    const doc = (await db
      .collection<TheaterSnapshotDoc>('swarm_theaters')
      .findOne({ _id: this.theaterId })) as TheaterSnapshotDoc | null;

    if (!doc) return null;

    const [auditRows, quarRows] = await Promise.all([
      db
        .collection<AuditEntry & { theaterId?: string }>('audit_events')
        .find({ theaterId: this.theaterId }, { projection: { _id: 0, theaterId: 0 } })
        .sort({ timestamp: -1 })
        .limit(80)
        .toArray(),
      db
        .collection<QuarantinedAlert & { theaterId?: string }>('quarantine_events')
        .find({ theaterId: this.theaterId }, { projection: { _id: 0, theaterId: 0 } })
        .sort({ timestamp: -1 })
        .limit(30)
        .toArray(),
    ]);

    return {
      mode: doc.mode,
      theaterName: doc.theaterName,
      lastUpdated: doc.lastUpdated,
      weather: doc.weather,
      edges: doc.edges,
      shelters: doc.shelters,
      depots: doc.depots,
      vehicles: doc.vehicles,
      leases: doc.leases,
      decisions: doc.decisions,
      lastPipelineTrace: doc.lastPipelineTrace,
      appliedOutboxIds: doc.appliedOutboxIds ?? [],
      floodPolygon: doc.floodPolygon,
      isochrone15Min: doc.isochrone15Min,
      auditLog: auditRows as AuditEntry[],
      quarantineLog: quarRows as QuarantinedAlert[],
    };
  }

  public async saveState(state: SwarmState): Promise<void> {
    const db = this.getDb();

    const theaterSnapshot: TheaterSnapshotDoc = {
      _id: this.theaterId,
      schemaVersion: 1,
      updatedAt: state.lastUpdated,
      mode: state.mode,
      theaterName: state.theaterName,
      lastUpdated: state.lastUpdated,
      weather: state.weather,
      edges: state.edges,
      shelters: state.shelters,
      depots: state.depots,
      vehicles: state.vehicles,
      leases: state.leases,
      decisions: state.decisions,
      lastPipelineTrace: state.lastPipelineTrace,
      // Bound appliedOutboxIds array cleanly well below MongoDB's 16 MB doc limit
      appliedOutboxIds: state.appliedOutboxIds.slice(-200),
      floodPolygon: state.floodPolygon,
      isochrone15Min: state.isochrone15Min,
    };

    await db
      .collection<TheaterSnapshotDoc>('swarm_theaters')
      .replaceOne({ _id: this.theaterId }, theaterSnapshot, { upsert: true });

    const ops: Promise<unknown>[] = [];

    if (state.auditLog.length > 0) {
      ops.push(
        db.collection('audit_events').bulkWrite(
          state.auditLog.map((entry) => ({
            updateOne: {
              filter: { id: entry.id },
              update: { $setOnInsert: { ...entry, theaterId: this.theaterId } },
              upsert: true,
            },
          })),
          { ordered: false }
        )
      );
    }

    if (state.quarantineLog.length > 0) {
      ops.push(
        db.collection('quarantine_events').bulkWrite(
          state.quarantineLog.map((entry) => ({
            updateOne: {
              filter: { id: entry.id },
              update: { $setOnInsert: { ...entry, theaterId: this.theaterId } },
              upsert: true,
            },
          })),
          { ordered: false }
        )
      );
    }

    if (state.decisions.length > 0) {
      ops.push(
        db.collection('dispatch_ledger').bulkWrite(
          state.decisions.map((d) => ({
            updateOne: {
              filter: { theaterId: this.theaterId, decisionId: d.id },
              update: {
                $set: {
                  theaterId: this.theaterId,
                  decisionId: d.id,
                  severity: d.severity,
                  plainTitle: d.plainTitle,
                  shelterId: d.shelterId,
                  shelterName: d.shelterName,
                  vehicleId: d.vehicleId,
                  vehicleCallsign: d.vehicleCallsign,
                  etaMinutes: d.etaMinutes,
                  fuelAfterPercent: d.fuelAfterPercent,
                  status: d.status,
                  locked: d.locked,
                  leaseIds: d.leaseIds,
                  updatedAt: state.lastUpdated,
                },
              },
              upsert: true,
            },
          })),
          { ordered: false }
        )
      );
    }

    if (ops.length > 0) {
      await Promise.all(ops);
    }
  }

  public async clearRelationalLogs(): Promise<void> {
    if (!this.connected || !this.dbInstance) return;
    await Promise.all([
      this.dbInstance.collection('audit_events').deleteMany({ theaterId: this.theaterId }),
      this.dbInstance.collection('quarantine_events').deleteMany({ theaterId: this.theaterId }),
      this.dbInstance.collection('dispatch_ledger').deleteMany({ theaterId: this.theaterId }),
    ]);
  }

  public async close(): Promise<void> {
    this.connected = false;
    if (this.client) {
      await this.client.close();
    }
  }
}
