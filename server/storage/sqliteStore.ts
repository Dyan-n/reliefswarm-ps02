import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AuditEntry, QuarantinedAlert, SwarmState } from '../types.js';

/**
 * Built-in Node 24 SQLite persistence repository for SwarmState snapshots,
 * immutable audit trails, and security quarantine logs using parameterized statements.
 */
export class SwarmSqliteRepository {
  private readonly db: DatabaseSync;

  constructor(dbPath = ':memory:') {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS swarm_snapshots (
        id TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        actor TEXT NOT NULL,
        role TEXT NOT NULL,
        mode TEXT NOT NULL,
        standard_tag TEXT NOT NULL,
        summary TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS quarantine_events (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        reason TEXT NOT NULL,
        severity TEXT NOT NULL
      );
    `);
  }

  public loadState(): SwarmState | null {
    const row = this.db
      .prepare('SELECT state_json FROM swarm_snapshots WHERE id = ?')
      .get('active') as { state_json?: string } | undefined;
    if (!row?.state_json) return null;

    const state = JSON.parse(row.state_json) as SwarmState;

    const auditRows = this.db
      .prepare(
        'SELECT id, timestamp, actor, role, mode, standard_tag AS standardTag, summary FROM audit_events ORDER BY timestamp DESC LIMIT 80'
      )
      .all() as unknown as AuditEntry[];

    const quarRows = this.db
      .prepare(
        'SELECT id, timestamp, raw_text AS rawText, reason, severity FROM quarantine_events ORDER BY timestamp DESC LIMIT 30'
      )
      .all() as unknown as QuarantinedAlert[];

    if (auditRows.length > 0) state.auditLog = auditRows;
    if (quarRows.length > 0) state.quarantineLog = quarRows;
    return state;
  }

  public saveState(state: SwarmState): void {
    const insertSnap = this.db.prepare(`
      INSERT INTO swarm_snapshots (id, state_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at
    `);
    const insertAudit = this.db.prepare(`
      INSERT OR IGNORE INTO audit_events (id, timestamp, actor, role, mode, standard_tag, summary)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insertQuarantine = this.db.prepare(`
      INSERT OR IGNORE INTO quarantine_events (id, timestamp, raw_text, reason, severity)
      VALUES (?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      insertSnap.run('active', JSON.stringify(state), state.lastUpdated);
      for (const a of state.auditLog) {
        insertAudit.run(a.id, a.timestamp, a.actor, a.role, a.mode, a.standardTag, a.summary);
      }
      for (const q of state.quarantineLog) {
        insertQuarantine.run(q.id, q.timestamp, q.rawText, q.reason, q.severity);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public clearRelationalLogs(): void {
    this.db.exec('DELETE FROM audit_events; DELETE FROM quarantine_events;');
  }

  public close(): void {
    this.db.close();
  }
}
