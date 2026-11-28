import './setup.js';
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import request from 'supertest';
import { decodeProtectedHeader } from 'jose';
import { ERROR_CODES } from '@umu-hr/shared';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { prisma } from '../src/db.js';
import { signAccessToken } from '../src/auth/tokens.js';
import { bearer, cleanDatabase, login, seedBaseline, type Baseline } from './helpers.js';

const app = createApp();
const FUTURE_DATE = '2030-01-01';
const FUTURE_TIMESTAMP = '2030-01-01T00:00:00.000Z';
let baseline: Baseline;

beforeEach(async () => {
  await cleanDatabase();
  baseline = await seedBaseline();
});

after(async () => {
  await prisma.$disconnect();
});

test('notification preferences, test delivery and delivery visibility', async () => {
  const adminToken = await login(app, 'admin@umu.ac.mw');

  const preferences = await request(app).get('/api/notifications/preferences').set(bearer(adminToken));
  assert.equal(preferences.status, 200);
  assert.equal(preferences.body.userId, baseline.adminUserId);
  assert.equal(preferences.body.emailEnabled, true);
  assert.equal(preferences.body.smsEnabled, false);
  assert.equal(preferences.body.inAppEnabled, true);
  assert.equal(preferences.body.webhookEnabled, false);
  assert.equal(preferences.body.digestFrequency, 'DAILY');

  const storedPreferences = await prisma.notificationPreference.findUnique({
    where: { userId: baseline.adminUserId },
  });
  assert.ok(storedPreferences);

  const updated = await request(app)
    .patch('/api/notifications/preferences')
    .set(bearer(adminToken))
    .send({
      emailEnabled: false,
      smsEnabled: true,
      inAppEnabled: false,
      webhookEnabled: true,
      digestFrequency: 'WEEKLY',
    });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.emailEnabled, false);
  assert.equal(updated.body.smsEnabled, true);
  assert.equal(updated.body.inAppEnabled, false);
  assert.equal(updated.body.webhookEnabled, true);
  assert.equal(updated.body.digestFrequency, 'WEEKLY');

  const delivery = await request(app)
    .post('/api/notifications/test-delivery')
    .set(bearer(adminToken))
    .send({
      channel: 'EMAIL',
      recipient: 'admin@umu.ac.mw',
      subject: 'Notification channel check',
      message: 'This is a deterministic test delivery.',
    });
  assert.equal(delivery.status, 200);
  assert.equal(delivery.body.status, 'SENT');
  assert.equal(delivery.body.channel, 'EMAIL');
  assert.equal(delivery.body.recipient, 'admin@umu.ac.mw');
  assert.equal(delivery.body.attemptCount, 1);
  assert.ok(delivery.body.sentAt);

  const deliveries = await request(app).get('/api/notifications/deliveries').set(bearer(adminToken));
  assert.equal(deliveries.status, 200);
  assert.equal(deliveries.body.total, 1);
  assert.equal(deliveries.body.items[0].id, delivery.body.id);
  assert.equal(deliveries.body.items[0].status, 'SENT');

  const employeeToken = await login(app, 'employee@umu.ac.mw');
  const denied = await request(app).get('/api/notifications/deliveries').set(bearer(employeeToken));
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, ERROR_CODES.FORBIDDEN);
});

test('compensation records are created, listed, updated, archived and protected', async () => {
  const adminToken = await login(app, 'admin@umu.ac.mw');
  const payload = {
    employeeId: baseline.staffAId,
    componentType: 'SALARY',
    currency: 'MWK',
    amount: 1500000,
    effectiveDate: FUTURE_DATE,
    status: 'DRAFT',
    note: 'Annual salary review',
  };

  const created = await request(app).post('/api/compensation').set(bearer(adminToken)).send(payload);
  assert.equal(created.status, 201);
  assert.equal(created.body.employeeId, baseline.staffAId);
  assert.equal(created.body.componentType, 'SALARY');
  assert.equal(created.body.amount, 1500000);
  assert.equal(created.body.effectiveDate, FUTURE_DATE);
  assert.equal(created.body.status, 'DRAFT');

  const listed = await request(app)
    .get(`/api/compensation?employeeId=${baseline.staffAId}`)
    .set(bearer(adminToken));
  assert.equal(listed.status, 200);
  assert.equal(listed.body.total, 1);
  assert.equal(listed.body.items[0].id, created.body.id);

  const updated = await request(app)
    .patch(`/api/compensation/${created.body.id}`)
    .set(bearer(adminToken))
    .send({ amount: 1600000, status: 'ACTIVE' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.amount, 1600000);
  assert.equal(updated.body.status, 'ACTIVE');

  const archived = await request(app)
    .delete(`/api/compensation/${created.body.id}`)
    .set(bearer(adminToken));
  assert.equal(archived.status, 200);
  assert.equal(archived.body.status, 'ARCHIVED');

  const employeeToken = await login(app, 'employee@umu.ac.mw');
  const denied = await request(app).post('/api/compensation').set(bearer(employeeToken)).send(payload);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, ERROR_CODES.FORBIDDEN);
});

