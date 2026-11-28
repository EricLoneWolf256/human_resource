import { Router, type Request } from 'express';
import type { Prisma } from '@prisma/client';
import {
  attendanceExceptionCreateSchema,
  attendanceExceptionDecisionSchema,
  attendanceExceptionQuerySchema,
  type AttendanceExceptionDto,
} from '@umu-hr/shared';
import { prisma } from '../db.js';
import { asyncRoute, forbidden, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { isoDate, metadata, scopedEmployeeIds } from '../phase6/service.js';

const router = Router();

function toAttendanceExceptionDto(
  row: Prisma.AttendanceExceptionGetPayload<Record<string, never>>,
): AttendanceExceptionDto {
  return {
    id: row.id,
    employeeId: row.employeeId,
    exceptionType: row.exceptionType,
    occurredAt: row.occurredAt.toISOString(),
    reason: row.reason,
    status: row.status,
    decidedByUserId: row.decidedByUserId,
    decidedAt: isoDate(row.decidedAt),
    decisionNote: row.decisionNote,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

router.get(
  '/',
  requireAuth,
  requirePermission('attendance.view'),
  asyncRoute(async (req: Request, res) => {
    const query = attendanceExceptionQuerySchema.parse(req.query);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'attendance.view');
    if (query.employeeId && !employeeIds.includes(query.employeeId)) {
      throw forbidden();
    }

    const occurredAt: Prisma.DateTimeFilter = {};
    if (query.from) occurredAt.gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) occurredAt.lte = new Date(`${query.to}T23:59:59.999Z`);

    const where: Prisma.AttendanceExceptionWhereInput = {
      employeeId: query.employeeId ? query.employeeId : { in: employeeIds },
      ...(query.exceptionType ? { exceptionType: query.exceptionType } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to ? { occurredAt } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.attendanceException.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.attendanceException.count({ where }),
    ]);

    sendPaginated(res, rows.map(toAttendanceExceptionDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/',
  requireAuth,
  requirePermission('attendance.manage'),
  asyncRoute(async (req: Request, res) => {
    const input = attendanceExceptionCreateSchema.parse(req.body);
    const employeeIds = await scopedEmployeeIds(req.auth!, 'attendance.view');
    if (!employeeIds.includes(input.employeeId)) {
      throw forbidden();
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.attendanceException.create({
        data: {
          employeeId: input.employeeId,
          exceptionType: input.exceptionType,
          occurredAt: new Date(input.occurredAt),
          reason: input.reason,
          status: 'PENDING',
          createdByUserId: req.auth!.userId,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'attendance.exception.created',
          entityType: 'AttendanceException',
          entityId: row.id,
          after: {
            employeeId: row.employeeId,
            exceptionType: row.exceptionType,
            occurredAt: row.occurredAt.toISOString(),
            status: row.status,
          },
        },
        tx,
      );
      return row;
    });

    res.status(201).json(toAttendanceExceptionDto(created));
  }),
);

router.post(
  '/:id/decision',
  requireAuth,
  requirePermission('attendance.approve'),
  asyncRoute(async (req: Request, res) => {
    const input = attendanceExceptionDecisionSchema.parse(req.body);
    const id = req.params.id as string;
    const existing = await prisma.attendanceException.findUnique({ where: { id } });
    if (!existing) throw notFound('Attendance exception not found');

    const employeeIds = await scopedEmployeeIds(req.auth!, 'attendance.view');
    if (!employeeIds.includes(existing.employeeId)) {
      throw forbidden();
    }

    const decidedAt = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.attendanceException.update({
        where: { id },
        data: {
          status: input.decision,
          decidedByUserId: req.auth!.userId,
          decidedAt,
          decisionNote: input.note ?? null,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'attendance.exception.decided',
          entityType: 'AttendanceException',
          entityId: row.id,
          before: {
            status: existing.status,
            decidedByUserId: existing.decidedByUserId,
            decidedAt: isoDate(existing.decidedAt),
            decisionNote: existing.decisionNote,
          },
          after: {
            status: row.status,
            decidedByUserId: row.decidedByUserId,
            decidedAt: isoDate(row.decidedAt),
            decisionNote: row.decisionNote,
          },
        },
        tx,
      );
      return row;
    });

    res.json(toAttendanceExceptionDto(updated));
  }),
);

export default router;
