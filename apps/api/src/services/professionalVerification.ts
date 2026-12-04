import mongoose, { Types } from 'mongoose';
import {
  PROFESSIONAL_VERIFICATION_STATUSES,
  VERIFICATION_STATUSES,
  type ProfessionalVerificationStatus,
} from '@skillfinder/shared';
import {
  ProfessionalProfile,
  ProfessionalVerification,
  User,
} from '../models';
import { ApiError } from '../utils/errors';
import { notifyUser } from './notifications';
import { resolvePrivateFile } from './storage';

const MAX_BUSINESS_PHOTOS = 6;

export interface UploadedFileInfo {
  filename: string;
  originalname: string;
  mimetype: string;
  size: number;
}

const assertObjectId = (id: string, label: string): void => {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest(`Identificador de ${label} invalido.`);
  }
};

export const getVerification = async (professionalId: string) =>
  ProfessionalVerification.findOne({ professionalId }).lean();

export const getOrCreateVerification = async (professionalId: string) => {
  const existing = await ProfessionalVerification.findOne({ professionalId });
  if (existing) return existing;
  return ProfessionalVerification.create({
    professionalId,
    status: PROFESSIONAL_VERIFICATION_STATUSES.NOT_SUBMITTED,
  });
};

const resetToDraft = (verification: {
  status: ProfessionalVerificationStatus;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: Types.ObjectId | null;
  rejectionReason: string | null;
}) => {
  if (
    verification.status === PROFESSIONAL_VERIFICATION_STATUSES.APPROVED ||
    verification.status === PROFESSIONAL_VERIFICATION_STATUSES.REJECTED ||
    verification.status === PROFESSIONAL_VERIFICATION_STATUSES.RESUBMISSION_REQUIRED
  ) {
    verification.status = PROFESSIONAL_VERIFICATION_STATUSES.NOT_SUBMITTED;
    verification.submittedAt = null;
    verification.reviewedAt = null;
    verification.reviewedBy = null;
    verification.rejectionReason = null;
  }
};

export const addBusinessPhoto = async (
  professionalId: string,
  file: UploadedFileInfo,
) => {
  const verification = await getOrCreateVerification(professionalId);
  if (verification.businessPhotoKeys.length >= MAX_BUSINESS_PHOTOS) {
    throw ApiError.unprocessable(
      `Puedes adjuntar hasta ${MAX_BUSINESS_PHOTOS} fotografias del negocio.`,
    );
  }
  resetToDraft(verification as never);
  verification.businessPhotoKeys.push(file.filename);
  await verification.save();
  return verification;
};

export const removeBusinessPhoto = async (
  professionalId: string,
  index: number,
) => {
  const verification = await getOrCreateVerification(professionalId);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= verification.businessPhotoKeys.length
  ) {
    throw ApiError.badRequest('La fotografia indicada no existe.');
  }
  resetToDraft(verification as never);
  verification.businessPhotoKeys.splice(index, 1);
  await verification.save();
  return verification;
};

export const setProofDocument = async (
  professionalId: string,
  file: UploadedFileInfo,
) => {
  const verification = await getOrCreateVerification(professionalId);
  resetToDraft(verification as never);
  verification.proofDocumentKey = file.filename;
  verification.proofDocumentName = file.originalname;
  verification.proofDocumentMimeType = file.mimetype;
  verification.proofDocumentSize = file.size;
  await verification.save();
  return verification;
};

const notifyAdmins = async (input: {
  title: string;
  message: string;
  entityId: string;
}) => {
  const admins = await User.find({ role: 'ADMIN', status: 'ACTIVE' })
    .select('_id')
    .lean();
  await Promise.all(
    admins.map((admin) =>
      notifyUser({
        userId: admin._id,
        type: 'PROFESSIONAL_VERIFICATION_SUBMITTED',
        title: input.title,
        message: input.message,
        entityType: 'PROFESSIONAL_VERIFICATION',
        entityId: input.entityId,
      }),
    ),
  );
};

