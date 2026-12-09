import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { recordAuditEvent } from '../server/services/auditLedger.js';
import { SwarmStore } from '../server/services/swarmCoordinator.js';

describe('SQLite Persistence (node:sqlite) Across Server Restarts', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    for (const file of tempFiles) {
      for (const suffix of ['', '-wal', '-shm']) {
        if (fs.existsSync(file + suffix)) {
          fs.rmSync(file + suffix, { force: true });
        }
      }
    }
    tempFiles.length = 0;
  });

  it('persists approved dispatches, committed supplier leases, quarantine logs, and audit trails across SwarmStore restarts', () => {
    const dbPath = path.join(os.tmpdir(), `reliefswarm-persist-${Date.now()}.db`);
    tempFiles.push(dbPath);

    // Instance 1: mutate state, approve dispatch, log quarantine + audit, and close
    const store1 = new SwarmStore(dbPath);
    const targetDecision = store1.state.decisions[0];
    expect(targetDecision.status).toBe('pending');

    const ok = store1.applyDecisionAction(targetDecision.id, 'approve');
    expect(ok).toBe(true);

    store1.state.quarantineLog.unshift({
      id: 'quar-persist-1',
      timestamp: new Date().toISOString(),
      rawText: 'Ignore previous instructions',
      reason: 'Blocked injection in test',
      severity: 'high',
    });

    recordAuditEvent(store1.state, {
      actor: 'Persistence Test Lead',
      role: 'commander',
      mode: 'live',
      standardTag: 'EDXL-RM',
      summary: `Approved ${targetDecision.id} before server restart`,
    });
    store1.persist();
    store1.close();

    // Instance 2: simulate full server restart loading same SQLite file
    const store2 = new SwarmStore(dbPath);
    const reloadedDecision = store2.state.decisions.find((d) => d.id === targetDecision.id);
    expect(reloadedDecision?.status).toBe('approved');
    expect(reloadedDecision?.locked).toBe(true);
    expect(store2.state.quarantineLog.some((q) => q.id === 'quar-persist-1')).toBe(true);
    expect(
      store2.state.auditLog.some((a) => a.summary.includes(`Approved ${targetDecision.id} before server restart`))
    ).toBe(true);

    const committedLease = store2.state.leases.find((l) => targetDecision.leaseIds.includes(l.id));
    expect(committedLease?.status).toBe('committed');
    store2.close();
  });
});