test('attendance exceptions are created, decided, filtered and protected', async () => {
  const adminToken = await login(app, 'admin@umu.ac.mw');
  const payload = {
    employeeId: baseline.staffAId,
    exceptionType: 'LATE',
    occurredAt: FUTURE_TIMESTAMP,
    reason: 'Arrived after the scheduled start time.',
  };

  const created = await request(app).post('/api/attendance').set(bearer(adminToken)).send(payload);
  assert.equal(created.status, 201);
  assert.equal(created.body.employeeId, baseline.staffAId);
  assert.equal(created.body.exceptionType, 'LATE');
  assert.equal(created.body.status, 'PENDING');

  const decided = await request(app)
    .post(`/api/attendance/${created.body.id}/decision`)
    .set(bearer(adminToken))
    .send({ decision: 'APPROVED', note: 'Approved by administrator.' });
  assert.equal(decided.status, 200);
  assert.equal(decided.body.status, 'APPROVED');
  assert.equal(decided.body.decidedByUserId, baseline.adminUserId);
  assert.ok(decided.body.decidedAt);

  const approved = await request(app)
    .get(`/api/attendance?employeeId=${baseline.staffAId}&status=APPROVED`)
    .set(bearer(adminToken));
  assert.equal(approved.status, 200);
  assert.equal(approved.body.total, 1);
  assert.equal(approved.body.items[0].id, created.body.id);

  const pending = await request(app)
    .get(`/api/attendance?employeeId=${baseline.staffAId}&status=PENDING`)
    .set(bearer(adminToken));
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 0);

  const employeeToken = await login(app, 'employee@umu.ac.mw');
  const denied = await request(app).post('/api/attendance').set(bearer(employeeToken)).send(payload);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, ERROR_CODES.FORBIDDEN);
});

test('exit clearance tasks complete the clearance and asset returns record returns', async () => {
  const adminToken = await login(app, 'admin@umu.ac.mw');

  const clearance = await request(app)
    .post('/api/exit/clearances')
    .set(bearer(adminToken))
    .send({ employeeId: baseline.staffAId, lastWorkingDay: FUTURE_DATE, note: 'Planned departure' });
  assert.equal(clearance.status, 201);
  assert.equal(clearance.body.employeeId, baseline.staffAId);
  assert.equal(clearance.body.lastWorkingDay, FUTURE_DATE);
  assert.equal(clearance.body.status, 'IN_PROGRESS');
  assert.equal(clearance.body.tasks.length, 5);
  assert.deepEqual(
    clearance.body.tasks.map((task: { taskType: string }) => task.taskType).sort(),
    ['ACCESS_REVOKE', 'ASSET_RETURN', 'EXIT_INTERVIEW', 'FINAL_PAY', 'RECORDS_HANDOVER'],
  );

  for (const task of clearance.body.tasks) {
    const updatedTask = await request(app)
      .patch(`/api/exit/tasks/${task.id}`)
      .set(bearer(adminToken))
      .send({ status: 'COMPLETED' });
    assert.equal(updatedTask.status, 200);
    assert.equal(updatedTask.body.status, 'COMPLETED');
    assert.ok(updatedTask.body.completedAt);
  }

  const clearances = await request(app)
    .get(`/api/exit/clearances?employeeId=${baseline.staffAId}`)
    .set(bearer(adminToken));
  assert.equal(clearances.status, 200);
  assert.equal(clearances.body.total, 1);
  assert.equal(clearances.body.items[0].id, clearance.body.id);
  assert.equal(clearances.body.items[0].status, 'COMPLETED');
  assert.ok(clearances.body.items[0].completedAt);
  assert.equal(clearances.body.items[0].tasks.length, 5);
  assert.ok(clearances.body.items[0].tasks.every((task: { completedAt: string | null }) => task.completedAt));

  const asset = await request(app)
    .post('/api/exit/assets')
    .set(bearer(adminToken))
    .send({ employeeId: baseline.staffAId, assetTag: 'LAPTOP-001', assetName: 'Laptop' });
  assert.equal(asset.status, 201);
  assert.equal(asset.body.status, 'PENDING');
  assert.equal(asset.body.returnedAt, null);

  const returned = await request(app)
    .patch(`/api/exit/assets/${asset.body.id}`)
    .set(bearer(adminToken))
    .send({ status: 'RETURNED' });
  assert.equal(returned.status, 200);
  assert.equal(returned.body.status, 'RETURNED');
  assert.ok(returned.body.returnedAt);
});

