import { Router } from 'express';
import type { Prisma, SuccessionPlan as SuccessionPlanRow } from '@prisma/client';
import {
  successionPlanCreateSchema,
  successionPlanQuerySchema,
  successionPlanUpdateSchema,
  type SuccessionPlanDto,
} from '@umu-hr/shared';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { prisma } from '../db.js';
import { asyncRoute, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { metadata } from '../phase6/service.js';

const router = Router();

function toDto(row: SuccessionPlanRow): SuccessionPlanDto {
  return {
    id: row.id,
    positionId: row.positionId,
    employeeId: row.employeeId,
    readiness: row.readiness,
    risk: row.risk,
    note: row.note,
    status: row.status,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

router.get(
  '/',
  requireAuth,
  requirePermission('succession.view'),
  asyncRoute(async (req, res) => {
    const query = successionPlanQuerySchema.parse(req.query);
    const where: Prisma.SuccessionPlanWhereInput = {};
    if (query.positionId) where.positionId = query.positionId;
    if (query.employeeId) where.employeeId = query.employeeId;
    if (query.readiness) where.readiness = query.readiness;
    if (query.status) where.status = query.status;

    const [rows, total] = await Promise.all([
      prisma.successionPlan.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.successionPlan.count({ where }),
    ]);

    sendPaginated(res, rows.map(toDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/',
  requireAuth,
  requirePermission('succession.manage'),
  asyncRoute(async (req, res) => {
    const input = successionPlanCreateSchema.parse(req.body);
    const plan = await prisma.$transaction(async (tx) => {
      const created = await tx.successionPlan.create({
        data: {
          positionId: input.positionId,
          employeeId: input.employeeId,
          readiness: input.readiness,
          risk: input.risk,
          note: input.note ?? null,
          status: 'ACTIVE',
          createdByUserId: req.auth!.userId,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'succession.plan.created',
          entityType: 'SuccessionPlan',
          entityId: created.id,
          after: {
            positionId: created.positionId,
            employeeId: created.employeeId,
            readiness: created.readiness,
            risk: created.risk,
            status: created.status,
          },
        },
        tx,
      );
      return created;
    });
    res.status(201).json(toDto(plan));
  }),
);

router.patch(
  '/:id',
  requireAuth,
  requirePermission('succession.manage'),
  asyncRoute(async (req, res) => {
    const input = successionPlanUpdateSchema.parse(req.body);
    const existing = await prisma.successionPlan.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Succession plan not found');

    const plan = await prisma.$transaction(async (tx) => {
      const updated = await tx.successionPlan.update({
        where: { id: existing.id },
        data: {
          readiness: input.readiness,
          risk: input.risk,
          note: input.note,
          status: input.status,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'succession.plan.updated',
          entityType: 'SuccessionPlan',
          entityId: updated.id,
          before: {
            readiness: existing.readiness,
            risk: existing.risk,
            status: existing.status,
          },
          after: {
            readiness: updated.readiness,
            risk: updated.risk,
            status: updated.status,
          },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(plan));
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requirePermission('succession.manage'),
  asyncRoute(async (req, res) => {
    const existing = await prisma.successionPlan.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Succession plan not found');

    const plan = await prisma.$transaction(async (tx) => {
      const updated = await tx.successionPlan.update({
        where: { id: existing.id },
        data: { status: 'ARCHIVED' },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'succession.plan.archived',
          entityType: 'SuccessionPlan',
          entityId: updated.id,
          before: { status: existing.status },
          after: { status: updated.status },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(plan));
  }),
);

export default router;
