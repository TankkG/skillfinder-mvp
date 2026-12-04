import type { Request } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/errors';
import { mapProfessionalVerification } from '../utils/mappers';
import {
  absoluteAssetUrl,
  verificationPhotoPath,
  verificationProofPath,
  verifyAssetToken,
} from '../utils/signedAssets';
import {
  addBusinessPhoto,
  businessPhotoFilePath,
  getOrCreateVerification,
  listVerificationsForAdmin,
  proofFilePath,
  removeBusinessPhoto,
  reviewVerification,
  setProofDocument,
  submitVerification,
} from '../services/professionalVerification';
import { ProfessionalVerification } from '../models';
import { writeAuditLog } from '../utils/audit';

const mapVerification = (req: Request, verification: any) => {
  const id = String(verification._id);
  const keys: string[] = verification.businessPhotoKeys ?? [];
  return mapProfessionalVerification(verification, {
    businessPhotoUrls: keys.map((_key, index) =>
      absoluteAssetUrl(req, verificationPhotoPath(id, index)),
    ),
    proofDocumentUrl: verification.proofDocumentKey
      ? absoluteAssetUrl(req, verificationProofPath(id))
      : null,
  });
};

export const getMyVerificationHandler = asyncHandler(async (req, res) => {
  const verification = await getOrCreateVerification(req.user!.id);
  res.json(mapVerification(req, verification));
});

export const uploadBusinessPhotoHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('No se recibio ninguna imagen.');
  const verification = await addBusinessPhoto(req.user!.id, {
    filename: req.file.filename,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
  });
  res.status(201).json(mapVerification(req, verification));
});

export const removeBusinessPhotoHandler = asyncHandler(async (req, res) => {
  const verification = await removeBusinessPhoto(
    req.user!.id,
    Number(req.params.index),
  );
  res.json(mapVerification(req, verification));
});

export const uploadProofDocumentHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('No se recibio ningun archivo.');
  const verification = await setProofDocument(req.user!.id, {
    filename: req.file.filename,
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
  });
  res.status(201).json(mapVerification(req, verification));
});

export const submitVerificationHandler = asyncHandler(async (req, res) => {
  const verification = await submitVerification(req.user!.id);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'PROFESSIONAL_VERIFICATION_SUBMITTED',
      entityType: 'PROFESSIONAL_VERIFICATION',
      entityId: String(verification._id),
    },
    req,
  );
  res.json(mapVerification(req, verification));
});

export const serveProofDocument = asyncHandler(async (req, res) => {
  const { id } = req.params;
  verifyAssetToken('verification_proof', id, req.query.token as string);
  const verification = await ProfessionalVerification.findById(id).lean();
  if (!verification) {
    throw ApiError.notFound('La verificacion no existe.');
  }
  const filePath = proofFilePath(verification);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${verification.proofDocumentName || 'comprobante'}"`,
  );
  res.sendFile(filePath);
});

export const serveBusinessPhoto = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const index = Number(req.params.index);
  verifyAssetToken(
    'verification_photo',
    `${id}:${index}`,
    req.query.token as string,
  );
  const verification = await ProfessionalVerification.findById(id).lean();
  if (!verification) {
    throw ApiError.notFound('La verificacion no existe.');
  }
  const filePath = businessPhotoFilePath(verification, index);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(filePath);
});

export const listVerificationsAdmin = asyncHandler(async (req, res) => {
  const query = req.query as { status?: string };
  const verifications = await listVerificationsForAdmin({
    status: query.status,
  });
  res.json({
    items: verifications.map((verification) => mapVerification(req, verification)),
  });
});

export const reviewVerificationHandler = asyncHandler(async (req, res) => {
  const body = req.body as {
    status: 'approved' | 'rejected' | 'resubmission_required' | 'in_review';
    reason?: string;
  };
  const verification = await reviewVerification({
    adminId: req.user!.id,
    verificationId: req.params.id,
    status: body.status,
    reason: body.reason,
  });
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'PROFESSIONAL_VERIFICATION_REVIEWED',
      entityType: 'PROFESSIONAL_VERIFICATION',
      entityId: String(verification._id),
      metadata: { status: body.status, reason: body.reason },
    },
    req,
  );
  res.json(mapVerification(req, verification));
});
