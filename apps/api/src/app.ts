import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ERROR_CODES } from '@umu-hr/shared';
import { config } from './config.js';
import { prisma } from './db.js';
import { asyncRoute, errorHandler, forbidden, notFound } from './errors.js';
import { requestLogger } from './logger.js';
import { authenticate } from './auth/middleware.js';
import authRouter from './auth/routes.js';
import accessRouter from './access/routes.js';
import auditRouter from './audit/routes.js';
import orgRouter from './org/routes.js';
import employeesRouter, { changeRequestRouter } from './employees/routes.js';
import documentsRouter from './documents/routes.js';
import notificationsRouter from './notifications/routes.js';
import dashboardRouter from './dashboard/routes.js';
import leaveRouter from './leave/routes.js';
import requestsRouter from './requests/routes.js';
import contractsRouter from './contracts/routes.js';
import onboardingRouter from './onboarding/routes.js';
import remindersRouter from './reminders/routes.js';
import delegationRouter from './delegation/routes.js';
import careersRouter from './careers/routes.js';
import recruitmentRouter from './recruitment/routes.js';
import performanceRouter from './performance/routes.js';
import trainingRouter from './training/routes.js';
import careerRouter from './career/routes.js';
import reportsRouter from './reports/routes.js';
import compensationRouter from './compensation/routes.js';
import attendanceRouter from './attendance/routes.js';
import exitRouter from './exit/routes.js';
import analyticsRouter from './analytics/routes.js';
import successionRouter from './succession/routes.js';
import policyRouter from './policy/routes.js';
import exportsRouter from './exports/routes.js';
import ssoRouter from './sso/routes.js';
import { renderMetrics } from './metrics.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.TRUST_PROXY !== 'false') {
    app.set('trust proxy', config.TRUST_PROXY === 'loopback' ? 'loopback' : true);
  }
  app.use(helmet());
  app.use(
    cors({
      origin: config.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  app.get('/api/health/live', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get(
    '/api/health/ready',
    asyncRoute(async (_req, res) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        res.json({ status: 'ready', database: 'connected', timestamp: new Date().toISOString() });
      } catch {
        res.status(503).json({ status: 'unavailable', database: 'disconnected' });
      }
    }),
  );

  app.get(
    '/api/health',
    asyncRoute(async (_req, res) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
      } catch {
        res.status(503).json({ status: 'error', database: 'unavailable' });
      }
    }),
  );

  if (config.METRICS_ENABLED === 'true') {
    app.get(config.METRICS_PATH, (_req, res) => {
      res.type('text/plain; version=0.0.4').send(renderMetrics());
    });
  }

  const publicApiPaths = new Set([
    '/auth/login',
    '/auth/refresh',
    '/auth/logout',
    '/auth/mfa/verify',
    '/auth/mfa/recover',
  ]);
  app.use('/api', (req, res, next) => {
    if (publicApiPaths.has(req.path) || req.path === '/careers' || req.path.startsWith('/careers/')) {
      next();
      return;
    }
    authenticate(req, res, next);
  });

  const passwordChangeExemptPaths = new Set(['/auth/me', '/auth/change-password', '/auth/logout']);
  app.use('/api', (req, _res, next) => {
    if (req.auth?.user.mustChangePassword && !passwordChangeExemptPaths.has(req.path)) {
      next(forbidden('Password change required', ERROR_CODES.PASSWORD_CHANGE_REQUIRED));
      return;
    }
    next();
  });

  const privilegedPermissions = [
    'user.manage', 'role.manage', 'audit.view', 'access.delegate', 'report.export',
    'compensation.manage', 'export.schedule.manage', 'sso.manage',
  ];
  const mfaExemptPaths = new Set([
    '/auth/me',
    '/auth/logout',
    '/auth/change-password',
    '/auth/mfa/setup',
    '/auth/mfa/enable',
    '/auth/mfa/disable',
  ]);
  app.use('/api', (req, _res, next) => {
    const auth = req.auth;
    if (
      config.REQUIRE_MFA_FOR_PRIVILEGED === 'true' &&
      auth &&
      !auth.user.mfaEnabled &&
      !mfaExemptPaths.has(req.path) &&
      privilegedPermissions.some((permission) => auth.permissions.has(permission))
    ) {
      next(forbidden('MFA enrolment is required for privileged accounts', ERROR_CODES.MFA_REQUIRED));
      return;
    }
    next();
  });

  app.use('/api/auth', authRouter);
  app.use('/api/access', accessRouter);
  app.use('/api/org', orgRouter);
  app.use('/api/employees', employeesRouter);
  app.use('/api/change-requests', changeRequestRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/leave', leaveRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/contracts', contractsRouter);
  app.use('/api/onboarding', onboardingRouter);
  app.use('/api/reminders', remindersRouter);
  app.use('/api/delegations', delegationRouter);
  app.use('/api/careers', careersRouter);
  app.use('/api/recruitment', recruitmentRouter);
  app.use('/api/performance', performanceRouter);
  app.use('/api/training', trainingRouter);
  app.use('/api/career', careerRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/compensation', compensationRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/exit', exitRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/succession', successionRouter);
  app.use('/api/policy', policyRouter);
  app.use('/api/exports', exportsRouter);
  app.use('/api/sso', ssoRouter);
  app.use('/api', auditRouter);

  app.use('/api', (_req, _res, next) => next(notFound('Endpoint not found')));
  app.use(errorHandler);
  return app;
}
