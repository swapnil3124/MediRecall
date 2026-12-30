import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  adminLogin,
  adminLogout,
  approveAlertRecord,
  getAdminDashboardStats,
  importAlertRecords,
  listAdminReviews,
  listAdminSources,
  listAuditLogs,
  listDatasetVersions,
  publishDatasetVersion,
  updateAlertRecord,
} from '../controllers/adminController';
import {
  downloadDatasetBundle,
  getDatasetManifest,
  getHealth,
  getLatestDataset,
  getPublicAlertById,
  listPublicAlerts,
  listPublicSources,
} from '../controllers/publicController';
import { asyncHandler } from '../middleware/asyncHandler';
import { requireAdminAuth, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  approveAlertSchema,
  importRecordsSchema,
  loginSchema,
  publicAlertsQuerySchema,
  publishDatasetSchema,
  updateAlertSchema,
} from '../validators/schemas';

export const v1Router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// Public health & dataset endpoints (no user login required for offline medicine verification)
v1Router.get('/health', asyncHandler(getHealth));
v1Router.get('/alerts', validateQuery(publicAlertsQuerySchema), asyncHandler(listPublicAlerts));
v1Router.get('/alerts/:id', asyncHandler(getPublicAlertById));
v1Router.get('/sources', asyncHandler(listPublicSources));
v1Router.get('/datasets/latest', asyncHandler(getLatestDataset));
v1Router.get('/datasets/:version/manifest', asyncHandler(getDatasetManifest));
v1Router.get('/datasets/:version/download', asyncHandler(downloadDatasetBundle));

// Admin authentication
v1Router.post('/admin/login', authLimiter, validateBody(loginSchema), asyncHandler(adminLogin));
v1Router.post('/admin/logout', requireAdminAuth, asyncHandler(adminLogout));

// Protected administrator routes
v1Router.get('/admin/stats', requireAdminAuth, asyncHandler(getAdminDashboardStats));
v1Router.get('/admin/sources', requireAdminAuth, asyncHandler(listAdminSources));
v1Router.get('/admin/reviews', requireAdminAuth, asyncHandler(listAdminReviews));
v1Router.post(
  '/admin/import',
  requireAdminAuth,
  requireRole('ADMIN', 'REVIEWER'),
  validateBody(importRecordsSchema),
  asyncHandler(importAlertRecords)
);
v1Router.patch(
  '/admin/alerts/:id',
  requireAdminAuth,
  requireRole('ADMIN', 'REVIEWER'),
  validateBody(updateAlertSchema),
  asyncHandler(updateAlertRecord)
);
v1Router.post(
  '/admin/alerts/:id/approve',
  requireAdminAuth,
  requireRole('ADMIN', 'REVIEWER'),
  validateBody(approveAlertSchema),
  asyncHandler(approveAlertRecord)
);
v1Router.get('/admin/datasets', requireAdminAuth, asyncHandler(listDatasetVersions));
v1Router.post(
  '/admin/datasets/publish',
  requireAdminAuth,
  requireRole('ADMIN'),
  validateBody(publishDatasetSchema),
  asyncHandler(publishDatasetVersion)
);
v1Router.get('/admin/audit-logs', requireAdminAuth, asyncHandler(listAuditLogs));
