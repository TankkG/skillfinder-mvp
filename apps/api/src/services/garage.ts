import mongoose, { Types } from 'mongoose';
import { DateTime } from 'luxon';
import {
  MAINTENANCE_RECOMMENDATION_STATUSES,
  REQUIRED_VEHICLE_PHOTO_VIEWS,
  VEHICLE_PHOTO_VIEWS,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  type MaintenanceRecommendationStatus,
  type VehiclePhotoView,
  type VehicleStatus,
  type VehicleType,
} from '@skillfinder/shared';
import {
  MaintenanceRecommendation,
  Vehicle,
  Vehicle3DModel,
  VehicleMedia,
} from '../models';
import { ApiError } from '../utils/errors';
import { env } from '../config/env';

export interface VehicleInput {
  type: VehicleType;
  make: string;
  model: string;
  year?: number | null;
  variant?: string | null;
  color?: string | null;
  plate?: string | null;
  currentMileage?: number | null;
  mileageUnit?: string;
  fuelType?: string | null;
  engine?: string | null;
  displacementCc?: number | null;
  vin?: string | null;
}

export interface ReminderEvaluation {
  status: MaintenanceRecommendationStatus;
  remainingKm: number | null;
  remainingDays: number | null;
}

const assertObjectId = (id: string, label: string): void => {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest(`Identificador de ${label} invalido.`);
  }
};

export const loadOwnedVehicle = async (ownerId: string, vehicleId: string) => {
  assertObjectId(vehicleId, 'vehiculo');
  const vehicle = await Vehicle.findById(vehicleId);
  if (!vehicle) throw ApiError.notFound('El vehiculo no existe.');
  if (String(vehicle.ownerId) !== ownerId) {
    throw ApiError.forbidden('Este vehiculo no pertenece a tu cuenta.');
  }
  return vehicle;
};

export const listOwnerVehicles = async (ownerId: string) =>
  Vehicle.find({ ownerId })
    .sort({ status: 1, createdAt: -1 })
    .limit(100)
    .lean();

export const createVehicle = async (ownerId: string, input: VehicleInput) => {
  if (!Object.values(VEHICLE_TYPES).includes(input.type)) {
    throw ApiError.badRequest('Tipo de vehiculo no permitido.');
  }
  const vehicle = await Vehicle.create({
    ownerId: new Types.ObjectId(ownerId),
    type: input.type,
    make: input.make.trim(),
    model: input.model.trim(),
    year: input.year ?? null,
    variant: input.variant ?? null,
    color: input.color ?? null,
    plate: input.plate ? input.plate.trim().toUpperCase() : null,
    plateConfirmedAt: input.plate ? new Date() : null,
    currentMileage: input.currentMileage ?? null,
    mileageUnit: input.mileageUnit ?? 'km',
    fuelType: input.fuelType ?? null,
    engine: input.engine ?? null,
    displacementCc: input.displacementCc ?? null,
    vin: input.vin ?? null,
    status: VEHICLE_STATUSES.ACTIVE,
  });
  return vehicle;
};

const editableFields = [
  'make',
  'model',
  'year',
  'variant',
  'color',
  'fuelType',
  'engine',
  'displacementCc',
  'vin',
  'mileageUnit',
] as const;

export const updateVehicle = async (
  ownerId: string,
  vehicleId: string,
  patch: Partial<VehicleInput> & { status?: VehicleStatus },
) => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  editableFields.forEach((field) => {
    if (patch[field] !== undefined) {
      (vehicle as unknown as Record<string, unknown>)[field] = patch[field];
    }
  });
  if (patch.type) vehicle.type = patch.type;
  if (patch.status) vehicle.status = patch.status;
  if (patch.currentMileage !== undefined) {
    vehicle.currentMileage = patch.currentMileage ?? null;
  }
  if (patch.plate !== undefined) {
    vehicle.plate = patch.plate ? patch.plate.trim().toUpperCase() : null;
    vehicle.plateConfirmedAt = patch.plate ? new Date() : null;
  }
  await vehicle.save();
  return vehicle;
};

export const updateMileage = async (
  ownerId: string,
  vehicleId: string,
  mileage: number,
  allowLowerMileage = false,
) => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  if (
    !allowLowerMileage &&
    vehicle.currentMileage !== null &&
    vehicle.currentMileage !== undefined &&
    mileage < vehicle.currentMileage
  ) {
    throw ApiError.conflict(
      `El kilometraje informado (${mileage}) es menor al registrado (${vehicle.currentMileage}). Confirma explicitamente si deseas corregirlo.`,
    );
  }
  vehicle.currentMileage = mileage;
  await vehicle.save();
  return vehicle;
};

