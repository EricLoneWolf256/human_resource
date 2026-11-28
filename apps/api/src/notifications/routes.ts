import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  notificationDeliveryQuerySchema,
  notificationPreferenceUpdateSchema,
  notificationQuerySchema,
  notificationTestSchema,
  type NotificationDeliveryDto,
  type NotificationDto,
  type NotificationPreferenceDto,
} from '@umu-hr/shared';
import { prisma } from '../db.js';
import { asyncRoute, notFound } from '../errors.js';
import { sendPaginated } from '../http.js';
import { requireAuth, requirePermission } from '../access/middleware.js';
import { recordAudit } from '../audit/service.js';
import { isoDate, metadata } from '../phase6/service.js';

const router = Router();

function toDto(row: {
  id: string;
  eventType: string;
  title: string;
  safeSummary: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  priority: 'NORMAL' | 'HIGH';
  createdAt: Date;
  readAt: Date | null;
}): NotificationDto {
  return {
    id: row.id,
    eventType: row.eventType,
    title: row.title,
    safeSummary: row.safeSummary,
    relatedEntityType: row.relatedEntityType,
    relatedEntityId: row.relatedEntityId,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  };
}

type PreferenceRow = {
  userId: string;
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
  webhookEnabled: boolean;
  digestFrequency: NotificationPreferenceDto['digestFrequency'];
  createdAt: Date;
  updatedAt: Date;
};

function toPreferenceDto(row: PreferenceRow): NotificationPreferenceDto {
  return {
    userId: row.userId,
    emailEnabled: row.emailEnabled,
    smsEnabled: row.smsEnabled,
    inAppEnabled: row.inAppEnabled,
    webhookEnabled: row.webhookEnabled,
    digestFrequency: row.digestFrequency,
    createdAt: isoDate(row.createdAt)!,
    updatedAt: isoDate(row.updatedAt)!,
  };
}

type DeliveryRow = {
  id: string;
  notificationId: string | null;
  channel: NotificationDeliveryDto['channel'];
  status: NotificationDeliveryDto['status'];
  recipient: string;
  subject: string;
  providerMessageId: string | null;
  error: string | null;
  attemptCount: number;
  createdAt: Date;
  sentAt: Date | null;
};

function toDeliveryDto(row: DeliveryRow): NotificationDeliveryDto {
  return {
    id: row.id,
    notificationId: row.notificationId,
    channel: row.channel,
    status: row.status,
    recipient: row.recipient,
    subject: row.subject,
    providerMessageId: row.providerMessageId,
    error: row.error,
    attemptCount: row.attemptCount,
    createdAt: isoDate(row.createdAt)!,
    sentAt: isoDate(row.sentAt),
  };
}

router.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const query = notificationQuerySchema.parse(req.query);
    const where = {
      recipientUserId: req.auth!.userId,
      ...(query.unreadOnly ? { readAt: null } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.notification.count({ where }),
    ]);
    sendPaginated(res, rows.map(toDto), total, query.page, query.pageSize);
  }),
);

router.get(
  '/unread-count',
  requireAuth,
  asyncRoute(async (req, res) => {
    const count = await prisma.notification.count({
      where: { recipientUserId: req.auth!.userId, readAt: null },
    });
    res.json({ count });
  }),
);

router.post(
  '/:id/read',
  requireAuth,
  asyncRoute(async (req, res) => {
    const notification = await prisma.notification.findUnique({ where: { id: (req.params.id as string) } });
    if (!notification || notification.recipientUserId !== req.auth!.userId) {
      throw notFound('Notification not found');
    }
    const updated = await prisma.notification.update({
      where: { id: notification.id },
      data: { readAt: notification.readAt ?? new Date() },
    });
    res.json(toDto(updated));
  }),
);

router.post(
  '/read-all',
  requireAuth,
  asyncRoute(async (req, res) => {
    await prisma.notification.updateMany({
      where: { recipientUserId: req.auth!.userId, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/preferences',
  requireAuth,
  asyncRoute(async (req, res) => {
    const row = await prisma.notificationPreference.upsert({
      where: { userId: req.auth!.userId },
      create: { userId: req.auth!.userId },
      update: {},
    });
    res.json(toPreferenceDto(row));
  }),
);

router.patch(
  '/preferences',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = notificationPreferenceUpdateSchema.parse(req.body);
    const row = await prisma.notificationPreference.upsert({
      where: { userId: req.auth!.userId },
      create: { userId: req.auth!.userId, ...input },
      update: input,
    });
    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'notification.preferences.updated',
      entityType: 'NotificationPreference',
      entityId: row.id,
      after: {
        emailEnabled: row.emailEnabled,
        smsEnabled: row.smsEnabled,
        inAppEnabled: row.inAppEnabled,
        webhookEnabled: row.webhookEnabled,
        digestFrequency: row.digestFrequency,
      },
    });
    res.json(toPreferenceDto(row));
  }),
);

router.post(
  '/test-delivery',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = notificationTestSchema.parse(req.body);
    const sentAt = new Date();
    const row = await prisma.notificationDelivery.create({
      data: {
        userId: req.auth!.userId,
        notificationId: null,
        channel: input.channel,
        status: 'SENT',
        recipient: input.recipient,
        subject: input.subject,
        payload: { message: input.message },
        providerMessageId: null,
        error: null,
        attemptCount: 1,
        sentAt,
      },
    });
    await recordAudit({
      ...metadata(req),
      actorId: req.auth!.userId,
      action: 'notification.delivery.tested',
      entityType: 'NotificationDelivery',
      entityId: row.id,
      after: {
        channel: row.channel,
        status: row.status,
        recipient: row.recipient,
        subject: row.subject,
        attemptCount: row.attemptCount,
      },
    });
    res.json(toDeliveryDto(row));
  }),
);

router.get(
  '/deliveries',
  requireAuth,
  requirePermission('notification.delivery.view'),
  asyncRoute(async (req, res) => {
    const query = notificationDeliveryQuerySchema.parse(req.query);
    const where: Prisma.NotificationDeliveryWhereInput = {
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.notificationDelivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.notificationDelivery.count({ where }),
    ]);
    sendPaginated(res, rows.map(toDeliveryDto), total, query.page, query.pageSize);
  }),
);

export default router;
