import { Router } from 'express';
import type {
  DeprovisioningRule,
  Prisma,
  SsoConnection,
  SsoIdentityLink,
} from '@prisma/client';
import {
  deprovisionRequestSchema,
  deprovisioningRuleCreateSchema,
  paginationSchema,
  ssoConnectionCreateSchema,
  ssoConnectionQuerySchema,
  ssoConnectionUpdateSchema,
  ssoIdentityLinkCreateSchema,
  type DeprovisionResultDto,
  type DeprovisioningRuleDto,
  type SsoConnectionDto,
  type SsoIdentityLinkDto,
} from '@umu-hr/shared';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { prisma } from '../db.js';
import { asyncRoute, conflict, forbidden, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { isoDate, metadata } from '../phase6/service.js';

const router = Router();

function toSsoConnectionDto(row: SsoConnection): SsoConnectionDto {
  return {
    id: row.id,
    provider: row.provider,
    displayName: row.displayName,
    metadataUrl: row.metadataUrl,
    clientId: row.clientId,
    issuer: row.issuer,
    jwksUrl: row.jwksUrl,
    scopes: row.scopes,
    secretConfigured: Boolean(row.secretReference),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSsoIdentityLinkDto(row: SsoIdentityLink): SsoIdentityLinkDto {
  return {
    id: row.id,
    userId: row.userId,
    connectionId: row.connectionId,
    externalSubject: row.externalSubject,
    status: row.status,
    linkedAt: row.linkedAt.toISOString(),
    revokedAt: isoDate(row.revokedAt),
  };
}

function toDeprovisioningRuleDto(row: DeprovisioningRule): DeprovisioningRuleDto {
  return {
    id: row.id,
    name: row.name,
    trigger: row.trigger,
    revokeSessions: row.revokeSessions,
    revokeSsoLinks: row.revokeSsoLinks,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

router.get(
  '/connections',
  requireAuth,
  requirePermission('sso.view'),
  asyncRoute(async (req, res) => {
    const query = ssoConnectionQuerySchema.parse(req.query);
    const where: Prisma.SsoConnectionWhereInput = {
      ...(query.provider ? { provider: query.provider } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.ssoConnection.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.ssoConnection.count({ where }),
    ]);

    sendPaginated(res, rows.map(toSsoConnectionDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/connections',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    const input = ssoConnectionCreateSchema.parse(req.body);
    const existing = await prisma.ssoConnection.findUnique({
      where: {
        provider_issuer: { provider: input.provider, issuer: input.issuer },
      },
    });
    if (existing) throw conflict('An SSO connection with this provider and issuer already exists');

    const connection = await prisma.ssoConnection.create({
      data: {
        provider: input.provider,
        displayName: input.displayName,
        metadataUrl: input.metadataUrl,
        clientId: input.clientId,
        issuer: input.issuer,
        jwksUrl: input.jwksUrl ?? null,
        scopes: input.scopes ?? null,
        secretReference: input.secretReference,
        status: input.status,
        createdByUserId: req.auth!.userId,
      },
    });

    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'sso.connection.created',
      entityType: 'SsoConnection',
      entityId: connection.id,
      after: {
        provider: connection.provider,
        displayName: connection.displayName,
        status: connection.status,
      },
    });

    res.status(201).json(toSsoConnectionDto(connection));
  }),
);

router.patch(
  '/connections/:id',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    const id = req.params.id as string;
    const input = ssoConnectionUpdateSchema.parse(req.body);
    const existing = await prisma.ssoConnection.findUnique({ where: { id } });
    if (!existing) throw notFound('SSO connection not found');

    const connection = await prisma.ssoConnection.update({ where: { id }, data: input });

    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'sso.connection.updated',
      entityType: 'SsoConnection',
      entityId: connection.id,
      before: {
        provider: existing.provider,
        displayName: existing.displayName,
        status: existing.status,
      },
      after: {
        provider: connection.provider,
        displayName: connection.displayName,
        status: connection.status,
      },
    });

    res.json(toSsoConnectionDto(connection));
  }),
);

router.delete(
  '/connections/:id',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    const id = req.params.id as string;
    const existing = await prisma.ssoConnection.findUnique({ where: { id } });
    if (!existing) throw notFound('SSO connection not found');

    const connection = await prisma.ssoConnection.update({
      where: { id },
      data: { status: 'DISABLED' },
    });

    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'sso.connection.disabled',
      entityType: 'SsoConnection',
      entityId: connection.id,
      before: { status: existing.status },
      after: { status: connection.status },
    });

    res.json(toSsoConnectionDto(connection));
  }),
);

