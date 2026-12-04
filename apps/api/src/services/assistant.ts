import mongoose, { Types } from 'mongoose';
import { DateTime } from 'luxon';
import {
  AI_DRAFT_STATUSES,
  AI_MESSAGE_ROLES,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPE_LABELS,
  MAINTENANCE_TYPES,
  type AssistantSuggestedQuestion,
  type MaintenanceDraft,
  type MaintenancePart,
  type MaintenanceProduct,
  type MaintenanceType,
  type SourceReference,
} from '@skillfinder/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import {
  AIConversation,
  AIMessage,
  MaintenanceRecord,
  Vehicle,
} from '../models';
import { ApiError } from '../utils/errors';
import { createOwnerRecord } from './maintenance';
import { findVerifiedSources, shouldResearch } from './webResearch';

const MAX_MESSAGE_LENGTH = 4000;

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

interface OilChangeSnapshot {
  description: string;
  performedAt: string;
  mileageAtService: number | null;
  productName: string | null;
  productBrand: string | null;
  productModel: string | null;
  nextIntervalKm: number | null;
  nextIntervalMonths: number | null;
}

interface AssistantContext {
  make: string;
  model: string;
  year?: number | null;
  type: string;
  currentMileage?: number | null;
  mileageUnit?: string;
  lastOilChange?: OilChangeSnapshot | null;
}

interface AssistantReply {
  content: string;
  draft: MaintenanceDraft | null;
  sources: SourceReference[];
  safety: string | null;
}

interface HistoryMessage {
  role: string;
  content: string;
}

const typeRules: Array<{ type: MaintenanceType; pattern: RegExp }> = [
  { type: MAINTENANCE_TYPES.OIL_FILTER, pattern: /filtro de aceite|filtro aceite/ },
  { type: MAINTENANCE_TYPES.AIR_FILTER, pattern: /filtro de aire|filtro aire/ },
  {
    type: MAINTENANCE_TYPES.FUEL_FILTER,
    pattern: /filtro de (combustible|gasolina|diesel|nafta)/,
  },
  {
    type: MAINTENANCE_TYPES.BRAKE_FLUID,
    pattern: /liquido de freno|fluido de freno/,
  },
  { type: MAINTENANCE_TYPES.SPARK_PLUGS, pattern: /bujia/ },
  { type: MAINTENANCE_TYPES.OIL_CHANGE, pattern: /aceite/ },
  { type: MAINTENANCE_TYPES.BRAKES, pattern: /freno|pastilla|disco/ },
  {
    type: MAINTENANCE_TYPES.TIRES,
    pattern: /neumatic|llanta|cubierta|goma/,
  },
  { type: MAINTENANCE_TYPES.BATTERY, pattern: /bateria/ },
  {
    type: MAINTENANCE_TYPES.COOLANT,
    pattern: /refrigerante|anticongelante/,
  },
  {
    type: MAINTENANCE_TYPES.TRANSMISSION,
    pattern: /transmision|caja de cambio/,
  },
  {
    type: MAINTENANCE_TYPES.SUSPENSION,
    pattern: /suspension|amortiguador/,
  },
  {
    type: MAINTENANCE_TYPES.BODYWORK,
    pattern: /chaperia|carroceria|abolladura|pintura/,
  },
  {
    type: MAINTENANCE_TYPES.ELECTRICAL,
    pattern: /electric|alternador|motor de arranque|luces/,
  },
  {
    type: MAINTENANCE_TYPES.DIAGNOSIS,
    pattern: /diagnostico|escaner|revision/,
  },
  { type: MAINTENANCE_TYPES.ENGINE, pattern: /motor/ },
];

const detectType = (text: string): MaintenanceType | null => {
  const value = normalize(text);
  const match = typeRules.find((rule) => rule.pattern.test(value));
  return match ? match.type : null;
};

