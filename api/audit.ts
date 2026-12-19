import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";

export type AuditEntry = {
  actorId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  /** Small, non-sensitive context only: never addresses, phones, emails, or secrets. */
  metadata?: Record<string, string | number | boolean | null>;
};

/**
 * Append one audit_log row inside the caller's transaction so the audit trail
 * commits or rolls back together with the action it records.
 */
export async function writeAuditLog(client: PoolClient, entry: AuditEntry): Promise<void> {
  await client.query(
    `INSERT INTO audit_log (id, actor_id, actor_role, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      randomUUID(),
      entry.actorId,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId,
      JSON.stringify(entry.metadata ?? {}),
    ],
  );
}