export const archiveVehicle = async (ownerId: string, vehicleId: string) => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  vehicle.status = VEHICLE_STATUSES.ARCHIVED;
  await vehicle.save();
  return vehicle;
};

export const addVehicleMedia = async (input: {
  ownerId: string;
  vehicleId: string;
  view: VehiclePhotoView;
  purpose: 'vehicle' | 'plate' | 'maintenance';
  storageKey: string;
  originalName?: string;
  mimeType?: string;
  size?: number;
}) => {
  const vehicle = await loadOwnedVehicle(input.ownerId, input.vehicleId);
  if (!Object.values(VEHICLE_PHOTO_VIEWS).includes(input.view)) {
    throw ApiError.badRequest('Vista de fotografia no permitida.');
  }
  const count = await VehicleMedia.countDocuments({
    vehicleId: vehicle._id,
    purpose: input.purpose,
  });
  if (count >= env.MAX_VEHICLE_PHOTOS) {
    throw ApiError.unprocessable(
      `Se alcanzo el limite de ${env.MAX_VEHICLE_PHOTOS} fotografias por vehiculo.`,
    );
  }
  const isPrimary =
    input.purpose === 'vehicle' &&
    (await VehicleMedia.countDocuments({
      vehicleId: vehicle._id,
      purpose: 'vehicle',
      isPrimary: true,
    })) === 0;

  const media = await VehicleMedia.create({
    vehicleId: vehicle._id,
    ownerId: new Types.ObjectId(input.ownerId),
    view: input.view,
    purpose: input.purpose,
    storageKey: input.storageKey,
    originalName: input.originalName ?? '',
    mimeType: input.mimeType ?? '',
    size: input.size ?? 0,
    isPrimary,
  });
  return media;
};

export const removeVehicleMedia = async (ownerId: string, mediaId: string) => {
  assertObjectId(mediaId, 'fotografia');
  const media = await VehicleMedia.findById(mediaId);
  if (!media) throw ApiError.notFound('La fotografia no existe.');
  if (String(media.ownerId) !== ownerId) {
    throw ApiError.forbidden('La fotografia no pertenece a tu cuenta.');
  }
  const vehicleId = media.vehicleId;
  await media.deleteOne();
  if (media.isPrimary) {
    const next = await VehicleMedia.findOne({
      vehicleId,
      purpose: 'vehicle',
    }).sort({ createdAt: 1 });
    if (next) {
      next.isPrimary = true;
      await next.save();
    }
  }
};

export const setVehiclePlate = async (input: {
  ownerId: string;
  vehicleId: string;
  plate: string;
  visibleInPublic: boolean;
}) => {
  const vehicle = await loadOwnedVehicle(input.ownerId, input.vehicleId);
  const plate = input.plate.trim().toUpperCase();
  if (plate.length < 3) {
    throw ApiError.badRequest('La placa debe tener al menos 3 caracteres.');
  }
  vehicle.plate = plate;
  vehicle.plateConfirmedAt = new Date();
  vehicle.plateVisibleInPublic = input.visibleInPublic;
  await vehicle.save();
  return vehicle;
};

export const setIdentificationSuggestion = async (
  ownerId: string,
  vehicleId: string,
  suggestion: unknown,
) => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  vehicle.identificationSuggestion = suggestion as never;
  await vehicle.save();
  return vehicle;
};

export const vehiclePhotos = async (vehicleId: string) =>
  VehicleMedia.find({ vehicleId, purpose: 'vehicle' })
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();

export const vehiclePhotoCount = async (vehicleId: string) =>
  VehicleMedia.countDocuments({ vehicleId, purpose: 'vehicle' });

export const primaryVehicleMedia = async (vehicleId: string) =>
  VehicleMedia.findOne({ vehicleId, purpose: 'vehicle' })
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();

export const vehicleModel3D = async (vehicleId: string) =>
  Vehicle3DModel.findOne({ vehicleId }).lean();

export const vehicleMediaById = async (mediaId: string) => {
  assertObjectId(mediaId, 'fotografia');
  return VehicleMedia.findById(mediaId).lean();
};