const extractMileage = (text: string): number | null => {
  const value = normalize(text);
  const explicit = value.match(
    /(\d{1,3}(?:[.\s]\d{3})+|\d+)\s*(?:km|kms|kilometros?)\b/,
  );
  if (explicit) {
    const digits = explicit[1].replace(/[.\s]/g, '');
    const parsed = Number(digits);
    if (Number.isFinite(parsed)) return parsed;
  }
  const thousand = value.match(/(\d{1,3})\s*mil\s*(?:km|kms|kilometros?)?/);
  if (thousand) {
    const parsed = Number(thousand[1]) * 1000;
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const extractPerformedAt = (text: string): string => {
  const value = normalize(text);
  if (/\bayer\b/.test(value)) {
    return DateTime.now().minus({ days: 1 }).toISODate() as string;
  }
  if (/\bhoy\b/.test(value)) {
    return DateTime.now().toISODate() as string;
  }
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const parsed = DateTime.fromISO(iso[0]);
    if (parsed.isValid) return parsed.toISODate() as string;
  }
  const local = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (local) {
    const parsed = DateTime.fromFormat(local[0], 'd/M/yyyy');
    if (parsed.isValid) return parsed.toISODate() as string;
    const alt = DateTime.fromFormat(local[0], 'd-M-yyyy');
    if (alt.isValid) return alt.toISODate() as string;
  }
  return DateTime.now().toISODate() as string;
};

const isIntervalQuestion = (text: string): boolean => {
  const value = normalize(text);
  return /cada cuant|cuando (debo|cambiar|cambia|hacer|toca)|intervalo|frecuencia|periodicidad|cuantos km/.test(
    value,
  );
};

/**
 * Detecta preguntas sobre el proximo cambio de aceite. No debe confundirse con
 * el registro de un cambio ya realizado (eso lo maneja isLogging).
 */
const isOilChangeQuestion = (text: string): boolean => {
  const value = normalize(text);
  const mentionsOil = /aceite/.test(value);
  if (!mentionsOil) return false;
  const asksSchedule =
    /cada cuant|cuando|proximo|siguiente|toca|falta|intervalo|debo cambiar|debo hacer|cuantos km/.test(
      value,
    );
  if (!asksSchedule) return false;
  if (isLogging(text) && !/cuando|cada cuant|proximo|siguiente|toca/.test(value)) {
    return false;
  }
  return true;
};

const formatNumber = (value: number): string => value.toLocaleString('es-BO');

const formatDateEs = (value: DateTime): string => value.toFormat('dd/MM/yyyy');

const oilProductLabel = (oil: OilChangeSnapshot): string => {
  const label = [oil.productBrand, oil.productName, oil.productModel]
    .filter(Boolean)
    .join(' ')
    .trim();
  return label || 'aceite';
};

const oilChangeReply = (
  context: AssistantContext,
  sources: SourceReference[],
  safety: string | null,
): AssistantReply => {
  const oil = context.lastOilChange;
  const label = vehicleLabel(context);
  if (!oil) {
    return {
      content: `${cannotVerifySource}\n\nNo tengo registrado un cambio de aceite para tu ${label}. No voy a inventar un intervalo universal: para calcular el proximo cambio necesito que registres el cambio realizado con la fecha, el kilometraje, el producto o marca del aceite y el intervalo indicado por el fabricante o el taller.\n\nCuando lo registres, podre decirte cuantos kilometros o dias faltan segun ese aceite y ese intervalo.`,
      draft: null,
      sources,
      safety,
    };
  }

  const product = oilProductLabel(oil);
  const intervalKm =
    typeof oil.nextIntervalKm === 'number' && oil.nextIntervalKm > 0
      ? oil.nextIntervalKm
      : null;
  const intervalMonths =
    typeof oil.nextIntervalMonths === 'number' && oil.nextIntervalMonths > 0
      ? oil.nextIntervalMonths
      : null;

  if (!intervalKm && !intervalMonths) {
    return {
      content: `Tengo registrado el cambio de ${product} el ${DateTime.fromISO(
        oil.performedAt,
      ).toFormat('dd/MM/yyyy')}${
        oil.mileageAtService != null
          ? ` a los ${formatNumber(oil.mileageAtService)} km`
          : ''
      }, pero no guardaste un intervalo de cambio (kilometros o meses).\n\nNo voy a inventar un intervalo universal. Edita ese mantenimiento y agrega el intervalo recomendado por el fabricante o el taller; con ese dato te dire exactamente cuando toca el proximo cambio.`,
      draft: null,
      sources,
      safety,
    };
  }

  const performedAt = DateTime.fromISO(oil.performedAt);
  const targetMileage =
    intervalKm && oil.mileageAtService != null
      ? oil.mileageAtService + intervalKm
      : null;
  const targetDate = intervalMonths
    ? performedAt.plus({ months: intervalMonths })
    : null;
  const remainingKm =
    targetMileage != null && context.currentMileage != null
      ? targetMileage - context.currentMileage
      : null;
  const remainingDays = targetDate
    ? Math.ceil(
        targetDate
          .startOf('day')
          .diff(DateTime.now().startOf('day'), 'days').days,
      )
    : null;

  const targets: string[] = [];
  if (targetMileage != null) {
    targets.push(`a los ${formatNumber(targetMileage)} km`);
  }
  if (targetDate) {
    targets.push(`el ${formatDateEs(targetDate)}`);
  }
  const targetText =
    targets.length > 1
      ? `${targets.slice(0, -1).join(', ')} o ${targets[targets.length - 1]} (lo que ocurra primero)`
      : targets[0] ?? '';

  const urgency = (() => {
    if (
      (remainingKm != null && remainingKm <= 0) ||
      (remainingDays != null && remainingDays <= 0)
    ) {
      return 'vencido';
    }
    if (
      (remainingKm != null && remainingKm <= 500) ||
      (remainingDays != null && remainingDays <= 14)
    ) {
      return 'proximo';
    }
    if (
      (remainingKm != null && remainingKm <= 1500) ||
      (remainingDays != null && remainingDays <= 30)
    ) {
      return 'precaucion';
    }
    if (
      (remainingKm != null && remainingKm <= 3000) ||
      (remainingDays != null && remainingDays <= 60)
    ) {
      return 'bien';
    }
    return 'excelente';
  })();

  const statusParts: string[] = [];
  if (remainingKm != null) {
    statusParts.push(
      remainingKm <= 0
        ? `vencido por ${formatNumber(Math.abs(remainingKm))} km`
        : `faltan ${formatNumber(remainingKm)} km`,
    );
  }
  if (remainingDays != null) {
    statusParts.push(
      remainingDays <= 0
        ? `vencido por ${Math.abs(remainingDays)} dias`
        : `faltan ${remainingDays} dias`,
    );
  }
  const mileageLine =
    context.currentMileage != null
      ? `Kilometraje actual: ${formatNumber(context.currentMileage)} ${
          context.mileageUnit ?? 'km'
        }.`
      : 'No tengo tu kilometraje actual registrado; actualizalo para calcular los kilometros restantes.';
  const statusDetail = statusParts.join(' y ');
  const statusLine =
    statusDetail.length > 0
      ? `Estado: ${urgency}. ${statusDetail.charAt(0).toUpperCase()}${statusDetail.slice(1)}.`
      : `Estado: ${urgency}.`;

  return {
    content: `Segun el cambio de ${product} que registraste el ${formatDateEs(
      performedAt,
    )}${
      oil.mileageAtService != null
        ? ` a los ${formatNumber(oil.mileageAtService)} km`
        : ''
    }, el proximo cambio corresponde ${targetText}.\n\n${mileageLine}\n${statusLine}\n\nEste calculo usa el intervalo que guardaste con ese mantenimiento${
      intervalKm ? ` (${formatNumber(intervalKm)} km)` : ''
    }${
      intervalMonths ? ` (${intervalMonths} meses)` : ''
    }; no es un intervalo universal. Si el fabricante indica otro intervalo para tu version y motor, edita el registro para corregirlo.`,
    draft: null,
    sources,
    safety,
  };
};

const isLogging = (text: string): boolean => {
  const value = normalize(text);
  return /registr|anot|agreg|guard|carg|hic|realic|cambie|puse|instal|reemplac|mantenimiento|servicio|trabajo/.test(
    value,
  );
};

const hasSymptom = (text: string): boolean => {
  const value = normalize(text);
  return /suena|ruido|vibra|humo|testigo|luz de|se calienta|calienta|olor|no frena|frena mal|tironea|falla|chirri/.test(
    value,
  );
};

const asksCost = (text: string): boolean => {
  const value = normalize(text);
  return /cuanto cuesta|precio|costo|presupuesto/.test(value);
};

const asksForSources = (text: string): boolean => {
  const value = normalize(text);
  return /fuente|de donde|informacion|manual|garantia/.test(value);
};

const vehicleLabel = (context: AssistantContext): string => {
  const year = context.year ? ` ${context.year}` : '';
  return `${context.make} ${context.model}${year}`;
};

const safetyFor = (text: string): string | null => {
  const value = normalize(text);
  if (/freno|pastilla|disco/.test(value)) {
    return 'Si notas perdida de frenado, pedal esponjoso, ruido metalico o el vehiculo se desvia al frenar, detente y acude a un taller. No conduzcas con una falla de frenos.';
  }
  if (/calienta|humo|refrigerante|radiador/.test(value)) {
    return 'Si el motor se calienta o ves humo, detente en un lugar seguro y no abras el radiador caliente.';
  }
  if (/bateria|electric|humo|olor a quemado/.test(value)) {
    return 'Si hay olor a quemado, chispas o humo en el sistema electrico, desconecta la bateria solo si es seguro y acude a un especialista.';
  }
  return null;
};

const buildDraft = (
  text: string,
  type: MaintenanceType,
  context: AssistantContext,
): MaintenanceDraft => {
  const mileage = extractMileage(text);
  return {
    type,
    description: text.trim().slice(0, 500),
    performedAt: extractPerformedAt(text),
    mileageAtService:
      mileage ?? context.currentMileage ?? null,
    products: [],
    parts: [],
    nextIntervalKm: null,
    nextIntervalMonths: null,
    notes:
      'Borrador generado por el asistente. Revisa tipo, fecha, kilometraje y repuestos antes de confirmar. No se guarda automaticamente.',
    source: 'assistant',
  };
};

const cannotVerifySource =
  'No tengo una fuente verificable para el intervalo de este vehiculo en este momento. No voy a inventar un numero.';

const rulesReply = (
  text: string,
  context: AssistantContext,
  sources: SourceReference[] = [],
): AssistantReply => {
  const label = vehicleLabel(context);
  const type = detectType(text);
  const safety = safetyFor(text);
  const hasSources = sources.length > 0;

  if (isOilChangeQuestion(text)) {
    return oilChangeReply(context, sources, safety);
  }

  if (isIntervalQuestion(text)) {
    if (hasSources) {
      return {
        content: `Encontre ${sources.length} fuente(s) verificable(s) relacionadas con tu ${label}. Revisa las referencias citadas antes de decidir.\n\nNo voy a convertir una busqueda general en un intervalo exacto sin confirmar que la fuente aplica a la version y motor de tu vehiculo. Usa el manual del propietario o pide a un profesional que valide la recomendacion.\n\nSi ya realizaste un trabajo y quieres registrarlo, dime que cambiaste y a que kilometraje; preparare un borrador que tu confirmes.`,
        draft: null,
        sources,
        safety,
      };
    }
    return {
      content: `${cannotVerifySource}\n\nLos intervalos dependen del manual del fabricante, del tipo de uso, del clima y de las condiciones del vehiculo. Para tu ${label}, revisa el manual del propietario o consulta a un profesional con la marca y el modelo exactos.\n\nSi ya realizaste un trabajo y quieres registrarlo, dime que cambiaste y a que kilometraje; preparare un borrador que tu confirmes.`,
      draft: null,
      sources: [],
      safety,
    };
  }

  if (isLogging(text) && type) {
    const draft = buildDraft(text, type, context);
    return {
      content: `Preparé un borrador de mantenimiento para tu ${label}:\n\n- Tipo: ${MAINTENANCE_TYPE_LABELS[type]}\n- Fecha: ${draft.performedAt}\n- Kilometraje: ${draft.mileageAtService ?? 'sin dato'}\n\nNo se guardo nada todavia. Revisa los datos y confirma explicitamente si deseas agregarlo a tu historial. Si falta un dato, dime cual y lo ajusto antes de confirmar.`,
      draft,
      sources,
      safety,
    };
  }

  if (hasSymptom(text)) {
    return {
      content: `No puedo diagnosticar una falla a distancia ni confirmar que pieza reemplazar. Lo que describes en tu ${label} requiere una revision presencial.\n\nPuedo ayudarte a registrar un diagnostico o un trabajo ya realizado, pero no voy a afirmar una causa sin evidencia.`,
      draft: null,
      sources: hasSources ? sources : [],
      safety: safety ?? 'Ante cualquier sintoma de seguridad (frenos, direccion, humo o sobrecalentamiento), detente y acude a un taller.',
    };
  }

  if (asksCost(text)) {
    return {
      content: `No puedo darte un precio confiable sin revisar el vehiculo, la marca de los repuestos y la mano de obra. Un profesional debe inspeccionar tu ${label} y cotizar por escrito.\n\nPuedes buscar talleres en el mapa y solicitar una reserva para una revision.`,
      draft: null,
      sources,
      safety,
    };
  }

  if (asksForSources(text)) {
    return {
      content: hasSources
        ? `Encontre ${sources.length} fuente(s) verificable(s) para tu ${label}. Revisa las referencias citadas; no sustituyen el manual del propietario ni una inspeccion presencial.`
        : `${cannotVerifySource}\n\nPuedo ayudarte a registrar mantenimientos reales de tu ${label}. Para intervalos o especificaciones, usa el manual del propietario o la documentacion oficial del fabricante.`,
      draft: null,
      sources: hasSources ? sources : [],
      safety,
    };
  }

  if (isLogging(text) && !type) {
    return {
      content: `Puedo preparar un borrador, pero necesito saber que trabajo realizaste en tu ${label}. Por ejemplo: cambio de aceite, filtro de aire, frenos, bateria o neumaticos. Tambien dime la fecha y el kilometraje si los tienes.\n\nNo guardare nada hasta que confirmes el borrador.`,
      draft: null,
      sources,
      safety,
    };
  }

  return {
    content: `Soy el asistente de mantenimiento de tu ${label}. Puedo:\n\n- Preparar un borrador cuando me cuentes que trabajo realizaste.\n- Recordarte que no doy intervalos universales ni diagnosticos a distancia.\n- Ayudarte a registrar kilometraje y mantenimientos reales.\n\nNo guardo nada sin tu confirmacion explicita. ¿Que trabajo realizaste, cuando y a que kilometraje?`,
    draft: null,
    sources,
    safety,
  };
};

const sanitizeDraft = (
  raw: unknown,
  context: AssistantContext,
): MaintenanceDraft | null => {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const type = String(value.type ?? '');
  if (!Object.values(MAINTENANCE_TYPES).includes(type as MaintenanceType)) {
    return null;
  }
  const description =
    typeof value.description === 'string' && value.description.trim().length >= 3
      ? value.description.trim().slice(0, 500)
      : null;
  if (!description) return null;

  const performedAtRaw = String(value.performedAt ?? '');
  const performedAt = DateTime.fromISO(performedAtRaw).isValid
    ? (DateTime.fromISO(performedAtRaw).toISODate() as string)
    : (DateTime.now().toISODate() as string);

  const mileage =
    typeof value.mileageAtService === 'number' &&
    Number.isFinite(value.mileageAtService) &&
    value.mileageAtService >= 0
      ? value.mileageAtService
      : context.currentMileage ?? null;

  return {
    type: type as MaintenanceType,
    description,
    performedAt,
    mileageAtService: mileage,
    products: [],
    parts: [],
    nextIntervalKm: null,
    nextIntervalMonths: null,
    notes:
      'Borrador generado por el asistente. Revisa los datos antes de confirmar. No se guarda automaticamente.',
    source: 'assistant',
  };
};

const callConfiguredLLM = async (
  text: string,
  context: AssistantContext,
  history: HistoryMessage[],
  sources: SourceReference[],
): Promise<AssistantReply | null> => {
  if (
    env.AI_PROVIDER !== 'openai_compatible' ||
    !env.AI_API_KEY ||
    !env.AI_BASE_URL ||
    !env.AI_MODEL
  ) {
    return null;
  }

  const system = [
    'Eres un asistente de mantenimiento automotriz para SkillFinder.',
    'Responde siempre en espanol, de forma breve y clara.',
    'Nunca inventes intervalos de mantenimiento universales ni fuentes.',
    'Si no tienes una fuente verificable, dilo explicitamente.',
    'Si la pregunta es sobre el proximo cambio de aceite, usa SOLO el ultimo registro de aceite y el intervalo guardado en el contexto. No inventes intervalos universales.',
    'Solo puedes citar las fuentes incluidas en FUENTES_VERIFICADAS. Si esa lista esta vacia, no cites ninguna fuente.',
    'Nunca afirmes que un mantenimiento fue guardado. Solo puedes proponer un borrador.',
    'No diagnostiques fallas a distancia; recomienda inspeccion presencial.',
    'Devuelve SOLO un JSON valido con las claves: content (string), draft (objeto o null), safety (string o null).',
    'Si propones un borrador, draft debe tener: type (uno de: ' +
      Object.values(MAINTENANCE_TYPES).join(', ') +
      '), description, performedAt (YYYY-MM-DD), mileageAtService (numero o null).',
  ].join(' ');

  const oil = context.lastOilChange;
  const oilInfo = oil
    ? `Ultimo cambio de aceite registrado: ${oilProductLabel(oil)}, fecha ${
        oil.performedAt
      }, kilometraje ${oil.mileageAtService ?? 'sin dato'}, intervalo ${
        oil.nextIntervalKm ?? 'sin dato'
      } km / ${oil.nextIntervalMonths ?? 'sin dato'} meses.`
    : 'Ultimo cambio de aceite registrado: no hay registro confirmado.';

  const vehicleInfo = `Vehiculo: ${context.make} ${context.model}${
    context.year ? ` ${context.year}` : ''
  }. Kilometraje actual: ${context.currentMileage ?? 'sin dato'} ${
    context.mileageUnit ?? 'km'
  }. ${oilInfo}`;

  const sourcesBlock =
    sources.length > 0
      ? `FUENTES_VERIFICADAS: ${JSON.stringify(
          sources.map((source) => ({
            name: source.name,
            organization: source.organization,
            title: source.title,
            url: source.url,
            date: source.date,
            dataUsed: source.dataUsed,
          })),
        )}`
      : 'FUENTES_VERIFICADAS: [] (no cites ninguna fuente)';

  try {
    const response = await fetch(`${env.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.2,
        messages: [
          { role: 'system', content: `${system}\n${vehicleInfo}\n${sourcesBlock}` },
          ...history.slice(-8).map((message) => ({
            role: message.role === AI_MESSAGE_ROLES.ASSISTANT ? 'assistant' : 'user',
            content: message.content,
          })),
          { role: 'user', content: text },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      logger.warn('Proveedor de IA respondio con error', {
        status: response.status,
      });
      return null;
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      content?: unknown;
      draft?: unknown;
      safety?: unknown;
    };
    const content =
      typeof parsed.content === 'string' && parsed.content.trim().length > 0
        ? parsed.content.trim().slice(0, MAX_MESSAGE_LENGTH)
        : null;
    if (!content) return null;

    return {
      content,
      draft: sanitizeDraft(parsed.draft, context),
      // Solo se aceptan fuentes provenientes de la busqueda configurada.
      sources,
      safety:
        typeof parsed.safety === 'string' && parsed.safety.trim().length > 0
          ? parsed.safety.trim().slice(0, 1000)
          : null,
    };
  } catch (error) {
    logger.warn('Fallo el proveedor de IA, se usara el motor de reglas', {
      error: (error as Error).message,
    });
    return null;
  }
};

const generateReply = async (
  text: string,
  context: AssistantContext,
  history: HistoryMessage[],
): Promise<AssistantReply> => {
  const sources = shouldResearch(text)
    ? await findVerifiedSources({
        query: text,
        make: context.make,
        model: context.model,
        year: context.year,
        type: context.type,
      })
    : [];
  const llm = await callConfiguredLLM(text, context, history, sources);
  if (llm) return llm;
  return rulesReply(text, context, sources);
};

const assertObjectId = (id: string, label: string): void => {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest(`Identificador de ${label} invalido.`);
  }
};

const loadOwnedConversation = async (ownerId: string, conversationId: string) => {
  assertObjectId(conversationId, 'conversacion');
  const conversation = await AIConversation.findById(conversationId);
  if (!conversation) throw ApiError.notFound('La conversacion no existe.');
  if (String(conversation.ownerId) !== ownerId) {
    throw ApiError.forbidden('La conversacion no pertenece a tu cuenta.');
  }
  return conversation;
};

const loadLastOilChange = async (
  vehicleId: Types.ObjectId | string,
): Promise<OilChangeSnapshot | null> => {
  const record = await MaintenanceRecord.findOne({
    vehicleId,
    type: MAINTENANCE_TYPES.OIL_CHANGE,
    status: MAINTENANCE_STATUSES.CONFIRMED,
  })
    .sort({ performedAt: -1, createdAt: -1 })
    .lean();
  if (!record) return null;

  const product = (record.products ?? [])[0] as
    | {
        name?: string | null;
        brand?: string | null;
        model?: string | null;
      }
    | undefined;

  return {
    description: record.description,
    performedAt: new Date(record.performedAt).toISOString(),
    mileageAtService:
      typeof record.mileageAtService === 'number'
        ? record.mileageAtService
        : null,
    productName: product?.name ?? null,
    productBrand: product?.brand ?? null,
    productModel: product?.model ?? null,
    nextIntervalKm:
      typeof record.nextIntervalKm === 'number' ? record.nextIntervalKm : null,
    nextIntervalMonths:
      typeof record.nextIntervalMonths === 'number'
        ? record.nextIntervalMonths
        : null,
  };
};

const contextFromVehicle = (
  vehicle: {
    make: string;
    model: string;
    year?: number | null;
    type: string;
    currentMileage?: number | null;
    mileageUnit?: string;
  },
  lastOilChange: OilChangeSnapshot | null = null,
): AssistantContext => ({
  make: vehicle.make,
  model: vehicle.model,
  year: vehicle.year ?? null,
  type: vehicle.type,
  currentMileage: vehicle.currentMileage ?? null,
  mileageUnit: vehicle.mileageUnit ?? 'km',
  lastOilChange,
});

export const listConversations = async (ownerId: string, vehicleId: string) => {
  assertObjectId(vehicleId, 'vehiculo');
  const vehicle = await Vehicle.findById(vehicleId).lean();
  if (!vehicle) throw ApiError.notFound('El vehiculo no existe.');
  if (String(vehicle.ownerId) !== ownerId) {
    throw ApiError.forbidden('Este vehiculo no pertenece a tu cuenta.');
  }
  return AIConversation.find({ ownerId, vehicleId })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
};

export const createConversation = async (
  ownerId: string,
  vehicleId: string,
  title?: string,
) => {
  assertObjectId(vehicleId, 'vehiculo');
  const vehicle = await Vehicle.findById(vehicleId).lean();
  if (!vehicle) throw ApiError.notFound('El vehiculo no existe.');
  if (String(vehicle.ownerId) !== ownerId) {
    throw ApiError.forbidden('Este vehiculo no pertenece a tu cuenta.');
  }
  return AIConversation.create({
    ownerId: new Types.ObjectId(ownerId),
    vehicleId: vehicle._id,
    title: title?.trim().slice(0, 160) || 'Conversacion',
  });
};

export const getConversation = async (
  ownerId: string,
  conversationId: string,
) => {
  const conversation = await loadOwnedConversation(ownerId, conversationId);
  const messages = await AIMessage.find({ conversationId: conversation._id })
    .sort({ createdAt: 1 })
    .limit(500)
    .lean();
  return { conversation, messages };
};

export const sendAssistantMessage = async (input: {
  ownerId: string;
  conversationId: string;
  content: string;
}) => {
  const content = input.content.trim();
  if (content.length < 1 || content.length > MAX_MESSAGE_LENGTH) {
    throw ApiError.badRequest(
      `El mensaje debe tener entre 1 y ${MAX_MESSAGE_LENGTH} caracteres.`,
    );
  }
  const conversation = await loadOwnedConversation(
    input.ownerId,
    input.conversationId,
  );
  const vehicle = await Vehicle.findById(conversation.vehicleId);
  if (!vehicle) throw ApiError.notFound('El vehiculo no existe.');
  if (String(vehicle.ownerId) !== input.ownerId) {
    throw ApiError.forbidden('Este vehiculo no pertenece a tu cuenta.');
  }

  const history = await AIMessage.find({ conversationId: conversation._id })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();
  const orderedHistory: HistoryMessage[] = history
    .reverse()
    .map((message) => ({ role: message.role, content: message.content }));

  const userMessage = await AIMessage.create({
    conversationId: conversation._id,
    ownerId: conversation.ownerId,
    vehicleId: conversation.vehicleId,
    role: AI_MESSAGE_ROLES.USER,
    content,
  });

  const lastOilChange = await loadLastOilChange(vehicle._id);
  const reply = await generateReply(
    content,
    contextFromVehicle(vehicle, lastOilChange),
    orderedHistory,
  );

  const assistantMessage = await AIMessage.create({
    conversationId: conversation._id,
    ownerId: conversation.ownerId,
    vehicleId: conversation.vehicleId,
    role: AI_MESSAGE_ROLES.ASSISTANT,
    content: reply.content,
    draft: reply.draft,
    draftStatus: reply.draft ? AI_DRAFT_STATUSES.PENDING : null,
    sources: reply.sources,
    safety: reply.safety,
  });

  conversation.messageCount = (conversation.messageCount ?? 0) + 2;
  conversation.lastMessage = reply.content.slice(0, 500);
  if (!conversation.title || conversation.title === 'Conversacion') {
    conversation.title = content.slice(0, 80);
  }
  await conversation.save();

  return { conversation, userMessage, assistantMessage };
};

const loadOwnedAssistantMessage = async (
  ownerId: string,
  messageId: string,
) => {
  assertObjectId(messageId, 'mensaje');
  const message = await AIMessage.findById(messageId);
  if (!message) throw ApiError.notFound('El mensaje no existe.');
  if (String(message.ownerId) !== ownerId) {
    throw ApiError.forbidden('El mensaje no pertenece a tu cuenta.');
  }
  if (message.role !== AI_MESSAGE_ROLES.ASSISTANT) {
    throw ApiError.badRequest('Solo los mensajes del asistente tienen borradores.');
  }
  return message;
};

/**
 * Convierte un borrador en un mantenimiento real SOLO cuando el dueno llama
 * explicitamente a este endpoint. El asistente nunca guarda por si mismo.
 */
export const confirmAssistantDraft = async (
  ownerId: string,
  messageId: string,
) => {
  const message = await loadOwnedAssistantMessage(ownerId, messageId);
  if (!message.draft) {
    throw ApiError.unprocessable('El mensaje no tiene un borrador pendiente.');
  }
  if (message.draftStatus !== AI_DRAFT_STATUSES.PENDING) {
    throw ApiError.conflict('El borrador ya fue confirmado o cancelado.');
  }

  const draft = message.draft as MaintenanceDraft;
  const result = await createOwnerRecord(ownerId, String(message.vehicleId), {
    type: draft.type,
    description: draft.description,
    performedAt: draft.performedAt,
    mileageAtService: draft.mileageAtService ?? null,
    products: draft.products ?? [],
    parts: draft.parts ?? [],
    nextIntervalKm: draft.nextIntervalKm ?? null,
    nextIntervalMonths: draft.nextIntervalMonths ?? null,
  });

  message.draftStatus = AI_DRAFT_STATUSES.CONFIRMED;
  message.draftRecordId = result.record._id;
  await message.save();

  return { ...result, message };
};

export const cancelAssistantDraft = async (
  ownerId: string,
  messageId: string,
) => {
  const message = await loadOwnedAssistantMessage(ownerId, messageId);
  if (message.draftStatus !== AI_DRAFT_STATUSES.PENDING) {
    throw ApiError.conflict('El borrador ya fue confirmado o cancelado.');
  }
  message.draftStatus = AI_DRAFT_STATUSES.CANCELLED;
  await message.save();
  return message;
};

export interface AssistantDraftPatch {
  type?: MaintenanceType;
  description?: string;
  performedAt?: string;
  mileageAtService?: number | null;
  products?: MaintenanceProduct[];
  parts?: MaintenancePart[];
  nextIntervalKm?: number | null;
  nextIntervalMonths?: number | null;
  notes?: string | null;
}

/**
 * Permite corregir un borrador pendiente antes de confirmarlo. Sigue sin
 * guardar nada en el historial hasta que el dueno confirme.
 */
export const updateAssistantDraft = async (
  ownerId: string,
  messageId: string,
  patch: AssistantDraftPatch,
) => {
  const message = await loadOwnedAssistantMessage(ownerId, messageId);
  if (!message.draft) {
    throw ApiError.unprocessable('El mensaje no tiene un borrador editable.');
  }
  if (message.draftStatus !== AI_DRAFT_STATUSES.PENDING) {
    throw ApiError.conflict('Solo se puede editar un borrador pendiente.');
  }

  const current = message.draft as MaintenanceDraft;
  const next: MaintenanceDraft = {
    ...current,
    products: current.products ?? [],
    parts: current.parts ?? [],
  };

  if (patch.type !== undefined) {
    if (!Object.values(MAINTENANCE_TYPES).includes(patch.type)) {
      throw ApiError.badRequest('Tipo de mantenimiento no valido.');
    }
    next.type = patch.type;
  }
  if (patch.description !== undefined) {
    const description = patch.description.trim();
    if (description.length < 3 || description.length > 500) {
      throw ApiError.badRequest(
        'La descripcion debe tener entre 3 y 500 caracteres.',
      );
    }
    next.description = description;
  }
  if (patch.performedAt !== undefined) {
    const parsed = DateTime.fromISO(patch.performedAt);
    if (!parsed.isValid) {
      throw ApiError.badRequest('La fecha del mantenimiento no es valida.');
    }
    next.performedAt = parsed.toISODate() as string;
  }
  if (patch.mileageAtService !== undefined) {
    if (
      patch.mileageAtService !== null &&
      (!Number.isFinite(patch.mileageAtService) ||
        patch.mileageAtService < 0 ||
        patch.mileageAtService > 5_000_000)
    ) {
      throw ApiError.badRequest('El kilometraje del borrador no es valido.');
    }
    next.mileageAtService = patch.mileageAtService;
  }
  if (patch.products !== undefined) next.products = patch.products;
  if (patch.parts !== undefined) next.parts = patch.parts;
  if (patch.nextIntervalKm !== undefined) {
    next.nextIntervalKm = patch.nextIntervalKm;
  }
  if (patch.nextIntervalMonths !== undefined) {
    next.nextIntervalMonths = patch.nextIntervalMonths;
  }
  if (patch.notes !== undefined) {
    next.notes = patch.notes?.trim().slice(0, 500) ?? null;
  }

  message.draft = next as never;
  message.markModified('draft');
  await message.save();
  return message;
};

export const deleteConversation = async (
  ownerId: string,
  conversationId: string,
) => {
  const conversation = await loadOwnedConversation(ownerId, conversationId);
  await AIMessage.deleteMany({ conversationId: conversation._id });
  await conversation.deleteOne();
  return { id: String(conversation._id) };
};

export const listSuggestedQuestions = async (
  ownerId: string,
  vehicleId: string,
): Promise<AssistantSuggestedQuestion[]> => {
  assertObjectId(vehicleId, 'vehiculo');
  const vehicle = await Vehicle.findById(vehicleId).lean();
  if (!vehicle) throw ApiError.notFound('El vehiculo no existe.');
  if (String(vehicle.ownerId) !== ownerId) {
    throw ApiError.forbidden('Este vehiculo no pertenece a tu cuenta.');
  }
  const label = `${vehicle.make} ${vehicle.model}${
    vehicle.year ? ` ${vehicle.year}` : ''
  }`;
  const mileage =
    vehicle.currentMileage != null
      ? ` a los ${vehicle.currentMileage.toLocaleString()} km`
      : '';
  return [
    {
      id: 'log-oil',
      text: `Registre cambio de aceite${mileage}`,
      kind: 'log',
    },
    {
      id: 'log-brakes',
      text: `Registre cambio de pastillas de freno${mileage}`,
      kind: 'log',
    },
    {
      id: 'interval-oil',
      text: `¿Cuando toca el proximo cambio de aceite de mi ${label} segun el que registre?`,
      kind: 'interval',
    },
    {
      id: 'symptom-brakes',
      text: 'Escucho un ruido al frenar, ¿que deberia revisar?',
      kind: 'symptom',
    },
    {
      id: 'cost',
      text: `¿Cuanto cuesta un mantenimiento preventivo para mi ${label}?`,
      kind: 'cost',
    },
    {
      id: 'sources',
      text: '¿Que fuentes tienes sobre el mantenimiento de este vehiculo?',
      kind: 'general',
    },
  ];
};
