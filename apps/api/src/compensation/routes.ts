import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  compensationQuerySchema,
  compensationRecordCreateSchema,
  compensationRecordUpdateSchema,
  type CompensationRecordDto,
} from '@umu-hr/shared';
import { prisma } from '../db.js';
import { asyncRoute, forbidden, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { isoDate, isoDateOnly, metadata, scopedEmployeeIds } from '../phase6/service.js';

const router = Router();

type CompensationRow = {
  id: string;
  employeeId: string;
  componentType: CompensationRecordDto['componentType'];
  currency: string;
  amount: Prisma.Decimal;
  effectiveDate: Date;
  endDate: Date | null;
  status: CompensationRecordDto['status'];
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toDto(row: CompensationRow): CompensationRecordDto {
  return {
    id: row.id,
    employeeId: row.employeeId,
    componentType: row.componentType,
    currency: row.currency,
    amount: Number(row.amount),
    effectiveDate: isoDateOnly(row.effectiveDate)!,
    endDate: isoDateOnly(row.endDate),
    status: row.status,
    note: row.note,
    createdAt: isoDate(row.createdAt)!,
    updatedAt: isoDate(row.updatedAt)!,
  };
}

function auditFields(row: CompensationRow) {
  return {
    employeeId: row.employeeId,
    componentType: row.componentType,
    currency: row.currency,
    amount: Number(row.amount),
    effectiveDate: isoDateOnly(row.effectiveDate),
    endDate: isoDateOnly(row.endDate),
    status: row.status,
    note: row.note,
  };
}

async function scopedEmployeeExists(req: Parameters<typeof metadata>[0], employeeId: string): Promise<void> {
  const employeeIds = await scopedEmployeeIds(req.auth!, 'compensation.view');
  if (!employeeIds.includes(employeeId)) {
    throw forbidden('This employee record is outside your access scope');
  }
}

router.get(
  '/',
  requireAuth,
  requirePermission('compensation.view'),
  asyncRoute(async (req, res) => {
    const query = compensationQuerySchema.parse(req.query);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'compensation.view');
    const where: Prisma.CompensationRecordWhereInput = {
      employeeId: { in: query.employeeId ? employeeIds.filter((id) => id === query.employeeId) : employeeIds },
      ...(query.componentType ? { componentType: query.componentType } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            effectiveDate: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.compensationRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.compensationRecord.count({ where }),
    ]);
    sendPaginated(res, rows.map(toDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/',
  requireAuth,
  requirePermission('compensation.manage'),
  asyncRoute(async (req, res) => {
    const input = compensationRecordCreateSchema.parse(req.body);
    await scopedEmployeeExists(req, input.employeeId);
    const effectiveDate = new Date(`${input.effectiveDate}T00:00:00Z`);
    const endDate = input.endDate ? new Date(`${input.endDate}T00:00:00Z`) : null;
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.compensationRecord.create({
        data: {
          employeeId: input.employeeId,
          componentType: input.componentType,
          currency: input.currency,
          amount: input.amount,
          effectiveDate,
          endDate,
          status: input.status,
          note: input.note ?? null,
          createdByUserId: req.auth!.userId,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'compensation.record.created',
          entityType: 'CompensationRecord',
          entityId: created.id,
          after: auditFields(created),
        },
        tx,
      );
      return created;
    });
    res.status(201).json(toDto(row));
  }),
);

router.patch(
  '/:id',
  requireAuth,
  requirePermission('compensation.manage'),
  asyncRoute(async (req, res) => {
    const input = compensationRecordUpdateSchema.parse(req.body);
    const current = await prisma.compensationRecord.findUnique({ where: { id: req.params.id as string } });
    if (!current) throw notFound('Compensation record not found');
    await scopedEmployeeExists(req, current.employeeId);
    const data: Prisma.CompensationRecordUpdateInput = {
      ...(input.componentType !== undefined ? { componentType: input.componentType } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      ...(input.effectiveDate !== undefined ? { effectiveDate: new Date(`${input.effectiveDate}T00:00:00Z`) } : {}),
      ...(input.endDate !== undefined
        ? { endDate: input.endDate ? new Date(`${input.endDate}T00:00:00Z`) : null }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
    };
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.compensationRecord.update({ where: { id: current.id }, data });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'compensation.record.updated',
          entityType: 'CompensationRecord',
          entityId: updated.id,
          before: auditFields(current),
          after: auditFields(updated),
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(row));
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requirePermission('compensation.manage'),
  asyncRoute(async (req, res) => {
    const current = await prisma.compensationRecord.findUnique({ where: { id: req.params.id as string } });
    if (!current) throw notFound('Compensation record not found');
    await scopedEmployeeExists(req, current.employeeId);
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.compensationRecord.update({
        where: { id: current.id },
        data: { status: 'ARCHIVED' },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'compensation.record.archived',
          entityType: 'CompensationRecord',
          entityId: updated.id,
          before: auditFields(current),
          after: auditFields(updated),
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(row));
  }),
);

export default router;
