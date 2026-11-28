import type { AuthContext } from '../auth/context.js';
import { employeeWhere } from '../access/policy.js';
import { prisma } from '../db.js';

export { metadata } from '../phase2/service.js';

export async function scopedEmployeeIds(ctx: AuthContext, permission = 'employee.view'): Promise<string[]> {
  const employees = await prisma.employee.findMany({
    where: employeeWhere(ctx, permission),
    select: { id: true },
  });
  return employees.map((employee) => employee.id);
}

export function isoDate(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function isoDateOnly(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export function emailRecipients(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return [];
}
