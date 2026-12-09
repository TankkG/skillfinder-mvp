import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import {
  AI_DRAFT_STATUSES,
  MAINTENANCE_RECOMMENDATION_STATUSES,
  MAINTENANCE_STATUSES,
  VEHICLE_3D_STATUSES,
  VEHICLE_TYPES,
} from '@skillfinder/shared';
import {
  AIConversation,
  MaintenanceRecommendation,
  MaintenanceRecord,
  ProfessionalProfile,
} from '../models';
import {
  addVehicleMedia,
  evaluateRecommendation,
  loadOwnedVehicle,
  updateMileage,
} from './garage';
import {
  createOwnerRecord,
  createProfessionalProposal,
  dismissRecommendation,
  listMaintenanceRecords,
  rejectProfessionalProposal,
} from './maintenance';
import {
  confirmAssistantDraft,
  createConversation,
  deleteConversation,
  listSuggestedQuestions,
  sendAssistantMessage,
  updateAssistantDraft,
} from './assistant';
import {
  confirmVehicleModelResult,
  requestVehicleModel,
} from './vehicle3D';
import { readPlateFromImage } from './plateOcr';
import { identifyVehicleFromPhotos } from './vehicleIdentification';
import { findVerifiedSources } from './webResearch';
import {
  addBusinessPhoto,
  getOrCreateVerification,
  reviewVerification,
  setProofDocument,
  submitVerification,
} from './professionalVerification';
import { mapBookingVehicle } from '../utils/mappers';
import {
  cleanDatabase,
  createClient,
  createCompletedBooking,
  createProfessional,
  createService,
  createVehicle,
  startTestDatabase,
  stopTestDatabase,
} from '../__tests__/helpers';

const today = () => DateTime.now().toISODate() as string;

