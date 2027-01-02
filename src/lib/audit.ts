import { db } from '../db/index.ts';
import { staffAuditLogs } from '../db/schema.ts';
import type { StaffProfile } from '../middleware/auth.ts';
import type { AuditLogCategory } from '../types.ts';

export async function recordStaffAuditLog(params: {
  actor: Pick<StaffProfile, 'email' | 'displayName' | 'role'>;
  action: string;
  category: AuditLogCategory;
  targetType: 'booking' | 'review' | 'staff' | 'settings';
  targetId?: string | number | null;
  summary: string;
  details?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await db.insert(staffAuditLogs).values({
      actorEmail: params.actor.email,
      actorName: params.actor.displayName || params.actor.email,
      actorRole: params.actor.role,
      action: params.action,
      category: params.category,
      targetType: params.targetType,
      targetId:
        params.targetId === undefined || params.targetId === null
          ? null
          : String(params.targetId),
      summary: params.summary,
      details: params.details ?? null,
    });
  } catch (error) {
    console.error('Staff audit log insert failed:', error);
  }
}
