import crypto from 'node:crypto';
import type { AuditEntry, OperationalMode, Role, SwarmState } from '../types.js';

/**
 * Appends an immutable, timestamped audit record using standard emergency tags
 * (CAP-v1.2, EDXL-RM, A2A, MCP, WHO-VAR, CRDT, SECURITY).
 */
export function recordAuditEvent(
  state: SwarmState,
  params: {
    actor: string;
    role: Role;
    mode: OperationalMode;
    standardTag: AuditEntry['standardTag'];
    summary: string;
  }
): AuditEntry {
  const entry: AuditEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...params,
  };
  state.auditLog = [entry, ...state.auditLog].slice(0, 80);
  return entry;
}
