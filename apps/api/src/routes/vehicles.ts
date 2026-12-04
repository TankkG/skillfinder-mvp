import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { writeLimiter } from '../middlewares/rateLimit';
import { uploadPrivateImage } from '../services/storage';
import {
  archiveVehicleHandler,
  cancelMaintenanceHandler,
  confirmMaintenanceProposalHandler,
  confirmVehicle3DHandler,
  createMaintenanceHandler,
  createVehicleHandler,
  deleteVehiclePhotoHandler,
  dismissRecommendationHandler,
  getVehicle3DHandler,
  getVehicleHandler,
  identifyVehicleHandler,
  listMaintenanceHandler,
  listRecommendationsHandler,
  listRemindersHandler,
  listVehicles,
  ocrPlateHandler,
  rejectMaintenanceProposalHandler,
  requestVehicle3DHandler,
  serveVehicleMedia,
  serveVehicleModelFile,
  serveVehicleModelPreview,
  setPlateHandler,
  updateMaintenanceHandler,
  updateMileageHandler,
  updateVehicleHandler,
  uploadVehiclePhotoHandler,
} from '../controllers/vehiclesController';
import {
  confirmVehicle3DSchema,
  createVehicleSchema,
  listMaintenanceQuerySchema,
  maintenanceBodySchema,
  maintenanceRecordParamsSchema,
  recommendationParamsSchema,
  rejectProposalSchema,
  requestVehicle3DSchema,
  setPlateSchema,
  updateMaintenanceSchema,
  updateMileageSchema,
  updateVehicleSchema,
  uploadVehiclePhotoSchema,
  vehicleIdParamsSchema,
  vehicleMediaParamsSchema,
} from '../validators/vehicles';

const router = Router();

// Archivos privados servidos con token firmado (sin sesion).
router.get('/media/:mediaId', serveVehicleMedia);
router.get('/:id/3d-model/file', serveVehicleModelFile);
router.get('/:id/3d-model/preview', serveVehicleModelPreview);

router.use(requireAuth, requireRole('CLIENT'));

router.get('/', listVehicles);
router.post(
  '/',
  writeLimiter,
  validate({ body: createVehicleSchema }),
  createVehicleHandler,
);

router.patch(
  '/maintenance/:recordId',
  writeLimiter,
  validate({
    params: maintenanceRecordParamsSchema,
    body: updateMaintenanceSchema,
  }),
  updateMaintenanceHandler,
);
router.delete(
  '/maintenance/:recordId',
  writeLimiter,
  validate({ params: maintenanceRecordParamsSchema }),
  cancelMaintenanceHandler,
);
router.post(
  '/maintenance/:recordId/confirm',
  writeLimiter,
  validate({ params: maintenanceRecordParamsSchema }),
  confirmMaintenanceProposalHandler,
);
router.post(
  '/maintenance/:recordId/reject',
  writeLimiter,
  validate({
    params: maintenanceRecordParamsSchema,
    body: rejectProposalSchema,
  }),
  rejectMaintenanceProposalHandler,
);

router.post(
  '/recommendations/:recommendationId/dismiss',
  writeLimiter,
  validate({ params: recommendationParamsSchema }),
  dismissRecommendationHandler,
);

router.get(
  '/:id',
  validate({ params: vehicleIdParamsSchema }),
  getVehicleHandler,
);
router.patch(
  '/:id',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema, body: updateVehicleSchema }),
  updateVehicleHandler,
);
router.delete(
  '/:id',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema }),
  archiveVehicleHandler,
);
router.patch(
  '/:id/mileage',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema, body: updateMileageSchema }),
  updateMileageHandler,
);
router.post(
  '/:id/plate',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema, body: setPlateSchema }),
  setPlateHandler,
);
router.post(
  '/:id/plate/ocr',
  writeLimiter,
  uploadPrivateImage.single('file'),
  validate({ params: vehicleIdParamsSchema }),
  ocrPlateHandler,
);
router.post(
  '/:id/photos',
  writeLimiter,
  uploadPrivateImage.single('file'),
  validate({
    params: vehicleIdParamsSchema,
    body: uploadVehiclePhotoSchema,
  }),
  uploadVehiclePhotoHandler,
);
router.delete(
  '/media/:mediaId',
  writeLimiter,
  validate({ params: vehicleMediaParamsSchema }),
  deleteVehiclePhotoHandler,
);
router.post(
  '/:id/3d-model',
  writeLimiter,
  validate({
    params: vehicleIdParamsSchema,
    body: requestVehicle3DSchema,
  }),
  requestVehicle3DHandler,
);
router.get(
  '/:id/3d-model',
  validate({ params: vehicleIdParamsSchema }),
  getVehicle3DHandler,
);
router.post(
  '/:id/3d-model/confirm',
  writeLimiter,
  validate({
    params: vehicleIdParamsSchema,
    body: confirmVehicle3DSchema,
  }),
  confirmVehicle3DHandler,
);
router.post(
  '/:id/identify',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema }),
  identifyVehicleHandler,
);

router.get(
  '/:id/maintenance',
  validate({ params: vehicleIdParamsSchema, query: listMaintenanceQuerySchema }),
  listMaintenanceHandler,
);
router.post(
  '/:id/maintenance',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema, body: maintenanceBodySchema }),
  createMaintenanceHandler,
);
router.get(
  '/:id/recommendations',
  validate({ params: vehicleIdParamsSchema }),
  listRecommendationsHandler,
);
router.get(
  '/:id/reminders',
  validate({ params: vehicleIdParamsSchema }),
  listRemindersHandler,
);

export default router;
