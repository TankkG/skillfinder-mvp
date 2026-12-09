import type { Request, Response } from 'express';
import fs from 'node:fs';
import {
  MAINTENANCE_RECOMMENDATION_STATUSES,
  REQUIRED_VEHICLE_PHOTO_VIEWS,
  VEHICLE_3D_STATUSES,
  type MaintenanceReminder,
  type VehiclePhotoView,
} from '@skillfinder/shared';
import {
  MaintenanceRecord,
  MaintenanceRecommendation,
  Vehicle,
  Vehicle3DModel,
} from '../models';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/errors';
import {
  mapMaintenanceRecommendation,
  mapMaintenanceRecord,
  mapMaintenanceReminder,
  mapVehicle,
  mapVehicle3DModel,
  mapVehiclePhoto,
} from '../utils/mappers';
import {
  absoluteAssetUrl,
  vehicleMediaPath,
  vehicleModelPath,
  vehiclePreviewPath,
  verifyAssetToken,
} from '../utils/signedAssets';
import {
  assertUploadedImage,
  removePrivateFile,
  resolvePrivateFile,
} from '../services/storage';
import {
  addVehicleMedia,
  archiveVehicle,
  createVehicle,
  evaluateRecommendation,
  listOwnerVehicles,
  listRecommendations,
  loadOwnedVehicle,
  primaryVehicleMedia,
  removeVehicleMedia,
  requiredViewsComplete,
  setVehiclePlate,
  updateMileage,
  updateVehicle,
  vehicleMediaById,
  vehicleModel3D,
  vehiclePhotoCount,
  vehiclePhotos,
} from '../services/garage';
import {
  cancelOwnerRecord,
  confirmProfessionalProposal,
  createOwnerRecord,
  dismissRecommendation,
  listMaintenanceRecords,
  rejectProfessionalProposal,
  updateOwnerRecord,
} from '../services/maintenance';
import {
  confirmVehicleModelResult,
  getOrCreateVehicleModel,
  requestVehicleModel,
  syncVehicleModel,
} from '../services/vehicle3D';
import { identifyVehicleFromPhotos } from '../services/vehicleIdentification';
import { readPlateFromImage } from '../services/plateOcr';
import { tintGlbWithVehicleColor } from '../services/glbColor';
import { writeAuditLog } from '../utils/audit';

const photoUrl = (req: Request, mediaId: string): string =>
  absoluteAssetUrl(req, vehicleMediaPath(mediaId));

const modelDto = (req: Request, model: any) => {
  const vehicleId = String(model.vehicleId?._id ?? model.vehicleId);
  const hasLocalModel = Boolean(model.modelStorageKey);
  const hasLocalPreview = Boolean(model.previewStorageKey);
  return mapVehicle3DModel(model, {
    modelUrl:
      hasLocalModel && model.status === VEHICLE_3D_STATUSES.READY
        ? absoluteAssetUrl(req, vehicleModelPath(vehicleId))
        : model.externalModelUrl ?? null,
    previewUrl: hasLocalPreview
      ? absoluteAssetUrl(req, vehiclePreviewPath(vehicleId))
      : model.externalPreviewUrl ?? null,
  });
};

const nextReminderFor = async (
  vehicleId: string,
  currentMileage?: number | null,
): Promise<MaintenanceReminder | null> => {
  const recommendations = await listRecommendations(vehicleId);
  if (recommendations.length === 0) return null;
  const priority: Record<string, number> = {
    overdue: 4,
    due: 3,
    upcoming: 2,
    unknown: 1,
  };
  const evaluated = recommendations.map((recommendation) => {
    const evaluation = evaluateRecommendation(recommendation, currentMileage);
    return { recommendation, evaluation };
  });
  evaluated.sort(
    (a, b) =>
      (priority[b.evaluation.status] ?? 0) -
        (priority[a.evaluation.status] ?? 0) ||
      (a.evaluation.remainingKm ?? Number.MAX_SAFE_INTEGER) -
        (b.evaluation.remainingKm ?? Number.MAX_SAFE_INTEGER),
  );
  const top = evaluated[0];
  const record = top.recommendation.maintenanceRecordId
    ? await MaintenanceRecord.findById(
        top.recommendation.maintenanceRecordId,
      ).lean()
    : null;
  return mapMaintenanceReminder(
    record,
    top.recommendation,
    top.evaluation.status,
    top.evaluation.remainingKm,
    top.evaluation.remainingDays,
  );
};