export const requiredViewsComplete = (photos: Array<{ view: string }>): boolean =>
  REQUIRED_VEHICLE_PHOTO_VIEWS.every((view) =>
    photos.some((photo) => photo.view === view),
  );

export const evaluateRecommendation = (
  recommendation: {
    targetDate?: Date | string | null;
    targetMileage?: number | null;
    status?: string;
  },
  currentMileage?: number | null,
): ReminderEvaluation => {
  if (recommendation.status === MAINTENANCE_RECOMMENDATION_STATUSES.DISMISSED) {
    return {
      status: MAINTENANCE_RECOMMENDATION_STATUSES.DISMISSED,
      remainingKm: null,
      remainingDays: null,
    };
  }

  let remainingKm: number | null = null;
  if (
    recommendation.targetMileage !== null &&
    recommendation.targetMileage !== undefined &&
    currentMileage !== null &&
    currentMileage !== undefined
  ) {
    remainingKm = recommendation.targetMileage - currentMileage;
  }

  let remainingDays: number | null = null;
  if (recommendation.targetDate) {
    remainingDays = Math.ceil(
      DateTime.fromJSDate(new Date(recommendation.targetDate))
        .startOf('day')
        .diff(DateTime.now().startOf('day'), 'days').days,
    );
  }

  if (remainingKm === null && remainingDays === null) {
    return {
      status: MAINTENANCE_RECOMMENDATION_STATUSES.UNKNOWN,
      remainingKm,
      remainingDays,
    };
  }

  const kmStatus =
    remainingKm === null
      ? null
      : remainingKm <= 0
        ? MAINTENANCE_RECOMMENDATION_STATUSES.OVERDUE
        : remainingKm <= 500
          ? MAINTENANCE_RECOMMENDATION_STATUSES.DUE
          : MAINTENANCE_RECOMMENDATION_STATUSES.UPCOMING;

  const dayStatus =
    remainingDays === null
      ? null
      : remainingDays <= 0
        ? MAINTENANCE_RECOMMENDATION_STATUSES.OVERDUE
        : remainingDays <= 14
          ? MAINTENANCE_RECOMMENDATION_STATUSES.DUE
          : MAINTENANCE_RECOMMENDATION_STATUSES.UPCOMING;

  const priority: Record<string, number> = {
    unknown: 0,
    upcoming: 1,
    due: 2,
    overdue: 3,
    dismissed: 0,
  };
  const status = [kmStatus, dayStatus]
    .filter(Boolean)
    .sort((a, b) => (priority[b as string] ?? 0) - (priority[a as string] ?? 0))[0] as
    | MaintenanceRecommendationStatus
    | undefined;

  return {
    status: status ?? MAINTENANCE_RECOMMENDATION_STATUSES.UNKNOWN,
    remainingKm,
    remainingDays,
  };
};

export const listRecommendations = async (vehicleId: string) =>
  MaintenanceRecommendation.find({
    vehicleId,
    status: { $ne: MAINTENANCE_RECOMMENDATION_STATUSES.DISMISSED },
  })
    .sort({ targetMileage: 1, targetDate: 1 })
    .lean();

export const buildVehicleSnapshot = async (vehicle: {
  _id: Types.ObjectId | string;
  type: string;
  make: string;
  model: string;
  year?: number | null;
  color?: string | null;
  plate?: string | null;
  currentMileage?: number | null;
}) => {
  const [primary, model] = await Promise.all([
    primaryVehicleMedia(String(vehicle._id)),
    vehicleModel3D(String(vehicle._id)),
  ]);
  return {
    type: vehicle.type,
    make: vehicle.make,
    model: vehicle.model,
    year: vehicle.year ?? null,
    color: vehicle.color ?? null,
    mileage: vehicle.currentMileage ?? null,
    plate: vehicle.plate ?? null,
    primaryPhotoKey: primary?.storageKey ?? null,
    modelStorageKey: model?.modelStorageKey ?? null,
    modelStatus: model?.status ?? null,
  };
};

export const assertVehicleOwner = async (ownerId: string, vehicleId: string) => {
  const vehicle = await Vehicle.findById(vehicleId).lean();
  if (!vehicle) throw ApiError.notFound('El vehiculo no existe.');
  if (String(vehicle.ownerId) !== ownerId) {
    throw ApiError.forbidden('El vehiculo no pertenece al cliente.');
  }
  return vehicle;
};