router.get(
  '/links',
  requireAuth,
  requirePermission('sso.view'),
  asyncRoute(async (req, res) => {
    const query = paginationSchema.parse(req.query);
    const [rows, total] = await Promise.all([
      prisma.ssoIdentityLink.findMany({
        orderBy: { linkedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.ssoIdentityLink.count(),
    ]);

    sendPaginated(res, rows.map(toSsoIdentityLinkDto), total, query.page, query.pageSize);
  }),
);

router.post(
  '/links',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    const input = ssoIdentityLinkCreateSchema.parse(req.body);
    const existing = await prisma.ssoIdentityLink.findUnique({
      where: {
        connectionId_externalSubject: {
          connectionId: input.connectionId,
          externalSubject: input.externalSubject,
        },
      },
    });
    if (existing) throw conflict('This external subject is already linked to the connection');

    const link = await prisma.ssoIdentityLink.create({ data: input });

    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'sso.link.created',
      entityType: 'SsoIdentityLink',
      entityId: link.id,
      after: {
        userId: link.userId,
        connectionId: link.connectionId,
        externalSubject: link.externalSubject,
        status: link.status,
      },
    });

    res.status(201).json(toSsoIdentityLinkDto(link));
  }),
);

router.delete(
  '/links/:id',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    const id = req.params.id as string;
    const existing = await prisma.ssoIdentityLink.findUnique({ where: { id } });
    if (!existing) throw notFound('SSO identity link not found');

    const revokedAt = new Date();
    const link = await prisma.ssoIdentityLink.update({
      where: { id },
      data: { status: 'REVOKED', revokedAt },
    });

    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'sso.link.revoked',
      entityType: 'SsoIdentityLink',
      entityId: link.id,
      after: { status: link.status, revokedAt: revokedAt.toISOString() },
    });

    res.json(toSsoIdentityLinkDto(link));
  }),
);

router.get(
  '/deprovisioning-rules',
  requireAuth,
  requirePermission('sso.view'),
  asyncRoute(async (_req, res) => {
    const rows = await prisma.deprovisioningRule.findMany({ orderBy: { trigger: 'asc' } });
    res.json(rows.map(toDeprovisioningRuleDto));
  }),
);

router.post(
  '/deprovisioning-rules',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    const input = deprovisioningRuleCreateSchema.parse(req.body);
    const rule = await prisma.deprovisioningRule.upsert({
      where: { trigger: input.trigger },
      create: {
        name: input.name,
        trigger: input.trigger,
        revokeSessions: input.revokeSessions,
        revokeSsoLinks: input.revokeSsoLinks,
        note: input.note ?? null,
        createdByUserId: req.auth!.userId,
      },
      update: {
        name: input.name,
        revokeSessions: input.revokeSessions,
        revokeSsoLinks: input.revokeSsoLinks,
        note: input.note ?? null,
      },
    });

    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'sso.deprovisioning_rule.updated',
      entityType: 'DeprovisioningRule',
      entityId: rule.id,
      after: {
        trigger: rule.trigger,
        name: rule.name,
        revokeSessions: rule.revokeSessions,
        revokeSsoLinks: rule.revokeSsoLinks,
      },
    });

    res.status(201).json(toDeprovisioningRuleDto(rule));
  }),
);

router.post(
  '/deprovision',
  requireAuth,
  requirePermission('sso.manage'),
  asyncRoute(async (req, res) => {
    if (!req.auth!.permissions.has('user.manage')) {
      throw forbidden('Missing required permission: user.manage');
    }

    const input = deprovisionRequestSchema.parse(req.body);
    const revokedAt = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const sessionsRevoked = (
        await tx.session.updateMany({
          where: { userId: input.userId, revokedAt: null },
          data: { revokedAt },
        })
      ).count;
      const ssoLinksRevoked = (
        await tx.ssoIdentityLink.updateMany({
          where: { userId: input.userId, status: 'ACTIVE' },
          data: { status: 'REVOKED', revokedAt },
        })
      ).count;
      const preferences = await tx.notificationPreference.updateMany({
        where: { userId: input.userId },
        data: {
          emailEnabled: false,
          smsEnabled: false,
          inAppEnabled: false,
          webhookEnabled: false,
          digestFrequency: 'OFF',
        },
      });
      const notificationPreferencesDisabled = preferences.count > 0;

      await recordAudit(
        {
          ...metadata(req),
          actorId: req.auth!.userId,
          action: 'access.user.deprovisioned',
          entityType: 'User',
          entityId: input.userId,
          reason: input.reason,
          after: { sessionsRevoked, ssoLinksRevoked, notificationPreferencesDisabled },
        },
        tx,
      );

      return { sessionsRevoked, ssoLinksRevoked, notificationPreferencesDisabled };
    });

    const dto: DeprovisionResultDto = {
      userId: input.userId,
      ...result,
      reason: input.reason,
    };
    res.json(dto);
  }),
);

export default router;