const buildVehicleDto = async (req: Request, vehicle: any) => {
  const photos = await vehiclePhotos(String(vehicle._id));
  const count = await vehiclePhotoCount(String(vehicle._id));
  const primary =
    photos.find((photo) => photo.isPrimary) ?? (await primaryVehicleMedia(String(vehicle._id)));
  const model = await vehicleModel3D(String(vehicle._id));
  return mapVehicle(vehicle, {
    photos: photos.map((photo) =>
      mapVehiclePhoto(photo, photoUrl(req, String(photo._id))),
    ),
    primaryPhotoUrl: primary ? photoUrl(req, String(primary._id)) : null,
    photoCount: count,
    requiredViewsComplete: requiredViewsComplete(photos),
    model3d: model ? modelDto(req, model) : null,
    nextReminder: await nextReminderFor(
      String(vehicle._id),
      vehicle.currentMileage ?? null,
    ),
  });
};

export const listVehicles = asyncHandler(async (req, res) => {
  const vehicles = await listOwnerVehicles(req.user!.id);
  const items = await Promise.all(
    vehicles.map((vehicle) => buildVehicleDto(req, vehicle)),
  );
  res.json({ items });
});

export const getVehicleHandler = asyncHandler(async (req, res) => {
  const vehicle = await loadOwnedVehicle(req.user!.id, req.params.id);
  res.json(await buildVehicleDto(req, vehicle));
});

export const createVehicleHandler = asyncHandler(async (req, res) => {
  const vehicle = await createVehicle(req.user!.id, req.body);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'VEHICLE_CREATED',
      entityType: 'VEHICLE',
      entityId: String(vehicle._id),
    },
    req,
  );
  res.status(201).json(await buildVehicleDto(req, vehicle));
});

export const updateVehicleHandler = asyncHandler(async (req, res) => {
  const vehicle = await updateVehicle(req.user!.id, req.params.id, req.body);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'VEHICLE_UPDATED',
      entityType: 'VEHICLE',
      entityId: String(vehicle._id),
      metadata: { fields: Object.keys(req.body as Record<string, unknown>) },
    },
    req,
  );
  res.json(await buildVehicleDto(req, vehicle));
});

export const updateMileageHandler = asyncHandler(async (req, res) => {
  const body = req.body as { mileage: number; allowLowerMileage?: boolean };
  const vehicle = await updateMileage(
    req.user!.id,
    req.params.id,
    body.mileage,
    Boolean(body.allowLowerMileage),
  );
  res.json(await buildVehicleDto(req, vehicle));
});

export const setPlateHandler = asyncHandler(async (req, res) => {
  const body = req.body as { plate: string; visibleInPublic?: boolean };
  const vehicle = await setVehiclePlate({
    ownerId: req.user!.id,
    vehicleId: req.params.id,
    plate: body.plate,
    visibleInPublic: Boolean(body.visibleInPublic),
  });
  res.json(await buildVehicleDto(req, vehicle));
});

export const archiveVehicleHandler = asyncHandler(async (req, res) => {
  const vehicle = await archiveVehicle(req.user!.id, req.params.id);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'VEHICLE_ARCHIVED',
      entityType: 'VEHICLE',
      entityId: String(vehicle._id),
    },
    req,
  );
  res.json(await buildVehicleDto(req, vehicle));
});

export const uploadVehiclePhotoHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('No se recibio ninguna imagen.');
  await assertUploadedImage(req.file);
  const body = req.body as {
    view: VehiclePhotoView;
    purpose?: 'vehicle' | 'plate' | 'maintenance';
  };
  try {
    const media = await addVehicleMedia({
      ownerId: req.user!.id,
      vehicleId: req.params.id,
      view: body.view,
      purpose: body.purpose ?? 'vehicle',
      storageKey: req.file.filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
    });
    res.status(201).json(mapVehiclePhoto(media, photoUrl(req, String(media._id))));
  } catch (error) {
    await removePrivateFile(req.file.filename);
    throw error;
  }
});

export const ocrPlateHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('No se recibio ninguna imagen.');
  await assertUploadedImage(req.file);

  let media;
  try {
    media = await addVehicleMedia({
      ownerId: req.user!.id,
      vehicleId: req.params.id,
      view: 'plate',
      purpose: 'plate',
      storageKey: req.file.filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
    });
  } catch (error) {
    await removePrivateFile(req.file.filename);
    throw error;
  }

  const result = await readPlateFromImage({
    path: req.file.path,
    mimetype: req.file.mimetype,
  });

  res.json({
    ...result,
    photo: mapVehiclePhoto(media, photoUrl(req, String(media._id))),
  });
});

export const deleteVehiclePhotoHandler = asyncHandler(async (req, res) => {
  await removeVehicleMedia(req.user!.id, req.params.mediaId);
  res.status(204).send();
});

export const serveVehicleMedia = asyncHandler(async (req, res) => {
  const { mediaId } = req.params;
  verifyAssetToken('vehicle_media', mediaId, req.query.token as string);
  const media = await vehicleMediaById(mediaId);
  if (!media) throw ApiError.notFound('La fotografia no existe.');
  const filePath = resolvePrivateFile(media.storageKey);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Content-Type', media.mimeType || 'application/octet-stream');
  res.sendFile(filePath);
});