describe('garaje digital, asistente y verificacion', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  it('impide que otro usuario acceda al vehiculo ajeno', async () => {
    const owner = await createClient('Dueno');
    const other = await createClient('Intruso');
    const vehicle = await createVehicle(String(owner._id));

    await expect(
      loadOwnedVehicle(String(other._id), String(vehicle._id)),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('exige confirmacion explicita para corregir un kilometraje menor', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id), {
      currentMileage: 45000,
    });

    await expect(
      updateMileage(String(owner._id), String(vehicle._id), 40000),
    ).rejects.toMatchObject({ statusCode: 409 });

    const corrected = await updateMileage(
      String(owner._id),
      String(vehicle._id),
      40000,
      true,
    );
    expect(corrected.currentMileage).toBe(40000);
  });

  it('el asistente crea un borrador y no guarda hasta la confirmacion', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id), {
      currentMileage: 45000,
    });
    const conversation = await createConversation(
      String(owner._id),
      String(vehicle._id),
      'Aceite',
    );

    const result = await sendAssistantMessage({
      ownerId: String(owner._id),
      conversationId: String(conversation._id),
      content: 'Registre cambio de aceite a los 50000 km',
    });

    expect(result.assistantMessage.draft).toBeTruthy();
    expect(result.assistantMessage.draftStatus).toBe(AI_DRAFT_STATUSES.PENDING);
    expect(result.assistantMessage.content).toContain('No se guardo nada');
    expect(
      await MaintenanceRecord.countDocuments({ vehicleId: vehicle._id }),
    ).toBe(0);

    const confirmed = await confirmAssistantDraft(
      String(owner._id),
      String(result.assistantMessage._id),
    );

    expect(confirmed.record.status).toBe(MAINTENANCE_STATUSES.CONFIRMED);
    expect(confirmed.record.type).toBe('oil_change');
    expect(confirmed.record.mileageAtService).toBe(50000);
    expect(
      await MaintenanceRecord.countDocuments({ vehicleId: vehicle._id }),
    ).toBe(1);
  });

  it('el asistente no inventa intervalos ni fuentes', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id));
    const conversation = await createConversation(
      String(owner._id),
      String(vehicle._id),
    );

    const result = await sendAssistantMessage({
      ownerId: String(owner._id),
      conversationId: String(conversation._id),
      content: '¿Cada cuanto debo cambiar el aceite?',
    });

    expect(result.assistantMessage.draft).toBeNull();
    expect(result.assistantMessage.sources).toHaveLength(0);
    expect(result.assistantMessage.content.toLowerCase()).toContain(
      'no tengo una fuente verificable',
    );
    expect(result.assistantMessage.content.toLowerCase()).toContain(
      'no voy a inventar',
    );
  });

  it('calcula el proximo cambio de aceite con el intervalo realmente registrado', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id), {
      currentMileage: 10500,
    });
    await createOwnerRecord(String(owner._id), String(vehicle._id), {
      type: 'oil_change',
      description: 'Cambio de aceite sintetico 5W-30',
      performedAt: '2026-01-10',
      mileageAtService: 5000,
      products: [
        {
          name: 'Aceite sintetico 5W-30',
          brand: 'Mobil',
        },
      ],
      nextIntervalKm: 10000,
    });
    const conversation = await createConversation(
      String(owner._id),
      String(vehicle._id),
    );

    const result = await sendAssistantMessage({
      ownerId: String(owner._id),
      conversationId: String(conversation._id),
      content: '¿Cuando toca el proximo cambio de aceite?',
    });

    const content = result.assistantMessage.content;
    expect(result.assistantMessage.draft).toBeNull();
    expect(content).toContain('Mobil');
    expect(content).toContain('proximo cambio');
    expect(content).toMatch(/15[.\s]?000 km/);
    expect(content).toMatch(/4[.\s]?500 km/);
    expect(content.toLowerCase()).toContain('no es un intervalo universal');
  });

  it('permite corregir un borrador pendiente y solo lo guarda al confirmar', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id), {
      currentMileage: 45000,
    });
    const conversation = await createConversation(
      String(owner._id),
      String(vehicle._id),
    );

    const result = await sendAssistantMessage({
      ownerId: String(owner._id),
      conversationId: String(conversation._id),
      content: 'Registre cambio de aceite a los 50000 km',
    });

    const updated = await updateAssistantDraft(
      String(owner._id),
      String(result.assistantMessage._id),
      {
        description: 'Cambio de aceite sintetico y filtro',
        mileageAtService: 50500,
      },
    );
    expect(updated.draftStatus).toBe(AI_DRAFT_STATUSES.PENDING);
    expect((updated.draft as { description?: string }).description).toBe(
      'Cambio de aceite sintetico y filtro',
    );
    expect(
      await MaintenanceRecord.countDocuments({ vehicleId: vehicle._id }),
    ).toBe(0);

    const confirmed = await confirmAssistantDraft(
      String(owner._id),
      String(result.assistantMessage._id),
    );
    expect(confirmed.record.description).toBe(
      'Cambio de aceite sintetico y filtro',
    );
    expect(confirmed.record.mileageAtService).toBe(50500);
  });

  it('elimina una conversacion y sus mensajes sin tocar el historial confirmado', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id));
    const conversation = await createConversation(
      String(owner._id),
      String(vehicle._id),
    );
    const result = await sendAssistantMessage({
      ownerId: String(owner._id),
      conversationId: String(conversation._id),
      content: 'Registre cambio de bateria a los 30000 km',
    });
    await confirmAssistantDraft(
      String(owner._id),
      String(result.assistantMessage._id),
    );

    await deleteConversation(String(owner._id), String(conversation._id));
    expect(
      await MaintenanceRecord.countDocuments({ vehicleId: vehicle._id }),
    ).toBe(1);
    const remaining = await AIConversation.findById(conversation._id);
    expect(remaining).toBeNull();
  });

  it('ofrece preguntas sugeridas sin inventar datos del vehiculo', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id), {
      make: 'Toyota',
      model: 'Corolla',
      year: 2018,
      currentMileage: 45000,
    });

    const suggestions = await listSuggestedQuestions(
      String(owner._id),
      String(vehicle._id),
    );
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.some((item) => item.text.includes('Toyota Corolla'))).toBe(
      true,
    );
    expect(suggestions.some((item) => item.text.includes('45'))).toBe(true);
  });

  it('no inventa una placa cuando el OCR no esta configurado', async () => {
    const result = await readPlateFromImage({
      path: 'no-existe.jpg',
      mimetype: 'image/jpeg',
    });
    expect(result.available).toBe(false);
    expect(result.plate).toBeNull();
    expect(result.providerConfigured).toBe(false);
    expect(result.notes?.toLowerCase()).toContain('no esta configurada');
  });

  it('no inventa datos de identificacion cuando no hay fotos o proveedor', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id));

    const withoutPhotos = await identifyVehicleFromPhotos(
      String(owner._id),
      String(vehicle._id),
    );
    expect(withoutPhotos.available).toBe(false);
    expect(withoutPhotos.notes?.toLowerCase()).toContain('fotografia');

    await addVehicleMedia({
      ownerId: String(owner._id),
      vehicleId: String(vehicle._id),
      view: 'front',
      purpose: 'vehicle',
      storageKey: 'test-front.jpg',
      mimeType: 'image/jpeg',
      size: 100,
    });

    const withoutProvider = await identifyVehicleFromPhotos(
      String(owner._id),
      String(vehicle._id),
    );
    expect(withoutProvider.available).toBe(false);
    expect(withoutProvider.providerConfigured).toBe(false);
    expect(withoutProvider.notes?.toLowerCase()).toContain('no esta configurada');
  });

  it('no devuelve fuentes de busqueda web si el proveedor no esta configurado', async () => {
    const sources = await findVerifiedSources({
      query: 'intervalo de cambio de aceite Toyota Corolla 2018',
      make: 'Toyota',
      model: 'Corolla',
      year: 2018,
      type: 'car',
    });
    expect(sources).toHaveLength(0);
  });

  it('exige las cuatro vistas y consentimiento antes de pedir un modelo 3D y no lo simula', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id));

    await expect(
      requestVehicleModel(String(owner._id), String(vehicle._id)),
    ).rejects.toMatchObject({ statusCode: 422 });

    for (const view of ['front', 'right', 'rear', 'left'] as const) {
      await addVehicleMedia({
        ownerId: String(owner._id),
        vehicleId: String(vehicle._id),
        view,
        purpose: 'vehicle',
        storageKey: `test-${view}.jpg`,
        mimeType: 'image/jpeg',
        size: 100,
      });
    }

    await expect(
      requestVehicleModel(String(owner._id), String(vehicle._id)),
    ).rejects.toMatchObject({ statusCode: 422 });

    const model = await requestVehicleModel(
      String(owner._id),
      String(vehicle._id),
      { consentAccepted: true },
    );
    expect(model.status).toBe(VEHICLE_3D_STATUSES.PENDING);
    expect(model.providerConfigured).toBe(false);
    expect(model.modelStorageKey).toBeNull();
    expect(model.consentAcceptedAt).toBeTruthy();

    await expect(
      confirmVehicleModelResult({
        ownerId: String(owner._id),
        vehicleId: String(vehicle._id),
        decision: 'confirmed',
      }),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('genera recordatorios solo desde intervalos indicados y los descarta', async () => {
    const owner = await createClient('Dueno');
    const vehicle = await createVehicle(String(owner._id), {
      currentMileage: 45000,
    });

    const { recommendation } = await createOwnerRecord(
      String(owner._id),
      String(vehicle._id),
      {
        type: 'oil_change',
        description: 'Cambio de aceite con filtro',
        performedAt: today(),
        mileageAtService: 45000,
        nextIntervalKm: 5000,
      },
    );

    expect(recommendation).toBeTruthy();
    expect(recommendation?.targetMileage).toBe(50000);
    const evaluation = evaluateRecommendation(recommendation!, 49800);
    expect(evaluation.status).toBe(
      MAINTENANCE_RECOMMENDATION_STATUSES.DUE,
    );

    await dismissRecommendation(
      String(owner._id),
      String(recommendation!._id),
    );
    const dismissed = await MaintenanceRecommendation.findById(
      recommendation!._id,
    );
    expect(dismissed?.status).toBe(
      MAINTENANCE_RECOMMENDATION_STATUSES.DISMISSED,
    );
  });

  it('un profesional registra el mantenimiento y queda en el historial del cliente', async () => {
    const owner = await createClient('Dueno');
    const { user: professional } = await createProfessional();
    const service = await createService(String(professional._id), 60);
    const vehicle = await createVehicle(String(owner._id), {
      currentMileage: 45000,
    });
    const booking = await createCompletedBooking({
      customerId: String(owner._id),
      professionalId: String(professional._id),
      serviceId: String(service._id),
    });
    booking.vehicleId = vehicle._id as never;
    booking.vehicleSnapshot = {
      type: VEHICLE_TYPES.CAR,
      make: 'Toyota',
      model: 'Corolla',
      year: 2018,
      color: 'Gris',
      mileage: 45000,
      plate: 'ABC123',
      primaryPhotoKey: null,
      modelStorageKey: null,
      modelStatus: null,
    } as never;
    booking.vehicleSharing = {
      sharePhotos: false,
      shareMileage: true,
      sharePlate: false,
      shareMaintenance: true,
      reason: null,
    } as never;
    await booking.save();

    const result = await createProfessionalProposal({
      professionalId: String(professional._id),
      professionalName: professional.name,
      bookingId: String(booking._id),
      payload: {
        type: 'brakes',
        description: 'Cambio de pastillas delanteras',
        performedAt: today(),
        mileageAtService: 46000,
        products: [{ name: 'Pastillas ceramicas', brand: 'Brembo' }],
        parts: [{ name: 'Disco delantero', brand: 'OEM' }],
        nextIntervalKm: 30000,
        nextIntervalMonths: 12,
      },
    });
    expect(result.record.status).toBe(MAINTENANCE_STATUSES.CONFIRMED);
    expect(result.recommendation?.targetMileage).toBe(76000);
    expect(result.recommendation?.targetDate).toBeTruthy();

    const history = await listMaintenanceRecords(String(vehicle._id));
    const saved = history.find(
      (record) => String(record._id) === String(result.record._id),
    );
    expect(saved?.createdByName).toBe(professional.name);
    expect(saved?.products[0]?.name).toBe('Pastillas ceramicas');
    expect(saved?.parts[0]?.name).toBe('Disco delantero');
    expect(saved?.nextIntervalKm).toBe(30000);
    expect(saved?.nextIntervalMonths).toBe(12);

    const updatedVehicle = await loadOwnedVehicle(
      String(owner._id),
      String(vehicle._id),
    );
    expect(updatedVehicle.currentMileage).toBe(46000);
  });

  it('el dueno puede rechazar una propuesta pendiente heredada', async () => {
    const owner = await createClient('Dueno');
    const { user: professional } = await createProfessional();
    const service = await createService(String(professional._id), 60);
    const vehicle = await createVehicle(String(owner._id));
    const booking = await createCompletedBooking({
      customerId: String(owner._id),
      professionalId: String(professional._id),
      serviceId: String(service._id),
    });
    booking.vehicleId = vehicle._id as never;
    booking.vehicleSnapshot = {
      type: VEHICLE_TYPES.CAR,
      make: 'Toyota',
      model: 'Corolla',
      year: 2018,
      color: null,
      mileage: 45000,
      plate: null,
      primaryPhotoKey: null,
      modelStorageKey: null,
      modelStatus: null,
    } as never;
    await booking.save();

    const legacy = await MaintenanceRecord.create({
      vehicleId: vehicle._id,
      createdBy: professional._id,
      createdByName: professional.name,
      professionalId: professional._id,
      bookingId: booking._id,
      type: 'tires',
      description: 'Rotacion de neumaticos heredada',
      performedAt: new Date(today()),
      mileageAtService: 45000,
      status: MAINTENANCE_STATUSES.PENDING_OWNER_CONFIRMATION,
    });

    const rejected = await rejectProfessionalProposal(
      String(owner._id),
      String(legacy._id),
      'No corresponde',
    );
    expect(rejected.status).toBe(MAINTENANCE_STATUSES.REJECTED);
    expect(
      await MaintenanceRecord.countDocuments({
        vehicleId: vehicle._id,
        status: MAINTENANCE_STATUSES.CONFIRMED,
      }),
    ).toBe(0);
  });

  it('respeta los datos del vehiculo que el cliente decide compartir', () => {
    const booking = {
      vehicleId: '507f1f77bcf86cd799439011',
      vehicleSnapshot: {
        type: 'car',
        make: 'Toyota',
        model: 'Corolla',
        year: 2018,
        color: 'Gris',
        mileage: 45000,
        plate: 'ABC123',
        modelStatus: null,
      },
      vehicleSharing: {
        sharePhotos: false,
        shareMileage: true,
        sharePlate: false,
        shareMaintenance: false,
        reason: 'Solo diagnostico',
      },
    };

    const hidden = mapBookingVehicle(booking, {
      photoUrl: 'https://example.com/photo.jpg',
    });
    expect(hidden?.mileage).toBe(45000);
    expect(hidden?.plate).toBeNull();
    expect(hidden?.photoUrl).toBeNull();

    const visible = mapBookingVehicle(
      {
        ...booking,
        vehicleSharing: { ...booking.vehicleSharing, sharePlate: true },
      },
      { photoUrl: 'https://example.com/photo.jpg' },
    );
    expect(visible?.plate).toBe('ABC123');
  });

  it('gestiona la verificacion del negocio con documentos privados', async () => {
    const { user: professional, profile } = await createProfessional({
      approved: false,
    });

    const initial = await getOrCreateVerification(String(professional._id));
    expect(initial.status).toBe('not_submitted');

    await expect(
      submitVerification(String(professional._id)),
    ).rejects.toMatchObject({ statusCode: 422 });

    await addBusinessPhoto(String(professional._id), {
      filename: 'negocio.jpg',
      originalname: 'negocio.jpg',
      mimetype: 'image/jpeg',
      size: 100,
    });
    await expect(
      submitVerification(String(professional._id)),
    ).rejects.toMatchObject({ statusCode: 422 });

    await setProofDocument(String(professional._id), {
      filename: 'comprobante.pdf',
      originalname: 'comprobante.pdf',
      mimetype: 'application/pdf',
      size: 100,
    });
    const submitted = await submitVerification(String(professional._id));
    expect(submitted.status).toBe('pending');

    const reviewed = await reviewVerification({
      adminId: String(professional._id),
      verificationId: String(submitted._id),
      status: 'approved',
    });
    expect(reviewed.status).toBe('approved');

    const updatedProfile = await ProfessionalProfile.findById(profile._id);
    expect(updatedProfile?.verificationStatus).toBe('APPROVED');
    expect(updatedProfile?.isVisible).toBe(true);
  });
});
