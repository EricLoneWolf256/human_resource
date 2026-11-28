import { Router, type Request } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  assetReturnCreateSchema,
  assetReturnUpdateSchema,
  exitClearanceCreateSchema,
  exitClearanceQuerySchema,
  exitTaskCreateSchema,
  exitTaskUpdateSchema,
  type AssetReturnDto,
  type ExitClearanceDto,
  type ExitTaskDto,
} from '@umu-hr/shared';
import { prisma } from '../db.js';
import { asyncRoute, forbidden, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { isoDate, isoDateOnly, metadata, scopedEmployeeIds } from '../phase6/service.js';

const router = Router();

type ExitClearanceRow = Prisma.ExitClearanceGetPayload<Record<string, never>> & {
  tasks: Prisma.ExitClearanceTaskGetPayload<Record<string, never>>[];
};

function toExitTaskDto(row: Prisma.ExitClearanceTaskGetPayload<Record<string, never>>): ExitTaskDto {
  return {
    id: row.id,
    clearanceId: row.clearanceId,
    taskType: row.taskType,
    status: row.status,
    ownerUserId: row.ownerUserId,
    note: row.note,
    completedAt: isoDate(row.completedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toExitClearanceDto(row: ExitClearanceRow): ExitClearanceDto {
  return {
    id: row.id,
    employeeId: row.employeeId,
    lastWorkingDay: isoDateOnly(row.lastWorkingDay)!,
    status: row.status,
    note: row.note,
    initiatedByUserId: row.initiatedByUserId,
    completedAt: isoDate(row.completedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    tasks: row.tasks.map(toExitTaskDto),
  };
}

function toAssetReturnDto(row: Prisma.AssetReturnGetPayload<Record<string, never>>): AssetReturnDto {
  return {
    id: row.id,
    employeeId: row.employeeId,
    assetTag: row.assetTag,
    assetName: row.assetName,
    status: row.status,
    note: row.note,
    returnedAt: isoDate(row.returnedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

router.get(
  '/clearances',
  requireAuth,
  requirePermission('exit.view'),
  asyncRoute(async (req: Request, res) => {
    const query = exitClearanceQuerySchema.parse(req.query);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (query.employeeId && !employeeIds.includes(query.employeeId)) {
      throw forbidden();
    }

    const where: Prisma.ExitClearanceWhereInput = {
      employeeId: query.employeeId ? query.employeeId : { in: employeeIds },
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.exitClearance.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.exitClearance.count({ where }),
    ]);
    const clearanceIds = rows.map((row) => row.id);
    const tasks = clearanceIds.length
      ? await prisma.exitClearanceTask.findMany({
          where: { clearanceId: { in: clearanceIds } },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const tasksByClearance = new Map<string, Prisma.ExitClearanceTaskGetPayload<Record<string, never>>[]>();
    for (const task of tasks) {
      const list = tasksByClearance.get(task.clearanceId) ?? [];
      list.push(task);
      tasksByClearance.set(task.clearanceId, list);
    }
    const items = rows.map((row) => toExitClearanceDto({ ...row, tasks: tasksByClearance.get(row.id) ?? [] }));

    sendPaginated(res, items, total, query.page, query.pageSize);
  }),
);

router.post(
  '/clearances',
  requireAuth,
  requirePermission('exit.manage'),
  asyncRoute(async (req: Request, res) => {
    const input = exitClearanceCreateSchema.parse(req.body);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (!employeeIds.includes(input.employeeId)) {
      throw forbidden();
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.exitClearance.create({
        data: {
          employeeId: input.employeeId,
          lastWorkingDay: new Date(`${input.lastWorkingDay}T00:00:00.000Z`),
          status: 'IN_PROGRESS',
          note: input.note ?? null,
          initiatedByUserId: req.auth!.userId,
        },
      });
      const taskTypes = ['ASSET_RETURN', 'ACCESS_REVOKE', 'FINAL_PAY', 'RECORDS_HANDOVER', 'EXIT_INTERVIEW'] as const;
      await tx.exitClearanceTask.createMany({
        data: taskTypes.map((taskType) => ({ clearanceId: row.id, taskType, status: 'PENDING' })),
      });
      const tasks = await tx.exitClearanceTask.findMany({
        where: { clearanceId: row.id },
        orderBy: { createdAt: 'asc' },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'exit.clearance.created',
          entityType: 'ExitClearance',
          entityId: row.id,
          after: {
            employeeId: row.employeeId,
            lastWorkingDay: isoDateOnly(row.lastWorkingDay),
            status: row.status,
            taskCount: tasks.length,
          },
        },
        tx,
      );
      return { ...row, tasks };
    });

    res.status(201).json(toExitClearanceDto(created));
  }),
);

router.post(
  '/clearances/:id/tasks',
  requireAuth,
  requirePermission('exit.manage'),
  asyncRoute(async (req: Request, res) => {
    const input = exitTaskCreateSchema.parse(req.body);
    const id = req.params.id as string;
    if (input.clearanceId !== id) {
      throw notFound('Exit clearance task not found');
    }

    const clearance = await prisma.exitClearance.findUnique({ where: { id } });
    if (!clearance) throw notFound('Exit clearance not found');

    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (!employeeIds.includes(clearance.employeeId)) {
      throw forbidden();
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.exitClearanceTask.create({
        data: {
          clearanceId: id,
          taskType: input.taskType,
          ownerUserId: input.ownerUserId ?? null,
          note: input.note ?? null,
          status: 'PENDING',
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'exit.task.created',
          entityType: 'ExitClearanceTask',
          entityId: row.id,
          after: {
            clearanceId: row.clearanceId,
            taskType: row.taskType,
            status: row.status,
            ownerUserId: row.ownerUserId,
          },
        },
        tx,
      );
      return row;
    });

    res.status(201).json(toExitTaskDto(created));
  }),
);

router.patch(
  '/tasks/:id',
  requireAuth,
  requirePermission('exit.manage'),
  asyncRoute(async (req: Request, res) => {
    const input = exitTaskUpdateSchema.parse(req.body);
    const id = req.params.id as string;
    const existing = await prisma.exitClearanceTask.findUnique({ where: { id } });
    if (!existing) throw notFound('Exit clearance task not found');

    const clearance = await prisma.exitClearance.findUnique({ where: { id: existing.clearanceId } });
    if (!clearance) throw notFound('Exit clearance not found');

    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (!employeeIds.includes(clearance.employeeId)) {
      throw forbidden();
    }

    const completedAt = input.status === 'COMPLETED' ? new Date() : null;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.exitClearanceTask.update({
        where: { id },
        data: {
          status: input.status,
          note: input.note ?? null,
          completedAt,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'exit.task.updated',
          entityType: 'ExitClearanceTask',
          entityId: row.id,
          before: {
            status: existing.status,
            note: existing.note,
            completedAt: isoDate(existing.completedAt),
          },
          after: {
            status: row.status,
            note: row.note,
            completedAt: isoDate(row.completedAt),
          },
        },
        tx,
      );

      const tasks = await tx.exitClearanceTask.findMany({ where: { clearanceId: existing.clearanceId } });
      const allCompleted = tasks.length > 0 && tasks.every((task) => task.status === 'COMPLETED');
      if (allCompleted && clearance.status !== 'COMPLETED') {
        const clearanceCompletedAt = new Date();
        const clearance = await tx.exitClearance.update({
          where: { id: existing.clearanceId },
          data: { status: 'COMPLETED', completedAt: clearanceCompletedAt },
        });
        await recordAudit(
          {
            ...metadata(req),
            actorId: req.auth!.userId,
            action: 'exit.clearance.completed',
            entityType: 'ExitClearance',
            entityId: clearance.id,
            before: {
              status: clearance.status,
              completedAt: isoDate(clearance.completedAt),
            },
            after: {
              status: clearance.status,
              completedAt: isoDate(clearance.completedAt),
            },
          },
          tx,
        );
      }

      return row;
    });

    res.json(toExitTaskDto(updated));
  }),
);

const assetReturnQuerySchema = exitClearanceQuerySchema.extend({
  status: z.enum(['PENDING', 'RETURNED', 'DAMAGED', 'LOST']).optional(),
});

router.get(
  '/assets',
  requireAuth,
  requirePermission('exit.view'),
  asyncRoute(async (req: Request, res) => {
    const query = assetReturnQuerySchema.parse(req.query);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (query.employeeId && !employeeIds.includes(query.employeeId)) {
      throw forbidden();
    }

    const where: Prisma.AssetReturnWhereInput = {
      employeeId: query.employeeId ? query.employeeId : { in: employeeIds },
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.assetReturn.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.assetReturn.count({ where }),
    ]);

    sendPaginated(res, rows.map(toAssetReturnDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/assets',
  requireAuth,
  requirePermission('exit.manage'),
  asyncRoute(async (req: Request, res) => {
    const input = assetReturnCreateSchema.parse(req.body);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (!employeeIds.includes(input.employeeId)) {
      throw forbidden();
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.assetReturn.create({
        data: {
          employeeId: input.employeeId,
          assetTag: input.assetTag,
          assetName: input.assetName,
          status: 'PENDING',
          note: input.note ?? null,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'exit.asset.created',
          entityType: 'AssetReturn',
          entityId: row.id,
          after: {
            employeeId: row.employeeId,
            assetTag: row.assetTag,
            assetName: row.assetName,
            status: row.status,
          },
        },
        tx,
      );
      return row;
    });

    res.status(201).json(toAssetReturnDto(created));
  }),
);

router.patch(
  '/assets/:id',
  requireAuth,
  requirePermission('exit.manage'),
  asyncRoute(async (req: Request, res) => {
    const input = assetReturnUpdateSchema.parse(req.body);
    const id = req.params.id as string;
    const existing = await prisma.assetReturn.findUnique({ where: { id } });
    if (!existing) throw notFound('Asset return not found');

    const employeeIds = await scopedEmployeeIds(req.auth!, 'exit.view');
    if (!employeeIds.includes(existing.employeeId)) {
      throw forbidden();
    }

    const returnedAt = input.status === 'RETURNED' ? new Date() : null;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.assetReturn.update({
        where: { id },
        data: {
          status: input.status,
          note: input.note ?? null,
          returnedAt,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'exit.asset.updated',
          entityType: 'AssetReturn',
          entityId: row.id,
          before: {
            status: existing.status,
            note: existing.note,
            returnedAt: isoDate(existing.returnedAt),
          },
          after: {
            status: row.status,
            note: row.note,
            returnedAt: isoDate(row.returnedAt),
          },
        },
        tx,
      );
      return row;
    });

    res.json(toAssetReturnDto(updated));
  }),
);

export default router;