export const submitVerification = async (professionalId: string) => {
  const verification = await getOrCreateVerification(professionalId);
  if (verification.businessPhotoKeys.length < 1) {
    throw ApiError.unprocessable(
      'Adjunta al menos una fotografia del negocio antes de enviar.',
    );
  }
  if (!verification.proofDocumentKey) {
    throw ApiError.unprocessable(
      'Adjunta un comprobante o documento del negocio antes de enviar.',
    );
  }
  if (
    verification.status === PROFESSIONAL_VERIFICATION_STATUSES.PENDING ||
    verification.status === PROFESSIONAL_VERIFICATION_STATUSES.IN_REVIEW
  ) {
    throw ApiError.conflict('La verificacion ya esta en revision.');
  }
  if (verification.status === PROFESSIONAL_VERIFICATION_STATUSES.APPROVED) {
    throw ApiError.conflict('La verificacion ya fue aprobada.');
  }

  verification.status = PROFESSIONAL_VERIFICATION_STATUSES.PENDING;
  verification.submittedAt = new Date();
  verification.rejectionReason = null;
  await verification.save();

  await notifyAdmins({
    title: 'Nueva verificacion de negocio',
    message:
      'Un profesional envio fotografias y comprobante de negocio para revision.',
    entityId: String(verification._id),
  });

  return verification;
};

export const listVerificationsForAdmin = async (filter: {
  status?: string;
}) => {
  const query: Record<string, unknown> = {};
  if (filter.status) query.status = filter.status;
  return ProfessionalVerification.find(query)
    .sort({ submittedAt: -1, createdAt: -1 })
    .limit(200)
    .lean();
};

export const reviewVerification = async (input: {
  adminId: string;
  verificationId: string;
  status:
    | 'approved'
    | 'rejected'
    | 'resubmission_required'
    | 'in_review';
  reason?: string;
}) => {
  assertObjectId(input.verificationId, 'verificacion');
  const verification = await ProfessionalVerification.findById(
    input.verificationId,
  );
  if (!verification) {
    throw ApiError.notFound('La verificacion no existe.');
  }

  verification.status = input.status;
  verification.reviewedBy = new Types.ObjectId(input.adminId);
  verification.reviewedAt = new Date();
  verification.rejectionReason =
    input.status === 'approved'
      ? null
      : input.reason?.trim().slice(0, 1000) ?? null;
  await verification.save();

  if (input.status !== 'in_review') {
    const profile = await ProfessionalProfile.findOne({
      userId: verification.professionalId,
    });
    if (profile) {
      if (input.status === 'approved') {
        profile.verificationStatus = VERIFICATION_STATUSES.APPROVED;
        profile.isVisible = true;
        profile.approvedAt = new Date();
        profile.verificationNotes = '';
      } else if (input.status === 'rejected') {
        profile.verificationStatus = VERIFICATION_STATUSES.REJECTED;
        profile.isVisible = false;
        profile.verificationNotes =
          input.reason ?? 'Verificacion de negocio rechazada.';
      } else {
        profile.verificationStatus = VERIFICATION_STATUSES.REQUIRES_CORRECTION;
        profile.isVisible = false;
        profile.verificationNotes =
          input.reason ?? 'Se requiere nueva documentacion del negocio.';
      }
      await profile.save();
    }
  }

  const messages: Record<string, string> = {
    approved:
      'Tu verificacion de negocio fue aprobada. Tu perfil ya puede ser visible.',
    rejected:
      'Tu verificacion de negocio fue rechazada. Revisa el motivo y vuelve a enviar.',
    resubmission_required:
      'Necesitamos nueva documentacion de tu negocio para continuar la verificacion.',
    in_review: 'Tu verificacion de negocio esta en revision.',
  };

  await notifyUser({
    userId: verification.professionalId,
    type: `PROFESSIONAL_VERIFICATION_${input.status.toUpperCase()}`,
    title: 'Estado de verificacion de negocio',
    message: `${messages[input.status]} ${input.reason ?? ''}`.trim(),
    entityType: 'PROFESSIONAL_VERIFICATION',
    entityId: String(verification._id),
  });

  return verification;
};

export const proofFilePath = (verification: {
  proofDocumentKey?: string | null;
}): string => {
  if (!verification.proofDocumentKey) {
    throw ApiError.notFound('La verificacion no tiene comprobante.');
  }
  return resolvePrivateFile(verification.proofDocumentKey);
};

export const businessPhotoFilePath = (
  verification: { businessPhotoKeys?: string[] },
  index: number,
): string => {
  const key = verification.businessPhotoKeys?.[index];
  if (!key) throw ApiError.notFound('La fotografia no existe.');
  return resolvePrivateFile(key);
};

export const MAX_VERIFICATION_BUSINESS_PHOTOS = MAX_BUSINESS_PHOTOS;