export const requestVehicle3DHandler = asyncHandler(async (req, res) => {
  const body = req.body as { consent: boolean };
  const model = await requestVehicleModel(req.user!.id, req.params.id, {
    consentAccepted: body.consent === true,
  });
  if (!model) {
    throw ApiError.internal(
      'No se pudo registrar la solicitud de reconstruccion 3D.',
    );
  }
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'VEHICLE_3D_REQUESTED',
      entityType: 'VEHICLE_3D_MODEL',
      entityId: String(model._id),
      metadata: {
        vehicleId: req.params.id,
        providerConfigured: Boolean(model.providerConfigured),
        attemptCount: model.attemptCount ?? 0,
        status: model.status,
      },
    },
    req,
  );
  res.status(model.status === VEHICLE_3D_STATUSES.PROCESSING ? 202 : 200).json(
    modelDto(req, model),
  );
});

export const confirmVehicle3DHandler = asyncHandler(async (req, res) => {
  const body = req.body as {
    decision: 'confirmed' | 'rejected';
    note?: string;
  };
  const model = await confirmVehicleModelResult({
    ownerId: req.user!.id,
    vehicleId: req.params.id,
    decision: body.decision,
    note: body.note,
  });
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action:
        body.decision === 'confirmed'
          ? 'VEHICLE_3D_OWNER_CONFIRMED'
          : 'VEHICLE_3D_OWNER_REJECTED',
      entityType: 'VEHICLE_3D_MODEL',
      entityId: String(model._id),
      metadata: { vehicleId: req.params.id, note: body.note ?? null },
    },
    req,
  );
  res.json(modelDto(req, model));
});

export const getVehicle3DHandler = asyncHandler(async (req, res) => {
  await loadOwnedVehicle(req.user!.id, req.params.id);
  let model = await getOrCreateVehicleModel(req.params.id);
  model = (await syncVehicleModel(req.params.id)) ?? model;
  res.json(modelDto(req, model));
});

const serveModelAsset = async (
  req: Request,
  res: Response,
  vehicleId: string,
  kind: 'vehicle_model' | 'vehicle_preview',
) => {
  verifyAssetToken(kind, vehicleId, req.query.token as string);
  const model = await Vehicle3DModel.findOne({ vehicleId });
  if (!model) throw ApiError.notFound('El modelo 3D no existe.');
  const external =
    kind === 'vehicle_model' ? model.externalModelUrl : model.externalPreviewUrl;
  const key =
    kind === 'vehicle_model' ? model.modelStorageKey : model.previewStorageKey;
  if (key) {
    const filePath = resolvePrivateFile(key);
    if (kind === 'vehicle_model') {
      const vehicle = await Vehicle.findById(vehicleId).select('color').lean();
      const stored = await fs.promises.readFile(filePath);
      const tinted = tintGlbWithVehicleColor(stored, vehicle?.color ?? null);
      const isGlb = key.toLowerCase().endsWith('.glb');
      res.type(isGlb ? 'model/gltf-binary' : 'model/gltf+json');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(tinted);
      return;
    }
    res.sendFile(filePath);
    return;
  }
  if (external && /^https?:\/\//i.test(external)) {
    res.redirect(external);
    return;
  }
  throw ApiError.notFound('El archivo del modelo 3D aun no esta disponible.');
};

export const serveVehicleModelFile = asyncHandler(async (req, res) => {
  await serveModelAsset(req, res, req.params.id, 'vehicle_model');
});

export const serveVehicleModelPreview = asyncHandler(async (req, res) => {
  await serveModelAsset(req, res, req.params.id, 'vehicle_preview');
});

export const identifyVehicleHandler = asyncHandler(async (req, res) => {
  const suggestion = await identifyVehicleFromPhotos(
    req.user!.id,
    req.params.id,
  );
  res.json(suggestion);
});

export const listMaintenanceHandler = asyncHandler(async (req, res) => {
  const vehicle = await loadOwnedVehicle(req.user!.id, req.params.id);
  const includePending =
    (req.query as { includePending?: string }).includePending === 'true';
  const records = await listMaintenanceRecords(String(vehicle._id), {
    includePending,
  });
  const recommendations = await MaintenanceRecommendation.find({
    vehicleId: vehicle._id,
  }).lean();
  const byRecord = new Map(
    recommendations
      .filter((recommendation) => recommendation.maintenanceRecordId)
      .map((recommendation) => [
        String(recommendation.maintenanceRecordId),
        recommendation,
      ]),
  );
  res.json({
    items: records.map((record) => {
      const recommendation = byRecord.get(String(record._id));
      return mapMaintenanceRecord(record, {
        recommendation: recommendation
          ? mapMaintenanceRecommendation(
              recommendation,
              evaluateRecommendation(
                recommendation,
                vehicle.currentMileage ?? null,
              ).remainingKm,
            )
          : null,
      });
    }),
  });
});

