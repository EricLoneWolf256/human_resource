import { Router } from 'express';
import { workforceForecastQuerySchema, type WorkforceForecastDto } from '@umu-hr/shared';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { currentAssignmentFilter, employeeWhere } from '../access/policy.js';
import { recordAudit } from '../audit/service.js';
import { prisma } from '../db.js';
import { asyncRoute } from '../errors.js';
import { metadata } from '../phase6/service.js';

const router = Router();

function projectedHeadcount(current: number, horizonMonths: number): number {
  return current + Math.round(current * 0.04 * (horizonMonths / 6));
}

router.get(
  '/workforce-forecast',
  requireAuth,
  requirePermission('analytics.view'),
  asyncRoute(async (req, res) => {
    const query = workforceForecastQuerySchema.parse(req.query);
    const unitId = query.unitId ?? null;
    const generatedAt = new Date();

    const unitName = unitId
      ? (await prisma.orgUnit.findUnique({ where: { id: unitId }, select: { name: true } }))?.name ?? null
      : null;

    const assignments = await prisma.employeeAssignment.findMany({
      where: {
        employee: { ...employeeWhere(req.auth!, 'employee.view'), employmentStatus: 'ACTIVE' },
        ...currentAssignmentFilter,
        assignmentType: 'PRIMARY',
        ...(unitId ? { unitId } : {}),
      },
      select: { employeeId: true, unitId: true, unit: { select: { name: true } } },
    });

    const employeeIdsByUnit = new Map<string, Set<string>>();
    const namesByUnit = new Map<string, string>();
    for (const assignment of assignments) {
      const employeeIds = employeeIdsByUnit.get(assignment.unitId) ?? new Set<string>();
      employeeIds.add(assignment.employeeId);
      employeeIdsByUnit.set(assignment.unitId, employeeIds);
      namesByUnit.set(assignment.unitId, assignment.unit.name);
    }

    const byUnit = [...employeeIdsByUnit.entries()]
      .map(([id, employeeIds]) => {
        const current = employeeIds.size;
        return {
          unitId: id,
          unitName: namesByUnit.get(id) ?? id,
          currentHeadcount: current,
          projectedHeadcount: projectedHeadcount(current, query.horizonMonths),
        };
      })
      .sort((a, b) => a.unitName.localeCompare(b.unitName) || a.unitId.localeCompare(b.unitId));

    const currentHeadcount = byUnit.reduce((sum, unit) => sum + unit.currentHeadcount, 0);
    const totalProjected = projectedHeadcount(currentHeadcount, query.horizonMonths);
    const changePercent =
      currentHeadcount === 0 ? 0 : Math.round(((totalProjected - currentHeadcount) / currentHeadcount) * 1000) / 10;

    const forecast = await prisma.$transaction(async (tx) => {
      const snapshot = await tx.workforceForecastSnapshot.create({
        data: {
          generatedAt,
          horizonMonths: query.horizonMonths,
          unitId,
          summary: {},
          createdByUserId: req.auth!.userId,
        },
      });

      const dto: WorkforceForecastDto = {
        generatedAt: generatedAt.toISOString(),
        horizonMonths: query.horizonMonths,
        unitId,
        unitName: unitId ? unitName : null,
        currentHeadcount,
        projectedHeadcount: totalProjected,
        changePercent,
        snapshotId: snapshot.id,
        byUnit,
      };

      await tx.workforceForecastSnapshot.update({
        where: { id: snapshot.id },
        data: {
          summary: {
            generatedAt: dto.generatedAt,
            horizonMonths: dto.horizonMonths,
            unitId: dto.unitId,
            unitName: dto.unitName,
            currentHeadcount: dto.currentHeadcount,
            projectedHeadcount: dto.projectedHeadcount,
            changePercent: dto.changePercent,
            byUnit: dto.byUnit.map((unit) => ({ ...unit })),
          },
        },
      });

      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'analytics.forecast.generated',
          entityType: 'WorkforceForecastSnapshot',
          entityId: snapshot.id,
          after: {
            generatedAt: dto.generatedAt,
            horizonMonths: dto.horizonMonths,
            unitId: dto.unitId,
            currentHeadcount: dto.currentHeadcount,
            projectedHeadcount: dto.projectedHeadcount,
          },
        },
        tx,
      );

      return dto;
    });

    res.json(forecast);
  }),
);

export default router;
