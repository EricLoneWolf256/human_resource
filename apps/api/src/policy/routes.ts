import { Router } from 'express';
import type { Prisma, PolicyDocument as PolicyDocumentRow } from '@prisma/client';
import {
  policyDocumentCreateSchema,
  policyDocumentQuerySchema,
  policyDocumentUpdateSchema,
  type PolicyDocumentDto,
} from '@umu-hr/shared';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { prisma } from '../db.js';
import { asyncRoute, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { metadata } from '../phase6/service.js';

const router = Router();

function toDto(row: PolicyDocumentRow): PolicyDocumentDto {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    version: row.version,
    status: row.status,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function excerptFor(body: string, q: string): string {
  const text = body.replace(/\s+/g, ' ').trim();
  const index = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  const start = index < 0 ? 0 : Math.max(0, index - 80);
  const excerpt = text.slice(start, start + 240);
  return `${start > 0 ? '...' : ''}${excerpt}${start + 240 < text.length ? '...' : ''}`;
}

router.get(
  '/search',
  requireAuth,
  requirePermission('policy.view'),
  asyncRoute(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const needle = q.toLowerCase();
    const rows = await prisma.policyDocument.findMany({
      where: {
        status: 'PUBLISHED',
        OR: [{ title: { contains: q } }, { category: { contains: q } }, { body: { contains: q } }],
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    });
    const matches = rows.filter(
      (row) =>
        row.title.toLowerCase().includes(needle) ||
        row.category.toLowerCase().includes(needle) ||
        row.body.toLowerCase().includes(needle),
    );
    res.json(matches.map((row) => ({ ...toDto(row), excerpt: excerptFor(row.body, q) })));
  }),
);

router.get(
  '/',
  requireAuth,
  requirePermission('policy.view'),
  asyncRoute(async (req, res) => {
    const query = policyDocumentQuerySchema.parse(req.query);
    const where: Prisma.PolicyDocumentWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.category) where.category = query.category;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search } },
        { category: { contains: query.search } },
        { body: { contains: query.search } },
      ];
    }

    const [rows, total] = await Promise.all([
      prisma.policyDocument.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.policyDocument.count({ where }),
    ]);
    sendPaginated(res, rows.map(toDto), total, query.page, query.pageSize);
  }),
);

router.get(
  '/:id',
  requireAuth,
  requirePermission('policy.view'),
  asyncRoute(async (req, res) => {
    const document = await prisma.policyDocument.findUnique({ where: { id: req.params.id as string } });
    if (!document) throw notFound('Policy document not found');
    res.json({ ...toDto(document), body: document.body });
  }),
);

router.post(
  '/',
  requireAuth,
  requirePermission('policy.manage'),
  asyncRoute(async (req, res) => {
    const input = policyDocumentCreateSchema.parse(req.body);
    const document = await prisma.$transaction(async (tx) => {
      const created = await tx.policyDocument.create({
        data: {
          title: input.title,
          category: input.category,
          body: input.body,
          version: input.version,
          status: input.status,
          publishedAt: input.status === 'PUBLISHED' ? new Date() : null,
          createdByUserId: req.auth!.userId,
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'policy.document.created',
          entityType: 'PolicyDocument',
          entityId: created.id,
          after: {
            title: created.title,
            category: created.category,
            version: created.version,
            status: created.status,
          },
        },
        tx,
      );
      return created;
    });
    res.status(201).json(toDto(document));
  }),
);

router.patch(
  '/:id',
  requireAuth,
  requirePermission('policy.manage'),
  asyncRoute(async (req, res) => {
    const input = policyDocumentUpdateSchema.parse(req.body);
    const existing = await prisma.policyDocument.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Policy document not found');

    const publishedAt = input.status === 'PUBLISHED' && existing.publishedAt === null ? new Date() : undefined;
    const document = await prisma.$transaction(async (tx) => {
      const updated = await tx.policyDocument.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          category: input.category,
          body: input.body,
          version: input.version,
          status: input.status,
          ...(publishedAt ? { publishedAt } : {}),
        },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'policy.document.updated',
          entityType: 'PolicyDocument',
          entityId: updated.id,
          before: {
            title: existing.title,
            version: existing.version,
            status: existing.status,
          },
          after: {
            title: updated.title,
            version: updated.version,
            status: updated.status,
          },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(document));
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requirePermission('policy.manage'),
  asyncRoute(async (req, res) => {
    const existing = await prisma.policyDocument.findUnique({ where: { id: req.params.id as string } });
    if (!existing) throw notFound('Policy document not found');

    const document = await prisma.$transaction(async (tx) => {
      const updated = await tx.policyDocument.update({
        where: { id: existing.id },
        data: { status: 'ARCHIVED' },
      });
      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'policy.document.archived',
          entityType: 'PolicyDocument',
          entityId: updated.id,
          before: { status: existing.status },
          after: { status: updated.status },
        },
        tx,
      );
      return updated;
    });
    res.json(toDto(document));
  }),
);

export default router;
