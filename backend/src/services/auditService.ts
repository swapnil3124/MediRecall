import { AuditLog } from '../models/AuditLog';

export async function recordAuditLog(params: {
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  await AuditLog.create({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    details: params.details || {},
    ipAddress: params.ipAddress || null,
  });
}
