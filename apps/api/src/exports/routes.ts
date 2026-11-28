import { Router } from 'express';
import type { Prisma, ScheduledExport as ScheduledExportRow } from '@prisma/client';
import {
  scheduledExportCreateSchema,
  scheduledExportQuerySchema,
  scheduledExportUpdateSchema,
  type ScheduledExportDto,
} from '@umu-hr/shared';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { prisma } from '../db.js';
import { asyncRoute, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { emailRecipients, isoDate, metadata } from '../phase6/service.js';

const router = Router();

function toDto(row: ScheduledExportRow): ScheduledExportDto {
  return {
    id: row.id,
    name: row.name,
    reportType: row.reportType,
    format: row.format,
    frequency: row.frequency,
    nextRunAt: row.nextRunAt.toISOString(),
    recipientEmails: emailRecipients(row.recipientEmails),
    enabled: row.enabled,
    lastRunAt: isoDate(row.lastRunAt),
    lastStatus: row.lastStatus,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function advanceRunDate(current: Date, frequency: ScheduledExportDto['frequency']): Date {
  const next = new Date(current.getTime());
  if (frequency === 'DAILY') next.setDate(next.getDate() + 1);
  else if (frequency === 'WEEKLY') next.setDate(next.getDate() + 7);
  else next.setMonth(next.getMonth() + 1);
  return next;
}

router.get(
  '/schedules',
  requireAuth,
  requirePermission('export.schedule.view'),
  asyncRoute(async (req, res) => {
    const query = scheduledExportQuerySchema.parse(req.query);
    const where: Prisma.ScheduledExportWhereInput = query.enabled ? { enabled: query.enabled === 'true' } : {};

    const [rows, total] = await Promise.all([
      prisma.scheduledExport.findMany({
        where,
        orderBy: { nextRunAt: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.scheduledExport.count({ where }),
    ]);
    sendPaginated(res, rows.map(toDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/schedules',
  requireAuth,
  requirePermission('export.schedule.manage'),
  asyncRoute(async (req, res) => {
    const input = scheduledExportCreateSchema.parse(req.body);
    const schedule = await prisma.$transaction(async (tx) => {
      const created = await tx.scheduledExport.create({
        data: {
          name: input.name,
          reportType: input.reportType,
          format: input.format,
          frequency: input.frequency,
          nextRunAt: new Date(input.nextRunAt),
          recipientEmails: input.recipientEmails,
          enabled: input.enabled,
          createdByUserId: req.auth!.userId,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'export.schedule.created',
          entityType: 'ScheduledExport',
          entityId: created.id,
          after: {
            name: created.name,
            reportType: created.reportType,
            format: created.format,
            frequency: created.frequency,
            enabled: created.enabled,
          },
        },
        tx,
      );
      return created;
    });
    res.status(201).json(toDto(schedule));
  }),
);

router.patch(
  '/schedules/:id',
  requireAuth,
  requirePermission('export.schedule.manage'),
  asyncRoute(async (req, res) => {
    const input = scheduledExportUpdateSchema.parse(req.body);
    const existing = await prisma.scheduledExport.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Scheduled export not found');

    const schedule = await prisma.$transaction(async (tx) => {
      const updated = await tx.scheduledExport.update({
        where: { id: existing.id },
        data: {
          name: input.name,
          reportType: input.reportType,
          format: input.format,
          frequency: input.frequency,
          nextRunAt: input.nextRunAt ? new Date(input.nextRunAt) : undefined,
          recipientEmails: input.recipientEmails ?? undefined,
          enabled: input.enabled,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'export.schedule.updated',
          entityType: 'ScheduledExport',
          entityId: updated.id,
          before: {
            name: existing.name,
            frequency: existing.frequency,
            enabled: existing.enabled,
          },
          after: {
            name: updated.name,
            frequency: updated.frequency,
            enabled: updated.enabled,
          },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(schedule));
  }),
);

router.delete(
  '/schedules/:id',
  requireAuth,
  requirePermission('export.schedule.manage'),
  asyncRoute(async (req, res) => {
    const existing = await prisma.scheduledExport.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Scheduled export not found');

    const schedule = await prisma.$transaction(async (tx) => {
      const updated = await tx.scheduledExport.update({
        where: { id: existing.id },
        data: { enabled: false },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'export.schedule.disabled',
          entityType: 'ScheduledExport',
          entityId: updated.id,
          before: { enabled: existing.enabled },
          after: { enabled: updated.enabled },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(schedule));
  }),
);

router.post(
  '/schedules/:id/run',
  requireAuth,
  requirePermission('export.schedule.manage'),
  asyncRoute(async (req, res) => {
    const existing = await prisma.scheduledExport.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Scheduled export not found');

    const now = new Date();
    const nextRunAt = advanceRunDate(existing.nextRunAt, existing.frequency);
    const schedule = await prisma.$transaction(async (tx) => {
      const updated = await tx.scheduledExport.update({
        where: { id: existing.id },
        data: {
          lastRunAt: now,
          lastStatus: 'SUCCESS',
          nextRunAt,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'export.schedule.run',
          entityType: 'ScheduledExport',
          entityId: updated.id,
          after: {
            lastRunAt: now.toISOString(),
            lastStatus: 'SUCCESS',
            nextRunAt: nextRunAt.toISOString(),
          },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(schedule));
  }),
);

export default router;
