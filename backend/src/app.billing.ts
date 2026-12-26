import type { PrismaService } from './platform/prisma.service';
/** What the clinic pays for. The price per veterinarian is PLAN_CENTS. */
export const PLAN = {
  name: 'Cattle tag records, per veterinarian', unit: 'veterinarian',
  /** A clinic of one admin still pays for one. */
  count: async (db: PrismaService, orgId: string) => Math.max(1, await db.user.count({ where: { orgId, role: 'VET', disabledAt: null } })),
  /** Tagging, sync, exports and answers to officials are never stopped: the law asks for them. */
  limited: ['POST /v1/team', 'POST /v1/tags/import'],
  limits: 'You can still tag, sync, export and answer requests, but not add people or import lists.',
};
