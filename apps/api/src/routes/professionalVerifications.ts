import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { writeLimiter } from '../middlewares/rateLimit';
import {
  uploadPrivateDocument,
  uploadPrivateImage,
} from '../services/storage';
import {
  getMyVerificationHandler,
  removeBusinessPhotoHandler,
  serveBusinessPhoto,
  serveProofDocument,
  submitVerificationHandler,
  uploadBusinessPhotoHandler,
  uploadProofDocumentHandler,
} from '../controllers/professionalVerificationController';
import { verificationPhotoParamsSchema } from '../validators/professionalVerification';

const router = Router();

// Archivos privados con token firmado (sin sesion).
router.get('/:id/proof', serveProofDocument);
router.get('/:id/photos/:index', validate({ params: verificationPhotoParamsSchema }), serveBusinessPhoto);

router.use(requireAuth, requireRole('PROFESSIONAL'));

router.get('/me', getMyVerificationHandler);
router.post(
  '/me/photos',
  writeLimiter,
  uploadPrivateImage.single('file'),
  uploadBusinessPhotoHandler,
);
router.delete(
  '/me/photos/:index',
  writeLimiter,
  removeBusinessPhotoHandler,
);
router.post(
  '/me/proof',
  writeLimiter,
  uploadPrivateDocument.single('file'),
  uploadProofDocumentHandler,
);
router.post('/me/submit', writeLimiter, submitVerificationHandler);

export default router;