test('forecast snapshots, succession plans, published policies and scheduled exports work end to end', async () => {
  const adminToken = await login(app, 'admin@umu.ac.mw');

  const forecast = await request(app)
    .get(`/api/analytics/workforce-forecast?horizonMonths=6&unitId=${baseline.deptAId}`)
    .set(bearer(adminToken));
  assert.equal(forecast.status, 200);
  assert.ok(forecast.body.snapshotId);
  assert.equal(forecast.body.horizonMonths, 6);
  assert.equal(forecast.body.unitId, baseline.deptAId);
  assert.ok(Array.isArray(forecast.body.byUnit));
  const unitForecast = forecast.body.byUnit.find(
    (unit: { unitId: string }) => unit.unitId === baseline.deptAId,
  );
  assert.ok(unitForecast);
  assert.equal(unitForecast.currentHeadcount, 2);
  const snapshot = await prisma.workforceForecastSnapshot.findUnique({
    where: { id: forecast.body.snapshotId },
  });
  assert.ok(snapshot);

  const position = await prisma.position.findFirst({ where: { unitId: baseline.deptAId } });
  assert.ok(position);
  const succession = await request(app)
    .post('/api/succession')
    .set(bearer(adminToken))
    .send({
      positionId: position!.id,
      employeeId: baseline.staffAId,
      readiness: 'READY_NOW',
      risk: 'LOW',
      note: 'Ready for acting appointment.',
    });
  assert.equal(succession.status, 201);
  assert.equal(succession.body.status, 'ACTIVE');
  const successionPlans = await request(app)
    .get(`/api/succession?employeeId=${baseline.staffAId}`)
    .set(bearer(adminToken));
  assert.equal(successionPlans.status, 200);
  assert.equal(successionPlans.body.total, 1);
  assert.equal(successionPlans.body.items[0].id, succession.body.id);

  const policy = await request(app)
    .post('/api/policy')
    .set(bearer(adminToken))
    .send({
      title: 'Remote Work Policy',
      category: 'Employment',
      body: 'Employees may work remotely with an approved arrangement.',
      version: '1.0',
      status: 'PUBLISHED',
    });
  assert.equal(policy.status, 201);
  assert.equal(policy.body.status, 'PUBLISHED');
  assert.ok(policy.body.publishedAt);
  const search = await request(app).get('/api/policy/search?q=remote').set(bearer(adminToken));
  assert.equal(search.status, 200);
  assert.equal(search.body.length, 1);
  assert.equal(search.body[0].id, policy.body.id);
  assert.match(search.body[0].excerpt.toLowerCase(), /remote/);

  const schedule = await request(app)
    .post('/api/exports/schedules')
    .set(bearer(adminToken))
    .send({
      name: 'Monthly HR export',
      reportType: 'workforce',
      format: 'CSV',
      frequency: 'MONTHLY',
      nextRunAt: FUTURE_TIMESTAMP,
      recipientEmails: ['hr@umu.ac.mw'],
      enabled: true,
    });
  assert.equal(schedule.status, 201);
  assert.equal(schedule.body.lastStatus, 'PENDING');
  assert.equal(schedule.body.nextRunAt, FUTURE_TIMESTAMP);
  const run = await request(app)
    .post(`/api/exports/schedules/${schedule.body.id}/run`)
    .set(bearer(adminToken));
  assert.equal(run.status, 200);
  assert.equal(run.body.lastStatus, 'SUCCESS');
  assert.ok(run.body.lastRunAt);
  assert.ok(new Date(run.body.nextRunAt).getTime() > new Date(FUTURE_TIMESTAMP).getTime());
});