export const createMaintenanceHandler = asyncHandler(async (req, res) => {
  const result = await createOwnerRecord(req.user!.id, req.params.id, req.body);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'MAINTENANCE_RECORD_CREATED',
      entityType: 'MAINTENANCE_RECORD',
      entityId: String(result.record._id),
      metadata: { source: 'owner' },
    },
    req,
  );
  res.status(201).json({
    record: mapMaintenanceRecord(result.record, {
      recommendation: result.recommendation
        ? mapMaintenanceRecommendation(result.recommendation)
        : null,
    }),
  });
});

export const updateMaintenanceHandler = asyncHandler(async (req, res) => {
  const result = await updateOwnerRecord(
    req.user!.id,
    req.params.recordId,
    req.body,
  );
  res.json({
    record: mapMaintenanceRecord(result.record, {
      recommendation: result.recommendation
        ? mapMaintenanceRecommendation(result.recommendation)
        : null,
    }),
  });
});

export const cancelMaintenanceHandler = asyncHandler(async (req, res) => {
  const record = await cancelOwnerRecord(req.user!.id, req.params.recordId);
  res.json(mapMaintenanceRecord(record));
});

export const listRecommendationsHandler = asyncHandler(async (req, res) => {
  const vehicle = await loadOwnedVehicle(req.user!.id, req.params.id);
  const recommendations = await listRecommendations(String(vehicle._id));
  res.json({
    items: recommendations.map((recommendation) => {
      const evaluation = evaluateRecommendation(
        recommendation,
        vehicle.currentMileage ?? null,
      );
      return {
        ...mapMaintenanceRecommendation(
          recommendation,
          evaluation.remainingKm,
        ),
        remainingDays: evaluation.remainingDays,
      };
    }),
  });
});

export const dismissRecommendationHandler = asyncHandler(async (req, res) => {
  const recommendation = await dismissRecommendation(
    req.user!.id,
    req.params.recommendationId,
  );
  res.json(mapMaintenanceRecommendation(recommendation));
});

export const listRemindersHandler = asyncHandler(async (req, res) => {
  const vehicle = await loadOwnedVehicle(req.user!.id, req.params.id);
  const recommendations = await listRecommendations(String(vehicle._id));
  const items = recommendations.map((recommendation) => {
    const evaluation = evaluateRecommendation(
      recommendation,
      vehicle.currentMileage ?? null,
    );
    return mapMaintenanceReminder(
      null,
      recommendation,
      evaluation.status,
      evaluation.remainingKm,
      evaluation.remainingDays,
    );
  });
  const priority: Record<string, number> = {
    overdue: 4,
    due: 3,
    upcoming: 2,
    unknown: 1,
    dismissed: 0,
  };
  items.sort(
    (a, b) => (priority[b.status] ?? 0) - (priority[a.status] ?? 0),
  );
  res.json({
    items,
    requiredViews: REQUIRED_VEHICLE_PHOTO_VIEWS,
    requiredViewsComplete: requiredViewsComplete(
      await vehiclePhotos(String(vehicle._id)),
    ),
    hasRecommendations: items.length > 0,
    status: MAINTENANCE_RECOMMENDATION_STATUSES,
  });
});

export const confirmMaintenanceProposalHandler = asyncHandler(
  async (req, res) => {
    const result = await confirmProfessionalProposal(
      req.user!.id,
      req.params.recordId,
    );
    await writeAuditLog(
      {
        actorId: req.user!.id,
        action: 'MAINTENANCE_PROPOSAL_CONFIRMED',
        entityType: 'MAINTENANCE_RECORD',
        entityId: String(result.record._id),
      },
      req,
    );
    res.json({
      record: mapMaintenanceRecord(result.record, {
        recommendation: result.recommendation
          ? mapMaintenanceRecommendation(result.recommendation)
          : null,
      }),
    });
  },
);

export const rejectMaintenanceProposalHandler = asyncHandler(
  async (req, res) => {
    const body = req.body as { reason?: string };
    const record = await rejectProfessionalProposal(
      req.user!.id,
      req.params.recordId,
      body.reason,
    );
    await writeAuditLog(
      {
        actorId: req.user!.id,
        action: 'MAINTENANCE_PROPOSAL_REJECTED',
        entityType: 'MAINTENANCE_RECORD',
        entityId: String(record._id),
        metadata: { reason: body.reason },
      },
      req,
    );
    res.json(mapMaintenanceRecord(record));
  },
);