test('SSO secrets are hidden, deprovisioning rules replace by trigger and deprovisioning revokes access', async () => {
  const adminToken = await login(app, 'admin@umu.ac.mw');

  const connection = await request(app)
    .post('/api/sso/connections')
    .set(bearer(adminToken))
    .send({
      provider: 'OIDC',
      displayName: 'University SSO',
      metadataUrl: 'https://sso.umu.ac.mw/.well-known/openid-configuration',
      clientId: 'hr-system',
      issuer: 'https://sso.umu.ac.mw',
      jwksUrl: 'https://sso.umu.ac.mw/.well-known/jwks.json',
      scopes: 'openid profile email',
      secretReference: 'vault://sso/hr-system-client-secret',
      status: 'ACTIVE',
    });
  assert.equal(connection.status, 201);
  assert.equal(connection.body.secretConfigured, true);
  assert.equal(connection.body.secretReference, undefined);
  assert.equal(connection.body.status, 'ACTIVE');

  const link = await request(app)
    .post('/api/sso/links')
    .set(bearer(adminToken))
    .send({
      userId: baseline.employeeUserId,
      connectionId: connection.body.id,
      externalSubject: 'employee-external-001',
    });
  assert.equal(link.status, 201);
  assert.equal(link.body.userId, baseline.employeeUserId);
  assert.equal(link.body.status, 'ACTIVE');
  const links = await request(app).get('/api/sso/links').set(bearer(adminToken));
  assert.equal(links.status, 200);
  assert.equal(links.body.total, 1);
  assert.equal(links.body.items[0].id, link.body.id);

  const firstRule = await request(app)
    .post('/api/sso/deprovisioning-rules')
    .set(bearer(adminToken))
    .send({
      name: 'Deactivate account access',
      trigger: 'DEACTIVATED',
      revokeSessions: true,
      revokeSsoLinks: true,
      note: 'Initial rule',
    });
  assert.equal(firstRule.status, 201);
  const replacementRule = await request(app)
    .post('/api/sso/deprovisioning-rules')
    .set(bearer(adminToken))
    .send({
      name: 'Revoke all account access',
      trigger: 'DEACTIVATED',
      revokeSessions: true,
      revokeSsoLinks: true,
      note: 'Replacement rule',
    });
  assert.equal(replacementRule.status, 201);
  assert.equal(replacementRule.body.id, firstRule.body.id);
  assert.equal(replacementRule.body.name, 'Revoke all account access');
  const rules = await request(app).get('/api/sso/deprovisioning-rules').set(bearer(adminToken));
  assert.equal(rules.status, 200);
  assert.equal(rules.body.length, 1);
  assert.equal(rules.body[0].name, 'Revoke all account access');

  const employeeToken = await login(app, 'employee@umu.ac.mw');
  const preference = await request(app).get('/api/notifications/preferences').set(bearer(employeeToken));
  assert.equal(preference.status, 200);
  assert.equal(preference.body.userId, baseline.employeeUserId);

  const deprovisioned = await request(app)
    .post('/api/sso/deprovision')
    .set(bearer(adminToken))
    .send({ userId: baseline.employeeUserId, reason: 'Employment terminated' });
  assert.equal(deprovisioned.status, 200);
  assert.equal(deprovisioned.body.userId, baseline.employeeUserId);
  assert.equal(deprovisioned.body.sessionsRevoked, 1);
  assert.equal(deprovisioned.body.ssoLinksRevoked, 1);
  assert.equal(deprovisioned.body.notificationPreferencesDisabled, true);
  assert.equal(deprovisioned.body.reason, 'Employment terminated');

  const sessions = await prisma.session.findMany({ where: { userId: baseline.employeeUserId } });
  assert.equal(sessions.length, 1);
  assert.ok(sessions[0]?.revokedAt);
  const revokedLink = await prisma.ssoIdentityLink.findUnique({ where: { id: link.body.id } });
  assert.equal(revokedLink?.status, 'REVOKED');
  assert.ok(revokedLink?.revokedAt);
  const disabledPreferences = await prisma.notificationPreference.findUnique({
    where: { userId: baseline.employeeUserId },
  });
  assert.equal(disabledPreferences?.emailEnabled, false);
  assert.equal(disabledPreferences?.smsEnabled, false);
  assert.equal(disabledPreferences?.inAppEnabled, false);
  assert.equal(disabledPreferences?.webhookEnabled, false);
  assert.equal(disabledPreferences?.digestFrequency, 'OFF');
});

test('access tokens are signed with the configured active key id', async () => {
  assert.equal(config.REQUIRE_MFA_FOR_PRIVILEGED, 'false');
  const adminToken = await login(app, 'admin@umu.ac.mw');
  const loginHeader = decodeProtectedHeader(adminToken);
  assert.equal(loginHeader.alg, 'HS256');
  assert.equal(loginHeader.kid, config.JWT_ACTIVE_KEY_ID);

  const session = await prisma.session.findFirst({
    where: { userId: baseline.adminUserId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(session);
  const signed = await signAccessToken(baseline.adminUserId, session!.id);
  const signedHeader = decodeProtectedHeader(signed);
  assert.equal(signedHeader.alg, 'HS256');
  assert.equal(signedHeader.kid, config.JWT_ACTIVE_KEY_ID);
});
