import { Ionicons } from '@expo/vector-icons';
import type {
  AIConversation,
  AssistantMessage,
  MaintenanceType,
  Vehicle,
  VehiclePhotoView,
} from '@skillfinder/shared';
import {
  AI_DRAFT_STATUSES,
  MAINTENANCE_RECOMMENDATION_STATUS_LABELS,
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_TYPES,
  MAINTENANCE_TYPE_LABELS,
  REQUIRED_VEHICLE_PHOTO_VIEWS,
  VEHICLE_3D_STATUS_LABELS,
  VEHICLE_PHOTO_VIEWS,
  VEHICLE_PHOTO_VIEW_LABELS,
} from '@skillfinder/shared';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { assistantApi, vehiclesApi } from '../../api/services';
import type { MaintenancePayload, PlateOcrResponse } from '../../api/types';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  Divider,
  EmptyState,
  ErrorNotice,
  Input,
  KeyValue,
  LoadingView,
  Muted,
  Row,
  Screen,
  SectionTitle,
  Title,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { RootScreenProps } from '../../navigation/types';
import {
  StatusLight,
  statusLevelFromRemaining,
  type StatusLevel,
} from '../../components/StatusLight';
import { MaintenanceHealthBar } from '../../components/MaintenanceHealthBar';
import { Vehicle3DViewer } from '../../components/Vehicle3DViewer';
import { colors, radius, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { formatDate, formatDateTime, todayIso } from '../../utils/format';
import {
  imageFormData,
  pickCameraImage,
  pickGalleryImage,
  validateImageAsset,
} from '../../utils/files';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

const maintenanceTypes = Object.values(MAINTENANCE_TYPES) as MaintenanceType[];

interface MaintenanceFieldCopy {
  label: string;
  placeholder: string;
  brandLabel: string;
  brandPlaceholder: string;
}

interface MaintenanceFieldConfig {
  descriptionPlaceholder: string;
  product: MaintenanceFieldCopy | null;
  part: MaintenanceFieldCopy | null;
  nextKmLabel: string;
  nextKmHint: string;
  nextMonthsLabel: string;
  nextMonthsHint: string;
}

const fieldCopy = (
  label: string,
  placeholder: string,
  brandLabel: string,
  brandPlaceholder: string,
): MaintenanceFieldCopy => ({ label, placeholder, brandLabel, brandPlaceholder });

const DEFAULT_INTERVAL_HINT =
  'Sugerencia editable. Ajustala al intervalo del manual o al que indique el profesional.';

const DEFAULT_MAINTENANCE_FIELDS: MaintenanceFieldConfig = {
  descriptionPlaceholder: 'Describe el trabajo realizado',
  product: fieldCopy('Producto', 'Producto utilizado', 'Marca del producto', 'Marca'),
  part: fieldCopy('Repuesto', 'Repuesto utilizado', 'Marca / referencia', 'Referencia'),
  nextKmLabel: 'Proximo intervalo (km)',
  nextKmHint: DEFAULT_INTERVAL_HINT,
  nextMonthsLabel: 'Proximo intervalo (meses)',
  nextMonthsHint: DEFAULT_INTERVAL_HINT,
};

const maintenanceFields = (
  overrides: Partial<MaintenanceFieldConfig>,
): MaintenanceFieldConfig => ({ ...DEFAULT_MAINTENANCE_FIELDS, ...overrides });

/**
 * Copia y campos visibles por tipo de mantenimiento. Evita mostrar "aceite" y
 * "filtro de aceite" cuando el trabajo registrado es, por ejemplo, neumaticos.
 */
const MAINTENANCE_FIELD_CONFIG: Record<MaintenanceType, MaintenanceFieldConfig> = {
  oil_change: maintenanceFields({
    descriptionPlaceholder: 'Cambio de aceite y filtro de aceite',
    product: fieldCopy('Aceite', 'Aceite 5W-30 sintetico', 'Marca / viscosidad', 'Mobil 5W-30'),
    part: fieldCopy('Filtro de aceite', 'Filtro de aceite', 'Marca / referencia', 'OEM 90915'),
    nextKmLabel: 'Proximo cambio de aceite (km)',
  }),
  oil_filter: maintenanceFields({
    descriptionPlaceholder: 'Cambio de filtro de aceite',
    product: null,
    part: fieldCopy('Filtro de aceite', 'Filtro de aceite', 'Marca / referencia', 'OEM 90915'),
  }),
  air_filter: maintenanceFields({
    descriptionPlaceholder: 'Cambio de filtro de aire',
    product: null,
    part: fieldCopy('Filtro de aire', 'Filtro de aire', 'Marca / referencia', 'Mann C25114'),
  }),
  fuel_filter: maintenanceFields({
    descriptionPlaceholder: 'Cambio de filtro de combustible',
    product: null,
    part: fieldCopy('Filtro de combustible', 'Filtro de combustible', 'Marca / referencia', 'OEM 23390'),
  }),
  brakes: maintenanceFields({
    descriptionPlaceholder: 'Cambio de pastillas o discos de freno',
    product: null,
    part: fieldCopy('Pastillas / discos', 'Pastillas delanteras, discos, tambor...', 'Marca / referencia', 'Brembo P83025'),
    nextKmLabel: 'Proximo control de frenos (km)',
    nextKmHint: 'Registra solo el intervalo indicado por el manual o el profesional.',
  }),
  tires: maintenanceFields({
    descriptionPlaceholder: 'Cambio o rotacion de neumaticos',
    product: null,
    part: fieldCopy('Neumatico', '205/55 R16 91V', 'Marca / modelo', 'Michelin Primacy 4'),
    nextKmLabel: 'Proxima rotacion / cambio (km)',
    nextKmHint: 'Ej. rotacion cada 10.000 km si el fabricante o el gomero lo indican.',
    nextMonthsLabel: 'Proximo control (meses)',
    nextMonthsHint: 'Opcional. Revisa presion y desgaste sin inventar un intervalo.',
  }),
  battery: maintenanceFields({
    descriptionPlaceholder: 'Cambio de bateria',
    product: null,
    part: fieldCopy('Bateria', '12V 60Ah 540A', 'Marca / amperaje', 'Bosch S4 60Ah'),
    nextKmLabel: 'Proximo control (km)',
    nextKmHint: 'La bateria suele controlarse por fecha y uso, no solo por kilometraje.',
    nextMonthsLabel: 'Proximo control (meses)',
    nextMonthsHint: 'Ej. revision a los 24 meses si el fabricante lo indica.',
  }),
  electrical: maintenanceFields({
    descriptionPlaceholder: 'Diagnostico o reparacion del sistema electrico',
    product: null,
    part: fieldCopy('Componente electrico', 'Alternador, motor de arranque, sensor...', 'Marca / referencia', 'Referencia'),
  }),
  spark_plugs: maintenanceFields({
    descriptionPlaceholder: 'Cambio de bujias',
    product: null,
    part: fieldCopy('Bujias', 'Bujia de iridio / platino', 'Marca / referencia', 'NGK ILZKR7B11'),
    nextKmLabel: 'Proximo cambio de bujias (km)',
  }),
  coolant: maintenanceFields({
    descriptionPlaceholder: 'Cambio de refrigerante',
    product: fieldCopy('Refrigerante', 'Refrigerante organico 50/50', 'Marca / especificacion', 'G12++'),
    part: null,
    nextMonthsLabel: 'Proximo cambio (meses)',
    nextMonthsHint: 'Usa el intervalo del manual del vehiculo.',
  }),
  brake_fluid: maintenanceFields({
    descriptionPlaceholder: 'Cambio de liquido de frenos',
    product: fieldCopy('Liquido de frenos', 'DOT 4', 'Marca / especificacion', 'DOT 4 LV'),
    part: null,
    nextMonthsLabel: 'Proximo cambio (meses)',
    nextMonthsHint: 'Ej. cada 24 meses si el fabricante lo indica.',
  }),
  engine: maintenanceFields({
    descriptionPlaceholder: 'Reparacion o mantenimiento del motor',
    product: null,
    part: fieldCopy('Componente de motor', 'Junta, correa, bomba de agua...', 'Marca / referencia', 'Referencia'),
  }),
  transmission: maintenanceFields({
    descriptionPlaceholder: 'Mantenimiento o reparacion de transmision',
    product: fieldCopy('Aceite de transmision', 'ATF / aceite de caja', 'Marca / especificacion', 'Especificacion'),
    part: fieldCopy('Kit / filtro', 'Filtro de transmision', 'Marca / referencia', 'Referencia'),
    nextKmLabel: 'Proximo cambio (km)',
  }),
  suspension: maintenanceFields({
    descriptionPlaceholder: 'Reparacion o cambio de suspension',
    product: null,
    part: fieldCopy('Componente de suspension', 'Amortiguador, buje, rotula...', 'Marca / referencia', 'Referencia'),
  }),
  bodywork: maintenanceFields({
    descriptionPlaceholder: 'Trabajo de chaperia o pintura',
    product: fieldCopy('Pintura / material', 'Pintura, masilla, lija...', 'Marca / codigo de color', 'Codigo de color'),
    part: fieldCopy('Panel / repuesto', 'Guardafango, puerta, parachoque...', 'Marca / referencia', 'Referencia'),
  }),
  diagnosis: maintenanceFields({
    descriptionPlaceholder: 'Diagnostico realizado y hallazgos',
    product: null,
    part: null,
    nextKmLabel: 'Proximo control (km)',
    nextKmHint: 'Opcional. Indica solo lo que el diagnostico recomiende.',
  }),
  general: maintenanceFields({
    descriptionPlaceholder: 'Mantenimiento general realizado',
  }),
  other: maintenanceFields({
    descriptionPlaceholder: 'Describe el trabajo realizado',
  }),
};

const maintenanceFieldsFor = (type: MaintenanceType): MaintenanceFieldConfig =>
  MAINTENANCE_FIELD_CONFIG[type] ?? DEFAULT_MAINTENANCE_FIELDS;


const maintenanceTone = (status: string): Tone => {
  if (status === 'confirmed') return 'success';
  if (status === 'pending_owner_confirmation') return 'warning';
  if (status === 'rejected' || status === 'cancelled') return 'danger';
  return 'neutral';
};

const modelTone = (status?: string | null): Tone => {
  if (status === 'ready') return 'success';
  if (status === 'processing') return 'info';
  if (status === 'failed') return 'danger';
  return 'warning';
};

const reminderTone = (status: string): Tone => {
  if (status === 'overdue') return 'danger';
  if (status === 'due') return 'warning';
  if (status === 'upcoming') return 'success';
  return 'neutral';
};

/**
 * Nivel visual combinando kilometros y dias restantes. Se usa en recordatorios,
 * historial y ficha del vehiculo para mostrar los cinco estados del semaforo.
 */
const maintenanceLevel = (
  remainingKm?: number | null,
  remainingDays?: number | null,
  status?: string | null,
): StatusLevel => statusLevelFromRemaining(remainingKm, remainingDays, status);

/** Color aproximado del vehiculo para el indicador visual del garaje. */
const vehicleColorHex = (value?: string | null): string => {
  const color = (value ?? '').toLowerCase();
  if (!color) return colors.textSoft;
  if (/blanco|perla/.test(color)) return '#F4F6F3';
  if (/negro/.test(color)) return '#161A17';
  if (/plata|plateado/.test(color)) return '#C7CDD1';
  if (/gris/.test(color)) return '#8A9290';
  if (/rojo|vino|bordo/.test(color)) return '#C72222';
  if (/azul marino/.test(color)) return '#17305E';
  if (/azul|celeste/.test(color)) return '#1F5FA8';
  if (/verde/.test(color)) return '#238A4A';
  if (/amarillo/.test(color)) return '#E8C531';
  if (/naranja/.test(color)) return '#E8792A';
  if (/dorado/.test(color)) return '#C9A74B';
  if (/marron|cafe/.test(color)) return '#7A5235';
  if (/beige|crema/.test(color)) return '#D9C9A3';
  if (/rosa/.test(color)) return '#D77AA0';
  if (/morado|purpura|violeta/.test(color)) return '#7442A8';
  if (/turquesa/.test(color)) return '#2FA8A0';
  if (/cobre/.test(color)) return '#B46B45';
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  return colors.textSoft;
};

const vehicleTitle = (vehicle: Vehicle): string =>
  [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ');

const extraViews: VehiclePhotoView[] = [
  VEHICLE_PHOTO_VIEWS.FRONT_LEFT,
  VEHICLE_PHOTO_VIEWS.FRONT_RIGHT,
  VEHICLE_PHOTO_VIEWS.REAR_LEFT,
  VEHICLE_PHOTO_VIEWS.REAR_RIGHT,
  VEHICLE_PHOTO_VIEWS.ROOF,
  VEHICLE_PHOTO_VIEWS.INTERIOR,
  VEHICLE_PHOTO_VIEWS.DETAIL,
];

const captureGuides: Partial<Record<VehiclePhotoView, string>> = {
  front:
    'De frente al vehiculo, con las cuatro esquinas visibles y el vehiculo completo dentro del encuadre.',
  right:
    'Lado derecho completo, a la misma altura y con buena luz. Evita sombras duras.',
  rear:
    'Parte trasera completa, incluyendo parachoques y placa si es visible.',
  left:
    'Lado izquierdo completo, sin recortar ruedas ni espejos.',
  front_left: 'Vista 3/4 delantera izquierda para mejorar la reconstruccion.',
  front_right: 'Vista 3/4 delantera derecha para mejorar la reconstruccion.',
  rear_left: 'Vista 3/4 trasera izquierda para mejorar la reconstruccion.',
  rear_right: 'Vista 3/4 trasera derecha para mejorar la reconstruccion.',
  roof: 'Techo completo desde una posicion elevada y segura.',
  interior: 'Interior iluminado, sin personas ni documentos sensibles.',
  detail: 'Detalle util (motor, llanta, dano) con enfoque nitido.',
  plate: 'Acerca la camara a la placa, sin reflejos ni sombras sobre los caracteres.',
};

const confidenceLabel = (value: string): string => {
  if (value === 'high') return 'Alta';
  if (value === 'medium') return 'Media';
  if (value === 'low') return 'Baja';
  return 'Sin dato';
};

export const GarageListScreen: React.FC = () => {
  const navigation = useNavigation<RootScreenProps<'VehicleDetail'>['navigation']>();
  const vehicles = useAsync(() => vehiclesApi.list(), []);
  const items = vehicles.data?.items ?? [];
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const featured = items.find((vehicle) => vehicle.id === featuredId) ?? items[0] ?? null;
  const [quickMileage, setQuickMileage] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const latestRecords = useAsync(
    () =>
      featured
        ? vehiclesApi.maintenance(featured.id, true)
        : Promise.resolve(null),
    [featured?.id],
  );
  const latestRecord = latestRecords.data?.items?.[0] ?? null;

  useEffect(() => {
    setQuickMileage('');
    setQuickError(null);
  }, [featuredId]);

  const saveQuickMileage = async (allowLowerMileage = false) => {
    if (!featured || !quickMileage.trim()) return;
    const value = Number(quickMileage);
    if (!Number.isFinite(value) || value < 0) {
      setQuickError('Ingresa un kilometraje valido.');
      return;
    }
    setQuickBusy(true);
    setQuickError(null);
    try {
      await vehiclesApi.updateMileage(featured.id, value, allowLowerMileage);
      setQuickMileage('');
      await vehicles.reload();
    } catch (caught) {
      if (
        (caught as { status?: number }).status === 409 &&
        !allowLowerMileage
      ) {
        Alert.alert(
          'Kilometraje menor al registrado',
          'El kilometraje ingresado es menor al actual. Si es una correccion, confirma para guardarlo.',
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Es una correccion',
              onPress: () => void saveQuickMileage(true),
            },
          ],
        );
      } else {
        setQuickError(errorMessage(caught));
      }
    } finally {
      setQuickBusy(false);
    }
  };

  return (
    <Screen scroll>
      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Title>Mi garaje</Title>
            <Muted>
              Tus vehiculos, fotos, mantenimiento y recordatorios en un solo
              lugar.
            </Muted>
          </View>
          <Ionicons name="car-sport-outline" size={32} color={colors.primary} />
        </Row>
        <Row style={{ gap: spacing.sm }}>
          <Button
            title="Agregar vehiculo"
            icon="add-circle-outline"
            onPress={() => navigation.navigate('VehicleForm')}
            style={{ flex: 1 }}
          />
          <Button
            title="Modelo 3D"
            icon="cube-outline"
            variant="secondary"
            onPress={() =>
              featured
                ? navigation.navigate('Vehicle3D', { id: featured.id })
                : navigation.navigate('VehicleForm')
            }
            style={{ flex: 1 }}
          />
        </Row>
      </Card>

      {featured ? (
        <Card style={styles.garage3dCard}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.blockEyebrow}>TU AUTO EN 3D</Text>
              <Text style={styles.garage3dTitle}>{vehicleTitle(featured)}</Text>
              <Text style={styles.smallMuted}>
                {featured.plate ? `Placa ${featured.plate}` : 'Sin placa'} ·{' '}
                {featured.currentMileage != null
                  ? `${featured.currentMileage.toLocaleString()} ${featured.mileageUnit}`
                  : 'Kilometraje sin registrar'}
              </Text>
            </View>
            {featured.model3d ? (
              <Badge
                tone={modelTone(featured.model3d.status)}
                label={
                  VEHICLE_3D_STATUS_LABELS[featured.model3d.status] ??
                  featured.model3d.status
                }
              />
            ) : (
              <Badge tone="neutral" label="Sin modelo 3D" />
            )}
          </Row>

          {items.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.sm }}
            >
              {items.map((vehicle) => (
                <Chip
                  key={vehicle.id}
                  label={[vehicle.make, vehicle.model].filter(Boolean).join(' ')}
                  selected={vehicle.id === featured.id}
                  onPress={() => setFeaturedId(vehicle.id)}
                />
              ))}
            </ScrollView>
          ) : null}

          {featured.model3d?.modelUrl ? (
            <Vehicle3DViewer
              modelUrl={featured.model3d.modelUrl}
              previewUrl={featured.model3d.previewUrl}
              plate={featured.plate}
              height={240}
              showControls={false}
            />
          ) : featured.model3d?.previewUrl ? (
            <Vehicle3DViewer
              previewUrl={featured.model3d.previewUrl}
              height={240}
            />
          ) : featured.primaryPhotoUrl ? (
            <Image
              source={{ uri: featured.primaryPhotoUrl }}
              style={styles.featuredPhoto}
            />
          ) : (
            <View style={styles.featuredEmpty}>
              <Ionicons
                name={featured.type === 'motorcycle' ? 'bicycle-outline' : 'car-sport-outline'}
                size={34}
                color={colors.primary}
              />
              <Text style={styles.smallMuted}>
                Captura las 4 vistas de tu vehiculo para generar su modelo 3D.
              </Text>
            </View>
          )}

          <MaintenanceHealthBar
            reminder={featured.nextReminder}
            showHint
          />

          {!featured.nextReminder && latestRecord ? (
            <Button
              title="Programar proximo servicio"
              icon="calendar-outline"
              variant="secondary"
              onPress={() =>
                navigation.navigate('MaintenanceForm', {
                  vehicleId: featured.id,
                  recordId: latestRecord.id,
                })
              }
            />
          ) : null}

          <View style={{ gap: spacing.sm }}>
            <Input
              label="Actualizar kilometraje"
              value={quickMileage}
              onChangeText={setQuickMileage}
              keyboardType="number-pad"
              placeholder={
                featured.currentMileage != null
                  ? String(featured.currentMileage)
                  : '45000'
              }
              hint="Registra los km actuales para recalcular la barra de mantenimiento."
            />
            {quickError ? (
              <Text style={styles.warning}>{quickError}</Text>
            ) : null}
            <Button
              title="Guardar kilometraje"
              icon="speedometer-outline"
              small
              loading={quickBusy}
              disabled={!quickMileage.trim()}
              onPress={() => void saveQuickMileage()}
            />
          </View>

          <Row style={{ gap: spacing.sm }}>
            <Button
              title="Registrar mantenimiento"
              icon="build-outline"
              onPress={() =>
                navigation.navigate('MaintenanceForm', {
                  vehicleId: featured.id,
                })
              }
              style={{ flex: 1 }}
            />
            <Button
              title="Ver ficha"
              icon="car-outline"
              variant="secondary"
              onPress={() =>
                navigation.navigate('VehicleDetail', { id: featured.id })
              }
              style={{ flex: 1 }}
            />
          </Row>
        </Card>
      ) : null}

      {vehicles.loading && !vehicles.data ? <LoadingView /> : null}
      {vehicles.error ? (
        <ErrorNotice
          message={vehicles.error}
          onRetry={() => void vehicles.reload()}
        />
      ) : null}

      {!vehicles.loading && items.length === 0 ? (
        <EmptyState
          icon="car-outline"
          title="Tu garaje esta vacio"
          message="Agrega tu primer vehiculo para llevar su historial y programar recordatorios."
          actionTitle="Agregar vehiculo"
          onAction={() => navigation.navigate('VehicleForm')}
        />
      ) : null}

      {items.map((vehicle) => (
        <Card
          key={vehicle.id}
          onPress={() =>
            navigation.navigate('VehicleDetail', { id: vehicle.id })
          }
          style={{ gap: spacing.sm }}
        >
          <Row style={{ gap: spacing.md, alignItems: 'center' }}>
            {vehicle.primaryPhotoUrl ? (
              <Image
                source={{ uri: vehicle.primaryPhotoUrl }}
                style={styles.thumb}
              />
            ) : (
              <View style={styles.thumbPlaceholder}>
                <Ionicons
                  name={
                    vehicle.type === 'motorcycle'
                      ? 'bicycle-outline'
                      : 'car-outline'
                  }
                  size={26}
                  color={colors.primary}
                />
              </View>
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.bold}>{vehicleTitle(vehicle)}</Text>
              <Text style={styles.smallMuted}>
                {vehicle.plate ? `Placa ${vehicle.plate}` : 'Sin placa'} ·{' '}
                {vehicle.currentMileage != null
                  ? `${vehicle.currentMileage.toLocaleString()} ${vehicle.mileageUnit}`
                  : 'Kilometraje sin registrar'}
              </Text>
              <Row style={{ gap: spacing.xs, flexWrap: 'wrap' }}>
                <Badge
                  tone={
                    vehicle.requiredViewsComplete ? 'success' : 'warning'
                  }
                  label={
                    vehicle.requiredViewsComplete
                      ? '4 vistas completas'
                      : 'Faltan vistas'
                  }
                />
                {vehicle.model3d ? (
                  <Badge
                    tone={modelTone(vehicle.model3d.status)}
                    label={
                      VEHICLE_3D_STATUS_LABELS[vehicle.model3d.status] ??
                      vehicle.model3d.status
                    }
                  />
                ) : null}
              </Row>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textMuted}
            />
          </Row>
          <MaintenanceHealthBar reminder={vehicle.nextReminder} compact />
          {vehicle.nextReminder?.label ? (
            <Text style={styles.smallMuted} numberOfLines={1}>
              {vehicle.nextReminder.label}
            </Text>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
};

export const AssistantHomeScreen: React.FC = () => {
  const navigation = useNavigation<
    RootScreenProps<'AssistantChat'>['navigation']
  >();
  const vehicles = useAsync(() => vehiclesApi.list(), []);
  const items = vehicles.data?.items ?? [];

  return (
    <Screen scroll>
      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Title>Asistente</Title>
            <Muted>
              Consulta sintomas, intervalos de mantenimiento y dudas sobre tus
              vehiculos. El asistente responde en espanol y no guarda nada sin
              tu confirmacion.
            </Muted>
          </View>
          <Ionicons
            name="chatbubbles-outline"
            size={32}
            color={colors.primary}
          />
        </Row>
        <Muted>
          Elige el vehiculo sobre el que quieres preguntar para abrir una
          conversacion privada.
        </Muted>
      </Card>

      {vehicles.loading && !vehicles.data ? <LoadingView /> : null}
      {vehicles.error ? (
        <ErrorNotice
          message={vehicles.error}
          onRetry={() => void vehicles.reload()}
        />
      ) : null}

      {!vehicles.loading && items.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="Necesitas un vehiculo"
          message="Agrega un vehiculo a tu garaje para conversar con el asistente sobre su mantenimiento."
          actionTitle="Agregar vehiculo"
          onAction={() => navigation.navigate('VehicleForm')}
        />
      ) : null}

      {items.map((vehicle) => (
        <Card key={vehicle.id} style={{ gap: spacing.sm }}>
          <Row style={{ alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>{vehicleTitle(vehicle)}</Text>
              <Text style={styles.smallMuted}>
                {vehicle.plate ? `Placa ${vehicle.plate}` : 'Sin placa'} ·{' '}
                {vehicle.currentMileage != null
                  ? `${vehicle.currentMileage.toLocaleString()} ${vehicle.mileageUnit}`
                  : 'Kilometraje sin registrar'}
              </Text>
            </View>
            {vehicle.nextReminder ? (
              <StatusLight
                level={maintenanceLevel(
                  vehicle.nextReminder.remainingKm,
                  vehicle.nextReminder.remainingDays,
                  vehicle.nextReminder.status,
                )}
              />
            ) : null}
          </Row>
          <Button
            title="Abrir asistente"
            icon="chatbubbles-outline"
            variant="secondary"
            small
            onPress={() =>
              navigation.navigate('AssistantChat', { vehicleId: vehicle.id })
            }
          />
        </Card>
      ))}
    </Screen>
  );
};

export const VehicleFormScreen: React.FC<RootScreenProps<'VehicleForm'>> = ({
  route,
  navigation,
}) => {
  const editingId = route.params?.id;
  const existing = useAsync(
    () => (editingId ? vehiclesApi.get(editingId) : Promise.resolve(null)),
    [editingId],
  );
  const [type, setType] = useState<'car' | 'motorcycle'>('car');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [variant, setVariant] = useState('');
  const [color, setColor] = useState('');
  const [plate, setPlate] = useState('');
  const [mileage, setMileage] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [engine, setEngine] = useState('');
  const [vin, setVin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  useEffect(() => {
    const vehicle = existing.data;
    if (!vehicle || loadedId === vehicle.id) return;
    setLoadedId(vehicle.id);
    setType(vehicle.type);
    setMake(vehicle.make);
    setModel(vehicle.model);
    setYear(vehicle.year ? String(vehicle.year) : '');
    setVariant(vehicle.variant ?? '');
    setColor(vehicle.color ?? '');
    setPlate(vehicle.plate ?? '');
    setMileage(
      vehicle.currentMileage != null ? String(vehicle.currentMileage) : '',
    );
    setFuelType(vehicle.fuelType ?? '');
    setEngine(vehicle.engine ?? '');
    setVin(vehicle.vin ?? '');
  }, [existing.data, loadedId]);

  const submit = async () => {
    if (!make.trim() || !model.trim()) {
      setError('Marca y modelo son obligatorios.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        type,
        make: make.trim(),
        model: model.trim(),
        year: year ? Number(year) : null,
        variant: variant.trim() || null,
        color: color.trim() || null,
        plate: plate.trim() || null,
        currentMileage: mileage ? Number(mileage) : null,
        fuelType: fuelType.trim() || null,
        engine: engine.trim() || null,
        vin: vin.trim() || null,
      };
      const saved = editingId
        ? await vehiclesApi.update(editingId, payload)
        : await vehiclesApi.create(payload);
      navigation.replace('VehicleDetail', { id: saved.id });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (existing.loading && editingId) return <LoadingView />;

  return (
    <Screen scroll>
      <Title>{editingId ? 'Editar vehiculo' : 'Nuevo vehiculo'}</Title>
      <Muted>
        La placa y el VIN son datos privados. Solo se comparten si tu lo
        autorizas al reservar.
      </Muted>
      {error ? <ErrorNotice message={error} /> : null}

      <SectionTitle>Tipo</SectionTitle>
      <Row style={{ gap: spacing.sm }}>
        <Chip
          label="Auto"
          selected={type === 'car'}
          onPress={() => setType('car')}
        />
        <Chip
          label="Moto"
          selected={type === 'motorcycle'}
          onPress={() => setType('motorcycle')}
        />
      </Row>

      <SectionTitle>Datos del vehiculo</SectionTitle>
      <Card style={{ gap: spacing.md }}>
        <Input label="Marca" value={make} onChangeText={setMake} placeholder="Toyota" />
        <Input label="Modelo" value={model} onChangeText={setModel} placeholder="Corolla" />
        <Row style={{ gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Ano"
              value={year}
              onChangeText={setYear}
              keyboardType="number-pad"
              placeholder="2018"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Version"
              value={variant}
              onChangeText={setVariant}
              placeholder="Opcional"
            />
          </View>
        </Row>
        <Row style={{ gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input label="Color" value={color} onChangeText={setColor} placeholder="Gris" />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Placa"
              value={plate}
              onChangeText={setPlate}
              autoCapitalize="characters"
              placeholder="ABC123"
            />
          </View>
        </Row>
        <Input
          label="Kilometraje actual (km)"
          value={mileage}
          onChangeText={setMileage}
          keyboardType="number-pad"
          placeholder="45000"
        />
        <Row style={{ gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Combustible"
              value={fuelType}
              onChangeText={setFuelType}
              placeholder="Gasolina"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Motor"
              value={engine}
              onChangeText={setEngine}
              placeholder="1.8"
            />
          </View>
        </Row>
        <Input
          label="VIN (opcional)"
          value={vin}
          onChangeText={setVin}
          autoCapitalize="characters"
          hint="Dato privado. No se muestra en el perfil publico."
        />
      </Card>

      <Button
        title={editingId ? 'Guardar cambios' : 'Crear vehiculo'}
        loading={busy}
        onPress={submit}
        style={{ marginTop: spacing.lg }}
      />
    </Screen>
  );
};

export const VehicleDetailScreen: React.FC<RootScreenProps<'VehicleDetail'>> = ({
  route,
  navigation,
}) => {
  const vehicle = useAsync(() => vehiclesApi.get(route.params.id), [route.params.id]);
  const maintenance = useAsync(
    () => vehiclesApi.maintenance(route.params.id, true),
    [route.params.id],
  );
  const reminders = useAsync(
    () => vehiclesApi.reminders(route.params.id),
    [route.params.id],
  );
  const [mileage, setMileage] = useState('');
  const [plate, setPlate] = useState('');
  const [platePublic, setPlatePublic] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plateScanBusy, setPlateScanBusy] = useState<
    'camera' | 'library' | null
  >(null);
  const [plateSuggestion, setPlateSuggestion] =
    useState<PlateOcrResponse | null>(null);
  const [identifyBusy, setIdentifyBusy] = useState(false);
  const [applySuggestionBusy, setApplySuggestionBusy] = useState(false);

  const data = vehicle.data;
  const records = maintenance.data?.items ?? [];
  const pending = records.filter(
    (record) => record.status === 'pending_owner_confirmation',
  );
  const confirmed = records.filter(
    (record) => record.status !== 'pending_owner_confirmation',
  );

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await Promise.all([vehicle.reload(), maintenance.reload(), reminders.reload()]);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const saveMileage = async (allowLowerMileage: boolean) => {
    if (!mileage) return;
    setBusy('mileage');
    setError(null);
    try {
      await vehiclesApi.updateMileage(
        route.params.id,
        Number(mileage),
        allowLowerMileage,
      );
      setMileage('');
      await Promise.all([
        vehicle.reload(),
        maintenance.reload(),
        reminders.reload(),
      ]);
    } catch (caught) {
      if (
        (caught as { status?: number }).status === 409 &&
        !allowLowerMileage
      ) {
        Alert.alert(
          'Kilometraje menor al registrado',
          'El kilometraje ingresado es menor al actual. Si es una correccion, confirma para guardarlo.',
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Es una correccion',
              onPress: () => void saveMileage(true),
            },
          ],
        );
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(null);
    }
  };

  const scanPlate = async (source: 'camera' | 'library') => {
    setError(null);
    setPlateScanBusy(source);
    try {
      const asset =
        source === 'camera'
          ? await pickCameraImage()
          : await pickGalleryImage();
      if (!asset) return;
      validateImageAsset(asset, { minWidth: 480, minHeight: 320 });
      const form = imageFormData(asset, 'file', {
        view: 'plate',
        purpose: 'plate',
      });
      const result = await vehiclesApi.ocrPlate(route.params.id, form);
      setPlateSuggestion(result);
      await vehicle.reload();
      if (!result.available) {
        Alert.alert(
          'Lectura de placa no disponible',
          result.notes ??
            'No se pudo leer la placa. Escribela manualmente o intenta con otra foto.',
        );
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPlateScanBusy(null);
    }
  };

  const identifyWithPhotos = async () => {
    setError(null);
    setIdentifyBusy(true);
    try {
      const suggestion = await vehiclesApi.identify(route.params.id);
      await vehicle.reload();
      Alert.alert(
        suggestion.available
          ? 'Sugerencia de identificacion'
          : 'Identificacion no disponible',
        suggestion.notes ??
          (suggestion.available
            ? 'Revisa los datos sugeridos antes de aplicarlos.'
            : 'Completa los datos manualmente.'),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIdentifyBusy(false);
    }
  };

  const applyIdentification = async () => {
    const suggestion = vehicle.data?.identificationSuggestion;
    if (!suggestion?.available) return;
    setError(null);
    setApplySuggestionBusy(true);
    try {
      await vehiclesApi.update(route.params.id, {
        ...(suggestion.make ? { make: suggestion.make } : {}),
        ...(suggestion.model ? { model: suggestion.model } : {}),
        ...(suggestion.type ? { type: suggestion.type } : {}),
        ...(suggestion.color ? { color: suggestion.color } : {}),
        ...(suggestion.year ? { year: suggestion.year } : {}),
      });
      await vehicle.reload();
      Alert.alert(
        'Datos aplicados',
        'Revisa la ficha del vehiculo y corrige cualquier dato que no coincida.',
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setApplySuggestionBusy(false);
    }
  };

  if (vehicle.loading && !data) return <LoadingView />;
  if (vehicle.error || !data) {
    return (
      <Screen>
        <ErrorNotice
          message={vehicle.error ?? 'Vehiculo no encontrado.'}
          onRetry={() => void vehicle.reload()}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Card style={{ gap: spacing.md }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Title>{vehicleTitle(data)}</Title>
          <Badge
            tone={data.status === 'active' ? 'success' : 'neutral'}
            label={
              data.status === 'active'
                ? 'Activo'
                : data.status === 'sold'
                  ? 'Vendido'
                  : 'Archivado'
            }
          />
        </Row>
        <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
          <Badge
            tone={data.requiredViewsComplete ? 'success' : 'warning'}
            label={`${data.photoCount} fotos`}
          />
          <Badge
            tone={data.requiredViewsComplete ? 'success' : 'warning'}
            label={
              data.requiredViewsComplete
                ? '4 vistas obligatorias completas'
                : 'Faltan vistas obligatorias'
            }
          />
          {data.model3d ? (
            <Badge
              tone={modelTone(data.model3d.status)}
              label={
                VEHICLE_3D_STATUS_LABELS[data.model3d.status] ??
                data.model3d.status
              }
            />
          ) : (
            <Badge tone="neutral" label="Sin modelo 3D" />
          )}
        </Row>
        <KeyValue
          label="Kilometraje"
          value={
            data.currentMileage != null
              ? `${data.currentMileage.toLocaleString()} ${data.mileageUnit}`
              : 'Sin registrar'
          }
        />
        <MaintenanceHealthBar reminder={data.nextReminder} showHint />
        <Row style={styles.colorRow}>
          <View
            style={[
              styles.colorDot,
              { backgroundColor: vehicleColorHex(data.color) },
            ]}
          />
          <KeyValue label="Color" value={data.color ?? 'Sin registrar'} />
        </Row>
        <KeyValue label="Placa" value={data.plate ?? 'Sin registrar'} />
        <KeyValue label="Combustible" value={data.fuelType ?? 'Sin registrar'} />
        {data.vin ? <KeyValue label="VIN" value={data.vin} /> : null}
      </Card>

      {error ? <ErrorNotice message={error} /> : null}

      {data.photos.length > 0 ? (
        <>
          <SectionTitle>Fotos</SectionTitle>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.sm }}
          >
            {data.photos.map((photo) => (
              <View key={photo.id} style={{ gap: 4 }}>
                <Image source={{ uri: photo.url }} style={styles.photo} />
                <Text style={styles.tinyMuted}>
                  {VEHICLE_PHOTO_VIEW_LABELS[photo.view] ?? photo.view}
                </Text>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}

      <SectionTitle>Acciones</SectionTitle>
      <View style={{ gap: spacing.sm }}>
        <Button
          title="Capturar fotos del vehiculo"
          icon="camera-outline"
          variant="secondary"
          onPress={() => navigation.navigate('VehicleCapture', { id: data.id })}
        />
        <Button
          title="Ver modelo 3D"
          icon="cube-outline"
          variant="secondary"
          onPress={() => navigation.navigate('Vehicle3D', { id: data.id })}
        />
        <Button
          title="Ver historial completo"
          icon="time-outline"
          variant="secondary"
          onPress={() => navigation.navigate('VehicleHistory', { id: data.id })}
        />
        <Button
          title="Preguntar al asistente"
          icon="chatbubbles-outline"
          variant="secondary"
          onPress={() => navigation.navigate('AssistantChat', { vehicleId: data.id })}
        />
        <Button
          title="Registrar mantenimiento"
          icon="build-outline"
          variant="secondary"
          onPress={() =>
            navigation.navigate('MaintenanceForm', { vehicleId: data.id })
          }
        />
      </View>

      <SectionTitle>Actualizar kilometraje</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <Input
          value={mileage}
          onChangeText={setMileage}
          keyboardType="number-pad"
          placeholder={data.currentMileage ? String(data.currentMileage) : '45000'}
          hint="Si el valor es menor al actual, se pedira una confirmacion."
        />
        <Button
          title="Guardar kilometraje"
          small
          loading={busy === 'mileage'}
          disabled={!mileage}
          onPress={() => void saveMileage(false)}
        />
      </Card>

      <SectionTitle>Placa y privacidad</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <Input
          value={plate}
          onChangeText={setPlate}
          autoCapitalize="characters"
          placeholder={data.plate ?? 'ABC123'}
          hint="La placa nunca se muestra publicamente sin tu autorizacion."
        />
        <Row style={{ gap: spacing.sm, alignItems: 'center' }}>
          <Chip
            label="Mostrar placa en el perfil publico"
            selected={platePublic}
            onPress={() => setPlatePublic((value) => !value)}
          />
        </Row>
        <Muted>
          Puedes escribir la placa o fotografiarla. La lectura automatica solo
          funciona si el servidor tiene un proveedor OCR configurado; nunca
          inventamos caracteres.
        </Muted>
        <Row style={{ gap: spacing.sm }}>
          <Button
            title="Camara"
            icon="camera-outline"
            small
            variant="secondary"
            loading={plateScanBusy === 'camera'}
            onPress={() => void scanPlate('camera')}
            style={{ flex: 1 }}
          />
          <Button
            title="Galeria"
            icon="images-outline"
            small
            variant="secondary"
            loading={plateScanBusy === 'library'}
            onPress={() => void scanPlate('library')}
            style={{ flex: 1 }}
          />
        </Row>
        {plateSuggestion ? (
          <View style={styles.inlineResult}>
            <Row
              style={{ justifyContent: 'space-between', alignItems: 'center' }}
            >
              <Text style={styles.bold}>
                {plateSuggestion.available && plateSuggestion.plate
                  ? `Placa detectada: ${plateSuggestion.plate}`
                  : 'Sin lectura automatica'}
              </Text>
              <Badge
                tone={plateSuggestion.available ? 'success' : 'warning'}
                label={`Confianza: ${confidenceLabel(
                  plateSuggestion.confidence,
                )}`}
              />
            </Row>
            {plateSuggestion.photo ? (
              <Image
                source={{ uri: plateSuggestion.photo.url }}
                style={styles.platePhoto}
              />
            ) : null}
            {plateSuggestion.notes ? (
              <Text style={styles.smallMuted}>{plateSuggestion.notes}</Text>
            ) : null}
            {plateSuggestion.plate ? (
              <Button
                title="Usar esta placa en el formulario"
                small
                variant="ghost"
                onPress={() => setPlate(plateSuggestion.plate ?? '')}
              />
            ) : null}
          </View>
        ) : null}
        <Button
          title="Guardar placa"
          small
          variant="secondary"
          loading={busy === 'plate'}
          disabled={!plate.trim()}
          onPress={() =>
            void run('plate', () =>
              vehiclesApi.setPlate(data.id, plate.trim(), platePublic),
            )
          }
        />
      </Card>

      <SectionTitle>Identificacion sugerida</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <Muted>
          La identificacion por fotos es una sugerencia, no una verificacion.
          Revisa los datos antes de aplicarlos. Nunca se aplican solos.
        </Muted>
        <Button
          title={
            data.photos.length > 0
              ? 'Analizar fotos del vehiculo'
              : 'Sube fotos para identificar el vehiculo'
          }
          icon="scan-outline"
          small
          variant="secondary"
          loading={identifyBusy}
          disabled={data.photos.length === 0}
          onPress={() => void identifyWithPhotos()}
        />
        {data.identificationSuggestion ? (
          <View style={styles.inlineResult}>
            <Row
              style={{ justifyContent: 'space-between', alignItems: 'center' }}
            >
              <Text style={styles.bold}>
                {data.identificationSuggestion.available
                  ? 'Datos sugeridos'
                  : 'Sin sugerencia disponible'}
              </Text>
              <Badge
                tone={
                  data.identificationSuggestion.available ? 'info' : 'warning'
                }
                label={`Confianza: ${confidenceLabel(
                  data.identificationSuggestion.confidence,
                )}`}
              />
            </Row>
            {data.identificationSuggestion.available ? (
              <>
                <Text style={styles.smallMuted}>
                  {[
                    data.identificationSuggestion.make,
                    data.identificationSuggestion.model,
                    data.identificationSuggestion.year,
                    data.identificationSuggestion.color,
                    data.identificationSuggestion.type,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Sin campos reconocidos'}
                </Text>
                <Button
                  title="Aplicar datos sugeridos"
                  small
                  loading={applySuggestionBusy}
                  onPress={() => void applyIdentification()}
                />
              </>
            ) : null}
            {data.identificationSuggestion.notes ? (
              <Text style={styles.smallMuted}>
                {data.identificationSuggestion.notes}
              </Text>
            ) : null}
          </View>
        ) : null}
      </Card>

      {reminders.data && reminders.data.items.length > 0 ? (
        <>
          <SectionTitle>Recordatorios</SectionTitle>
          {reminders.data.items.map((reminder, index) => (
            <Card key={`${reminder.recommendationId ?? index}`} style={{ gap: spacing.xs }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Row style={{ flex: 1, gap: spacing.sm, alignItems: 'center' }}>
                  <StatusLight
                    level={maintenanceLevel(
                      reminder.remainingKm,
                      reminder.remainingDays,
                      reminder.status,
                    )}
                    showLabel
                  />
                  <Text style={styles.bold}>{reminder.label}</Text>
                </Row>
                <Badge
                  tone={reminderTone(reminder.status)}
                  label={
                    MAINTENANCE_RECOMMENDATION_STATUS_LABELS[reminder.status] ??
                    reminder.status
                  }
                />
              </Row>
              {reminder.remainingDays != null ? (
                <Text style={styles.smallMuted}>
                  {reminder.remainingDays <= 0
                    ? `Vencido por ${Math.abs(reminder.remainingDays)} dias`
                    : `Faltan ${reminder.remainingDays} dias`}
                </Text>
              ) : null}
              {reminder.targetMileage != null ? (
                <Text style={styles.smallMuted}>
                  Objetivo: {reminder.targetMileage.toLocaleString()} km
                  {reminder.remainingKm != null
                    ? ` · faltan ${reminder.remainingKm.toLocaleString()} km`
                    : ''}
                </Text>
              ) : null}
              {reminder.targetDate ? (
                <Text style={styles.smallMuted}>
                  Fecha objetivo: {formatDate(reminder.targetDate)}
                </Text>
              ) : null}
              {reminder.recommendationId ? (
                <Button
                  title="Descartar recordatorio"
                  small
                  variant="ghost"
                  onPress={() =>
                    void run('dismiss', () =>
                      vehiclesApi.dismissRecommendation(reminder.recommendationId!),
                    )
                  }
                />
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      {pending.length > 0 ? (
        <>
          <SectionTitle>Propuestas del profesional</SectionTitle>
          {pending.map((record) => (
            <Card key={record.id} style={{ gap: spacing.sm }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.bold}>
                  {MAINTENANCE_TYPE_LABELS[record.type] ?? record.type}
                </Text>
                <Badge tone="warning" label="Pendiente de tu confirmacion" />
              </Row>
              <Muted>{record.description}</Muted>
              <Text style={styles.smallMuted}>
                {formatDate(record.performedAt)}
                {record.mileageAtService != null
                  ? ` · ${record.mileageAtService.toLocaleString()} km`
                  : ''}
              </Text>
              <Text style={styles.smallMuted}>
                No se guardara en tu historial hasta que confirmes.
              </Text>
              <Row style={{ gap: spacing.sm }}>
                <Button
                  title="Rechazar"
                  variant="secondary"
                  small
                  loading={busy === record.id}
                  onPress={() =>
                    void run(record.id, () =>
                      vehiclesApi.rejectProposal(record.id, 'Rechazado por el propietario'),
                    )
                  }
                  style={{ flex: 1 }}
                />
                <Button
                  title="Confirmar"
                  small
                  loading={busy === record.id}
                  onPress={() =>
                    void run(record.id, () =>
                      vehiclesApi.confirmProposal(record.id),
                    )
                  }
                  style={{ flex: 1 }}
                />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle>Historial de mantenimiento</SectionTitle>
      {maintenance.loading && !maintenance.data ? <LoadingView /> : null}
      {maintenance.error ? (
        <ErrorNotice
          message={maintenance.error}
          onRetry={() => void maintenance.reload()}
        />
      ) : null}
      {!maintenance.loading && confirmed.length === 0 ? (
        <Muted>Aun no hay trabajos registrados para este vehiculo.</Muted>
      ) : null}
      {confirmed.map((record) => (
        <Card key={record.id} style={{ gap: spacing.xs }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.bold}>
              {MAINTENANCE_TYPE_LABELS[record.type] ?? record.type}
            </Text>
            <Badge
              tone={maintenanceTone(record.status)}
              label={MAINTENANCE_STATUS_LABELS[record.status] ?? record.status}
            />
          </Row>
          <Muted>{record.description}</Muted>
          <Text style={styles.smallMuted}>
            {formatDate(record.performedAt)}
            {record.mileageAtService != null
              ? ` · ${record.mileageAtService.toLocaleString()} km`
              : ''}
          </Text>
          {record.recommendation?.targetMileage != null ? (
            (() => {
              const remainingKm =
                data.currentMileage != null
                  ? record.recommendation.targetMileage! - data.currentMileage
                  : null;
              return (
                <Row style={{ gap: spacing.sm, alignItems: 'center' }}>
                  <StatusLight
                    level={maintenanceLevel(remainingKm)}
                    showLabel
                  />
                  <Text style={styles.smallMuted}>
                    Proximo servicio:{' '}
                    {record.recommendation.targetMileage.toLocaleString()} km
                    {remainingKm != null
                      ? remainingKm <= 0
                        ? ` · vencido por ${Math.abs(remainingKm).toLocaleString()} km`
                        : ` · faltan ${remainingKm.toLocaleString()} km`
                      : ''}
                  </Text>
                </Row>
              );
            })()
          ) : null}
          {record.professionalId ? (
            <Text style={styles.tinyMuted}>Registrado por un profesional</Text>
          ) : null}
          <Button
            title="Editar"
            small
            variant="ghost"
            onPress={() =>
              navigation.navigate('MaintenanceForm', {
                vehicleId: data.id,
                recordId: record.id,
              })
            }
          />
        </Card>
      ))}

      <Button
        title="Archivar vehiculo"
        variant="danger"
        icon="archive-outline"
        loading={busy === 'archive'}
        onPress={() =>
          Alert.alert(
            'Archivar vehiculo',
            'Dejara de aparecer en tu garaje activo, pero conservara su historial.',
            [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: 'Archivar',
                style: 'destructive',
                onPress: () =>
                  void run('archive', () => vehiclesApi.archive(data.id)),
              },
            ],
          )
        }
        style={{ marginTop: spacing.xl }}
      />
    </Screen>
  );
};

export const VehicleCaptureScreen: React.FC<
  RootScreenProps<'VehicleCapture'>
> = ({ route, navigation }) => {
  const vehicle = useAsync(() => vehiclesApi.get(route.params.id), [route.params.id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = async (
    view: VehiclePhotoView,
    source: 'camera' | 'library' = 'library',
  ) => {
    setError(null);
    try {
      const asset =
        source === 'camera'
          ? await pickCameraImage()
          : await pickGalleryImage();
      if (!asset) return;
      validateImageAsset(asset, { minWidth: 640, minHeight: 480 });
      setBusy(view);
      const form = imageFormData(asset, 'file', { view, purpose: 'vehicle' });
      await vehiclesApi.uploadPhoto(route.params.id, form);
      await vehicle.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (mediaId: string) => {
    setError(null);
    setBusy(mediaId);
    try {
      await vehiclesApi.deletePhoto(mediaId);
      await vehicle.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const data = vehicle.data;
  if (vehicle.loading && !data) return <LoadingView />;
  if (vehicle.error || !data) {
    return (
      <Screen>
        <ErrorNotice
          message={vehicle.error ?? 'Vehiculo no encontrado.'}
          onRetry={() => void vehicle.reload()}
        />
      </Screen>
    );
  }

  const completed = REQUIRED_VEHICLE_PHOTO_VIEWS.filter((view) =>
    data.photos.some((photo) => photo.view === view),
  ).length;

  return (
    <Screen scroll>
      <Title>Fotos del vehiculo</Title>
      <Muted>
        Para solicitar un modelo 3D se requieren las cuatro vistas: frente,
        lado derecho, parte trasera y lado izquierdo. Puedes agregar mas fotos.
        Usa fotos nitidas, con el vehiculo completo y buena luz.
      </Muted>
      <Muted>
        En la web, el boton Camara abre la camara del dispositivo si el
        navegador y el equipo lo permiten; si no, usa Galeria.
      </Muted>
      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.bold}>Vistas obligatorias</Text>
          <Badge
            tone={completed === 4 ? 'success' : 'warning'}
            label={`${completed} / 4`}
          />
        </Row>
        <View style={styles.progressTrack}>
          <View
            style={[styles.progressFill, { width: `${(completed / 4) * 100}%` }]}
          />
        </View>
      </Card>

      {error ? <ErrorNotice message={error} /> : null}

      {REQUIRED_VEHICLE_PHOTO_VIEWS.map((view) => {
        const photo = data.photos.find((item) => item.view === view);
        return (
          <Card key={view} style={{ gap: spacing.sm }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.bold}>{VEHICLE_PHOTO_VIEW_LABELS[view]}</Text>
              <Badge tone={photo ? 'success' : 'warning'} label={photo ? 'Lista' : 'Falta'} />
            </Row>
            <Text style={styles.guideText}>
              {captureGuides[view] ??
                'Encuadra el vehiculo completo, sin recortes y con buena luz.'}
            </Text>
            {photo ? (
              <Image source={{ uri: photo.url }} style={styles.capturePhoto} />
            ) : (
              <View style={styles.capturePlaceholder}>
                <View style={styles.guideFrame}>
                  <Ionicons name="car-sport-outline" size={42} color={colors.textMuted} />
                </View>
                <Text style={styles.smallMuted}>
                  Encuadra el vehiculo dentro del marco
                </Text>
              </View>
            )}
            <Row style={{ gap: spacing.sm }}>
              <Button
                title="Camara"
                icon="camera-outline"
                small
                variant={photo ? 'secondary' : 'primary'}
                loading={busy === view}
                onPress={() => void upload(view, 'camera')}
                style={{ flex: 1 }}
              />
              <Button
                title="Galeria"
                icon="images-outline"
                small
                variant="secondary"
                loading={busy === view}
                onPress={() => void upload(view, 'library')}
                style={{ flex: 1 }}
              />
              {photo ? (
                <Button
                  title="Quitar"
                  small
                  variant="danger"
                  loading={busy === photo.id}
                  onPress={() => void remove(photo.id)}
                  style={{ flex: 1 }}
                />
              ) : null}
            </Row>
          </Card>
        );
      })}

      <SectionTitle>Fotos adicionales</SectionTitle>
      <Muted>
        Opcionales. Mejoran la reconstruccion y documentan detalles del
        vehiculo.
      </Muted>
      {extraViews.map((view) => {
        const photo = data.photos.find((item) => item.view === view);
        return (
          <View key={view} style={styles.extraViewRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>{VEHICLE_PHOTO_VIEW_LABELS[view]}</Text>
              <Text style={styles.guideText}>{captureGuides[view]}</Text>
            </View>
            <Badge tone={photo ? 'success' : 'neutral'} label={photo ? 'Lista' : 'Opcional'} />
            <Button
              title="Camara"
              small
              variant="ghost"
              loading={busy === view}
              onPress={() => void upload(view, 'camera')}
            />
            <Button
              title="Galeria"
              small
              variant="ghost"
              loading={busy === view}
              onPress={() => void upload(view, 'library')}
            />
          </View>
        );
      })}

      <Button
        title={
          completed === 4
            ? 'Solicitar modelo 3D'
            : 'Completa las 4 vistas para el modelo 3D'
        }
        icon="cube-outline"
        disabled={completed !== 4}
        onPress={() => navigation.navigate('Vehicle3D', { id: data.id })}
        style={{ marginTop: spacing.lg }}
      />
    </Screen>
  );
};

export const Vehicle3DScreen: React.FC<RootScreenProps<'Vehicle3D'>> = ({
  route,
  navigation,
}) => {
  const vehicle = useAsync(() => vehiclesApi.get(route.params.id), [route.params.id]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState<
    'confirmed' | 'rejected' | null
  >(null);

  const request = async () => {
    if (!consent) {
      setError(
        'Debes aceptar el envio de las fotografias a un proveedor externo antes de solicitar el modelo 3D.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await vehiclesApi.request3D(route.params.id);
      await vehicle.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const confirmModel = async (decision: 'confirmed' | 'rejected') => {
    setConfirmBusy(decision);
    setError(null);
    try {
      await vehiclesApi.confirm3D(route.params.id, decision);
      await vehicle.reload();
      Alert.alert(
        decision === 'confirmed' ? 'Modelo confirmado' : 'Modelo rechazado',
        decision === 'confirmed'
          ? 'Guardamos que revisaste y aceptaste este resultado 3D.'
          : 'Guardamos que rechazaste este resultado. Puedes solicitar otro intento si el proveedor lo permite.',
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setConfirmBusy(null);
    }
  };

  const data = vehicle.data;
  const processing = data?.model3d?.status === 'processing';

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => {
      void vehicle.reload();
    }, 8000);
    return () => clearInterval(timer);
  }, [processing, vehicle.reload]);

  if (vehicle.loading && !data) return <LoadingView />;
  if (vehicle.error || !data) {
    return (
      <Screen>
        <ErrorNotice
          message={vehicle.error ?? 'Vehiculo no encontrado.'}
          onRetry={() => void vehicle.reload()}
        />
      </Screen>
    );
  }

  const model = data.model3d;
  const ready = model?.status === 'ready' && Boolean(model.modelUrl);

  return (
    <Screen scroll>
      <Title>Modelo 3D</Title>
      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.bold}>{vehicleTitle(data)}</Text>
          <Badge
            tone={model ? modelTone(model.status) : 'neutral'}
            label={
              model
                ? VEHICLE_3D_STATUS_LABELS[model.status] ?? model.status
                : 'No solicitado'
            }
          />
        </Row>
        <Muted>
          {ready
            ? 'El modelo fue generado por el proveedor configurado.'
            : model?.status === 'processing'
              ? model.message ??
                'El proveedor esta procesando las fotos. Vuelve a consultar mas tarde.'
              : model?.status === 'failed'
                ? model.message ?? 'El proveedor no pudo generar el modelo.'
                : model?.providerConfigured
                  ? 'La solicitud fue registrada. El proveedor aun no devolvio el modelo.'
                  : 'La generacion 3D no esta configurada. No mostraremos un modelo simulado: cuando se configure el proveedor podras solicitarlo.'}
        </Muted>
        {model?.provider ? (
          <Text style={styles.tinyMuted}>
            Proveedor:{' '}
            {model.provider === 'hunyuan3d'
              ? 'Hunyuan3D (gratuito)'
              : model.provider}
          </Text>
        ) : null}
        {model ? (
          <Text style={styles.tinyMuted}>
            Intentos de generacion: {model.attemptCount ?? 0}
            {model.retentionUntil
              ? ` · Retencion hasta ${formatDate(model.retentionUntil)}`
              : ''}
          </Text>
        ) : null}
        {model?.ownerConfirmedAt ? (
          <Badge tone="success" label="Resultado confirmado por ti" />
        ) : model?.ownerRejectedAt ? (
          <Badge tone="danger" label="Resultado rechazado por ti" />
        ) : null}
        {!data.requiredViewsComplete ? (
          <Text style={styles.warning}>
            Faltan vistas obligatorias. Completa las cuatro fotos antes de
            solicitar el modelo.
          </Text>
        ) : null}
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <Row style={styles.colorRow}>
          <View
            style={[
              styles.colorDot,
              { backgroundColor: vehicleColorHex(data.color) },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.bold}>Color del vehiculo</Text>
            <Text style={styles.smallMuted}>
              {data.color
                ? `${data.color}. El color se aplica al material del modelo 3D.`
                : 'Sin color registrado. Agrega el color del vehiculo para tintar el modelo 3D.'}
            </Text>
          </View>
        </Row>
        <Button
          title="Ver historial de mantenimiento"
          icon="time-outline"
          variant="secondary"
          onPress={() => navigation.navigate('VehicleHistory', { id: data.id })}
        />
      </Card>

      {error ? <ErrorNotice message={error} /> : null}

      {ready && model?.modelUrl ? (
        <Vehicle3DViewer
          modelUrl={model.modelUrl}
          previewUrl={model.previewUrl}
          plate={data.plate}
          note={
            data.plate
              ? `Placa superpuesta solo en tu vista privada: ${data.plate}. Color aplicado: ${
                  data.color ?? 'sin color registrado'
                }.`
              : `Color aplicado: ${data.color ?? 'sin color registrado'}.`
          }
        />
      ) : model?.previewUrl ? (
        <Vehicle3DViewer previewUrl={model.previewUrl} />
      ) : null}

      {ready ? (
        <Card style={{ gap: spacing.sm }}>
          <Text style={styles.bold}>Revision del propietario</Text>
          <Muted>
            Revisa el modelo y confirma si representa tu vehiculo. Si no es
            correcto, rechazalo para que quede registrado.
          </Muted>
          {!model?.ownerConfirmedAt && !model?.ownerRejectedAt ? (
            <Row style={{ gap: spacing.sm }}>
              <Button
                title="Rechazar modelo"
                small
                variant="secondary"
                loading={confirmBusy === 'rejected'}
                onPress={() => void confirmModel('rejected')}
                style={{ flex: 1 }}
              />
              <Button
                title="Confirmar modelo"
                small
                loading={confirmBusy === 'confirmed'}
                onPress={() => void confirmModel('confirmed')}
                style={{ flex: 1 }}
              />
            </Row>
          ) : null}
        </Card>
      ) : null}

      {!ready ? (
        processing ? (
          <Card style={{ gap: spacing.sm }}>
            <Muted center>
              Estamos generando el modelo. Esta vista se actualiza sola cada
              pocos segundos.
            </Muted>
            <Button
              title="Actualizar estado"
              icon="refresh-outline"
              variant="secondary"
              onPress={() => void vehicle.reload()}
            />
          </Card>
        ) : (
          <>
            <Checkbox
              checked={consent}
              onToggle={() => setConsent((value) => !value)}
              label="Autorizo el envio de mis fotografias a un proveedor externo para intentar reconstruir el modelo 3D. Entiendo que el resultado puede no ser exacto."
            />
            <Button
              title={
                data.requiredViewsComplete
                  ? model
                    ? 'Reintentar reconstruccion 3D'
                    : 'Solicitar modelo 3D'
                  : 'Completa las 4 vistas primero'
              }
              icon="cube-outline"
              disabled={!data.requiredViewsComplete || !consent}
              loading={busy}
              onPress={() => void request()}
              style={{ marginTop: spacing.lg }}
            />
          </>
        )
      ) : null}

      <Muted>
        SkillFinder no genera modelos 3D por si mismo. La reconstruccion depende
        del proveedor configurado en el servidor. El proveedor gratuito
        (Hunyuan3D) devuelve una malla sin textura: el color registrado del
        vehiculo se aplica como tinte del material, no como una textura
        reconstruida. Los modelos se conservan solo durante el periodo de
        retencion configurado.
      </Muted>
    </Screen>
  );
};

/**
 * Historial detallado del vehiculo. Muestra fecha, kilometraje, profesional que
 * realizo el trabajo, productos/repuestos e intervalos registrados, con el
 * semaforo de cinco niveles para el proximo servicio.
 */
export const VehicleHistoryScreen: React.FC<
  RootScreenProps<'VehicleHistory'>
> = ({ route, navigation }) => {
  const vehicle = useAsync(() => vehiclesApi.get(route.params.id), [route.params.id]);
  const maintenance = useAsync(
    () => vehiclesApi.maintenance(route.params.id, true),
    [route.params.id],
  );

  const data = vehicle.data;
  const records = maintenance.data?.items ?? [];
  const confirmed = records.filter(
    (record) => record.status !== 'pending_owner_confirmation',
  );
  const pending = records.filter(
    (record) => record.status === 'pending_owner_confirmation',
  );

  if (vehicle.loading && !data) return <LoadingView />;
  if (vehicle.error || !data) {
    return (
      <Screen>
        <ErrorNotice
          message={vehicle.error ?? 'Vehiculo no encontrado.'}
          onRetry={() => void vehicle.reload()}
        />
      </Screen>
    );
  }

  const renderRecord = (
    record: (typeof records)[number],
    isPending = false,
  ) => {
    const remainingKm =
      record.recommendation?.targetMileage != null &&
      data.currentMileage != null
        ? record.recommendation.targetMileage - data.currentMileage
        : null;
    const professional = record.professionalId
      ? record.createdByName?.trim() || 'Profesional de SkillFinder'
      : record.createdByName?.trim() || 'Registrado por el propietario';
    return (
      <Card key={record.id} style={{ gap: spacing.xs }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.bold}>
            {MAINTENANCE_TYPE_LABELS[record.type] ?? record.type}
          </Text>
          <Badge
            tone={isPending ? 'warning' : maintenanceTone(record.status)}
            label={
              isPending
                ? 'Pendiente de confirmacion'
                : MAINTENANCE_STATUS_LABELS[record.status] ?? record.status
            }
          />
        </Row>
        <Text style={styles.smallMuted}>{record.description}</Text>
        <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
          <Badge tone="info" label={formatDate(record.performedAt)} />
          {record.mileageAtService != null ? (
            <Badge
              tone="neutral"
              label={`${record.mileageAtService.toLocaleString()} km`}
            />
          ) : null}
        </Row>
        <Row style={{ gap: spacing.xs, alignItems: 'center' }}>
          <Ionicons
            name={record.professionalId ? 'construct-outline' : 'person-outline'}
            size={14}
            color={colors.primary}
          />
          <Text style={styles.smallMuted}>{professional}</Text>
        </Row>
        {record.products.length > 0 ? (
          <Text style={styles.smallMuted}>
            Productos: {record.products
              .map((product) =>
                [product.brand, product.name, product.model]
                  .filter(Boolean)
                  .join(' '),
              )
              .join(' · ')}
          </Text>
        ) : null}
        {record.parts.length > 0 ? (
          <Text style={styles.smallMuted}>
            Repuestos: {record.parts
              .map((part) =>
                [part.brand, part.name, part.reference]
                  .filter(Boolean)
                  .join(' '),
              )
              .join(' · ')}
          </Text>
        ) : null}
        {record.nextIntervalKm != null || record.nextIntervalMonths != null ? (
          <Text style={styles.smallMuted}>
            Intervalo registrado:{' '}
            {[
              record.nextIntervalKm != null
                ? `${record.nextIntervalKm.toLocaleString()} km`
                : null,
              record.nextIntervalMonths != null
                ? `${record.nextIntervalMonths} meses`
                : null,
            ]
              .filter(Boolean)
              .join(' / ')}
          </Text>
        ) : null}
        {record.recommendation?.targetMileage != null ? (
          (() => {
            const level = maintenanceLevel(
              remainingKm,
              null,
              record.recommendation?.status,
            );
            return (
              <Row style={{ gap: spacing.sm, alignItems: 'center' }}>
                <StatusLight level={level} showLabel />
                <Text style={styles.smallMuted}>
                  Proximo servicio:{' '}
                  {record.recommendation?.targetMileage?.toLocaleString()} km
                  {remainingKm != null
                    ? remainingKm <= 0
                      ? ` · vencido por ${Math.abs(remainingKm).toLocaleString()} km`
                      : ` · faltan ${remainingKm.toLocaleString()} km`
                    : ''}
                </Text>
              </Row>
            );
          })()
        ) : null}
        {record.recommendation?.targetDate ? (
          <Text style={styles.smallMuted}>
            Fecha objetivo: {formatDate(record.recommendation.targetDate)}
          </Text>
        ) : null}
        {!isPending ? (
          <Button
            title="Editar registro"
            small
            variant="ghost"
            onPress={() =>
              navigation.navigate('MaintenanceForm', {
                vehicleId: data.id,
                recordId: record.id,
              })
            }
          />
        ) : null}
      </Card>
    );
  };

  return (
    <Screen scroll>
      <Title>Historial de mantenimiento</Title>
      <Card style={{ gap: spacing.sm }}>
        <Row style={styles.colorRow}>
          <View
            style={[
              styles.colorDot,
              { backgroundColor: vehicleColorHex(data.color) },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.bold}>{vehicleTitle(data)}</Text>
            <Text style={styles.smallMuted}>
              {data.color ?? 'Color sin registrar'}
              {data.plate ? ` · Placa ${data.plate}` : ''}
              {data.currentMileage != null
                ? ` · ${data.currentMileage.toLocaleString()} ${data.mileageUnit}`
                : ''}
            </Text>
          </View>
        </Row>
        <Button
          title="Registrar mantenimiento"
          icon="build-outline"
          onPress={() =>
            navigation.navigate('MaintenanceForm', { vehicleId: data.id })
          }
        />
      </Card>

      {maintenance.loading && !maintenance.data ? <LoadingView /> : null}
      {maintenance.error ? (
        <ErrorNotice
          message={maintenance.error}
          onRetry={() => void maintenance.reload()}
        />
      ) : null}

      {pending.length > 0 ? (
        <>
          <SectionTitle>Propuestas pendientes</SectionTitle>
          {pending.map((record) => renderRecord(record, true))}
        </>
      ) : null}

      <SectionTitle>Servicios realizados</SectionTitle>
      {!maintenance.loading && confirmed.length === 0 ? (
        <EmptyState
          icon="time-outline"
          title="Sin mantenimientos registrados"
          message="Cuando registres un trabajo aparecera aqui con su fecha, kilometraje y profesional."
        />
      ) : null}
      {confirmed.map((record) => renderRecord(record))}
    </Screen>
  );
};

export const AssistantChatScreen: React.FC<
  RootScreenProps<'AssistantChat'>
> = ({ route }) => {
  const { vehicleId, conversationId } = route.params;
  const conversations = useAsync(
    () => assistantApi.conversations(vehicleId),
    [vehicleId],
  );
  const [activeId, setActiveId] = useState<string | null>(conversationId ?? null);
  const conversation = useAsync<AIConversation | null>(
    () => (activeId ? assistantApi.conversation(activeId) : Promise.resolve(null)),
    [activeId],
  );
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggestions = useAsync(
    () => assistantApi.suggestions(vehicleId),
    [vehicleId],
  );
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftType, setDraftType] = useState<MaintenanceType>('oil_change');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftDate, setDraftDate] = useState(todayIso());
  const [draftMileage, setDraftMileage] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);

  const list = conversations.data?.items ?? [];
  const messages = conversation.data?.messages ?? [];
  const suggestedQuestions = suggestions.data?.items ?? [];

  const newConversation = async () => {
    setError(null);
    try {
      const created = await assistantApi.createConversation(vehicleId);
      setActiveId(created.id);
      await conversations.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const send = async () => {
    const content = text.trim();
    if (!content) return;
    setBusy(true);
    setError(null);
    try {
      let id = activeId;
      if (!id) {
        const created = await assistantApi.createConversation(vehicleId);
        id = created.id;
        setActiveId(id);
      }
      await assistantApi.send(id, content);
      setText('');
      await conversation.reload();
      await conversations.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const confirmDraft = async (message: AssistantMessage) => {
    setBusy(true);
    setError(null);
    try {
      await assistantApi.confirm(message.id);
      await conversation.reload();
      Alert.alert(
        'Registro guardado',
        'El mantenimiento se agrego a tu historial porque tu lo confirmaste.',
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const cancelDraft = async (message: AssistantMessage) => {
    setBusy(true);
    setError(null);
    try {
      await assistantApi.cancel(message.id);
      await conversation.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const beginEditDraft = (message: AssistantMessage) => {
    if (!message.draft) return;
    setEditingId(message.id);
    setDraftType(message.draft.type);
    setDraftDescription(message.draft.description);
    setDraftDate(message.draft.performedAt.slice(0, 10));
    setDraftMileage(
      message.draft.mileageAtService != null
        ? String(message.draft.mileageAtService)
        : '',
    );
  };

  const saveDraft = async (message: AssistantMessage) => {
    setSavingDraft(true);
    setError(null);
    try {
      await assistantApi.updateDraft(message.id, {
        type: draftType,
        description: draftDescription.trim(),
        performedAt: draftDate,
        mileageAtService: draftMileage.trim()
          ? Number(draftMileage)
          : null,
      });
      setEditingId(null);
      await conversation.reload();
      Alert.alert(
        'Borrador actualizado',
        'Todavia no se guardo en tu historial. Revisa y confirma cuando este correcto.',
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingDraft(false);
    }
  };

  const removeConversation = async () => {
    if (!activeId) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await assistantApi.deleteConversation(activeId);
      setActiveId(null);
      setEditingId(null);
      await conversations.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <Screen>
      <Card style={{ gap: spacing.sm }}>
        <Title>Asistente de mantenimiento</Title>
        <Muted>
          Responde en espanol, cita fuentes cuando las tiene y no inventa
          intervalos universales. Ningun borrador se guarda sin tu confirmacion.
        </Muted>
        <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
          <Button
            title="Nueva conversacion"
            small
            variant="secondary"
            icon="add-outline"
            onPress={() => void newConversation()}
          />
          {list.slice(0, 3).map((item) => (
            <Chip
              key={item.id}
              label={item.title || 'Conversacion'}
              selected={item.id === activeId}
              onPress={() => setActiveId(item.id)}
            />
          ))}
          {activeId ? (
            <Button
              title="Eliminar conversacion"
              small
              variant="danger"
              icon="trash-outline"
              loading={deleteBusy}
              onPress={() =>
                Alert.alert(
                  'Eliminar conversacion',
                  'Se borraran los mensajes y borradores de esta conversacion. Los mantenimientos ya confirmados no se eliminan.',
                  [
                    { text: 'Cancelar', style: 'cancel' },
                    {
                      text: 'Eliminar',
                      style: 'destructive',
                      onPress: () => void removeConversation(),
                    },
                  ],
                )
              }
            />
          ) : null}
        </Row>
      </Card>

      {error ? <ErrorNotice message={error} /> : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.md }}
      >
        {!activeId ? (
          <EmptyState
            icon="chatbubbles-outline"
            title="Sin conversacion activa"
            message="Escribe tu primera consulta o crea una conversacion nueva."
          />
        ) : null}
        {suggestedQuestions.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.sourcesTitle}>Preguntas sugeridas</Text>
            <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
              {suggestedQuestions.map((question) => (
                <Chip
                  key={question.id}
                  label={question.text}
                  onPress={() => setText(question.text)}
                />
              ))}
            </Row>
          </View>
        ) : null}
        {conversation.loading && !conversation.data ? <LoadingView /> : null}
        {messages.map((message) => {
          const mine = message.role === 'user';
          return (
            <View
              key={message.id}
              style={[styles.bubble, mine ? styles.bubbleMine : null]}
            >
              <Text style={styles.bubbleAuthor}>
                {mine ? 'Tu' : 'Asistente'} · {formatDateTime(message.createdAt)}
              </Text>
              <Text style={styles.bubbleText}>{message.content}</Text>

              {message.safety ? (
                <Text style={styles.safety}>{message.safety}</Text>
              ) : null}

              {message.sources.length > 0 ? (
                <View style={{ gap: 2 }}>
                  <Text style={styles.sourcesTitle}>Fuentes</Text>
                  {message.sources.map((source, index) => (
                    <Text
                      key={`${message.id}-${index}`}
                      style={[styles.source, source.url ? styles.sourceLink : null]}
                      onPress={
                        source.url
                          ? () => {
                              void Linking.openURL(source.url as string).catch(
                                () =>
                                  setError(
                                    'No se pudo abrir la fuente en este dispositivo.',
                                  ),
                              );
                            }
                          : undefined
                      }
                    >
                      · {source.title}
                      {source.organization ? ` (${source.organization})` : ''}
                      {source.url ? ` — ${source.url}` : ''}
                    </Text>
                  ))}
                </View>
              ) : null}

              {message.draft ? (
                <View style={styles.draft}>
                  <Text style={styles.draftTitle}>
                    Borrador de mantenimiento
                  </Text>
                  {editingId === message.id ? (
                    <View style={{ gap: spacing.sm }}>
                      <Text style={styles.draftLine}>Tipo de trabajo</Text>
                      <Row style={{ gap: spacing.xs, flexWrap: 'wrap' }}>
                        {maintenanceTypes.map((type) => (
                          <Chip
                            key={type}
                            label={MAINTENANCE_TYPE_LABELS[type] ?? type}
                            selected={draftType === type}
                            onPress={() => setDraftType(type)}
                          />
                        ))}
                      </Row>
                      <Input
                        label="Descripcion"
                        value={draftDescription}
                        onChangeText={setDraftDescription}
                        multiline
                        maxLength={500}
                      />
                      <Input
                        label="Fecha (YYYY-MM-DD)"
                        value={draftDate}
                        onChangeText={setDraftDate}
                        autoCapitalize="none"
                        placeholder="2026-12-03"
                      />
                      <Input
                        label="Kilometraje"
                        value={draftMileage}
                        onChangeText={setDraftMileage}
                        keyboardType="number-pad"
                        placeholder="50000"
                      />
                      <Text style={styles.smallMuted}>
                        Estos cambios siguen siendo un borrador. Nada se
                        guarda hasta que confirmes.
                      </Text>
                      <Row style={{ gap: spacing.sm }}>
                        <Button
                          title="Cancelar edicion"
                          small
                          variant="secondary"
                          onPress={() => setEditingId(null)}
                          style={{ flex: 1 }}
                        />
                        <Button
                          title="Guardar borrador"
                          small
                          loading={savingDraft}
                          disabled={draftDescription.trim().length < 3}
                          onPress={() => void saveDraft(message)}
                          style={{ flex: 1 }}
                        />
                      </Row>
                    </View>
                  ) : (
                    <>
                      <Text style={styles.draftLine}>
                        {MAINTENANCE_TYPE_LABELS[message.draft.type] ??
                          message.draft.type}
                        : {message.draft.description}
                      </Text>
                      <Text style={styles.draftLine}>
                        Fecha: {formatDate(message.draft.performedAt)}
                        {message.draft.mileageAtService != null
                          ? ` · ${message.draft.mileageAtService.toLocaleString()} km`
                          : ''}
                      </Text>
                      {message.draft.nextIntervalKm != null ? (
                        <Text style={styles.draftLine}>
                          Proximo intervalo indicado: {message.draft.nextIntervalKm.toLocaleString()} km
                        </Text>
                      ) : null}
                      {message.draftStatus === AI_DRAFT_STATUSES.PENDING ? (
                        <Row style={{ gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' }}>
                          <Button
                            title="Editar"
                            small
                            variant="ghost"
                            disabled={busy || savingDraft}
                            onPress={() => beginEditDraft(message)}
                            style={{ flex: 1 }}
                          />
                          <Button
                            title="Descartar"
                            small
                            variant="secondary"
                            loading={busy}
                            onPress={() => void cancelDraft(message)}
                            style={{ flex: 1 }}
                          />
                          <Button
                            title="Confirmar y guardar"
                            small
                            loading={busy}
                            onPress={() => void confirmDraft(message)}
                            style={{ flex: 1 }}
                          />
                        </Row>
                      ) : (
                        <Text style={styles.draftLine}>
                          Estado: {message.draftStatus ?? 'sin estado'}
                        </Text>
                      )}
                    </>
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
        {busy ? (
          <View style={[styles.bubble, styles.typingBubble]}>
            <Text style={styles.bubbleAuthor}>Asistente</Text>
            <Text style={styles.bubbleText}>
              El asistente esta escribiendo...
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <Row style={{ gap: spacing.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Input
            value={text}
            onChangeText={setText}
            placeholder="Ej: Registre cambio de aceite a los 50000 km"
            multiline
            maxLength={4000}
          />
        </View>
        <Button
          title="Enviar"
          small
          loading={busy}
          disabled={!text.trim()}
          onPress={() => void send()}
        />
      </Row>
    </Screen>
  );
};

/**
 * Sugerencias editables para que el proximo servicio quede programado y la
 * barra de salud se active. No sustituyen al manual del fabricante.
 */
const SUGGESTED_NEXT_INTERVALS: Partial<
  Record<MaintenanceType, { km?: number; months?: number }>
> = {
  oil_change: { km: 5000, months: 6 },
  oil_filter: { km: 5000, months: 6 },
  air_filter: { km: 15000, months: 12 },
  fuel_filter: { km: 30000, months: 24 },
  brakes: { km: 20000, months: 12 },
  tires: { km: 10000, months: 12 },
  battery: { months: 24 },
  spark_plugs: { km: 30000 },
  coolant: { months: 24 },
  brake_fluid: { months: 24 },
  transmission: { km: 40000, months: 24 },
};

const suggestedIntervals = (type: MaintenanceType) => {
  const suggestion = SUGGESTED_NEXT_INTERVALS[type];
  return {
    km: suggestion?.km ?? null,
    months: suggestion?.months ?? null,
  };
};

const emptyPayload = (type: MaintenanceType = 'oil_change'): MaintenancePayload => {
  const suggestion = suggestedIntervals(type);
  return {
    type,
    description: '',
    performedAt: todayIso(),
    mileageAtService: null,
    products: [],
    parts: [],
    nextIntervalKm: suggestion.km,
    nextIntervalMonths: suggestion.months,
  };
};

export const MaintenanceFormScreen: React.FC<
  RootScreenProps<'MaintenanceForm'>
> = ({ route, navigation }) => {
  const { vehicleId, recordId } = route.params;
  const records = useAsync(
    () => vehiclesApi.maintenance(vehicleId, true),
    [vehicleId],
  );
  const existing = useMemo(
    () => records.data?.items.find((record) => record.id === recordId) ?? null,
    [records.data, recordId],
  );
  const [payload, setPayload] = useState<MaintenancePayload>(emptyPayload());
  const [productName, setProductName] = useState('');
  const [productBrand, setProductBrand] = useState('');
  const [partName, setPartName] = useState('');
  const [partBrand, setPartBrand] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const fields = maintenanceFieldsFor(payload.type);

  const changeType = (type: MaintenanceType) => {
    const next = maintenanceFieldsFor(type);
    const suggestion = suggestedIntervals(type);
    setPayload((current) => ({
      ...current,
      type,
      nextIntervalKm: suggestion.km,
      nextIntervalMonths: suggestion.months,
    }));
    if (!next.product) {
      setProductName('');
      setProductBrand('');
    }
    if (!next.part) {
      setPartName('');
      setPartBrand('');
    }
  };

  useEffect(() => {
    if (!existing || loadedId === existing.id) return;
    setLoadedId(existing.id);
    const suggestion = suggestedIntervals(existing.type);
    setPayload({
      type: existing.type,
      description: existing.description,
      performedAt: existing.performedAt.slice(0, 10),
      mileageAtService: existing.mileageAtService ?? null,
      products: existing.products,
      parts: existing.parts,
      nextIntervalKm: existing.nextIntervalKm ?? suggestion.km,
      nextIntervalMonths: existing.nextIntervalMonths ?? suggestion.months,
    });
    setProductName(existing.products[0]?.name ?? '');
    setProductBrand(existing.products[0]?.brand ?? '');
    setPartName(existing.parts[0]?.name ?? '');
    setPartBrand(existing.parts[0]?.brand ?? '');
  }, [existing, loadedId]);

  const submit = async () => {
    if (payload.description.trim().length < 3) {
      setError('Describe el trabajo realizado.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body: MaintenancePayload = {
        ...payload,
        description: payload.description.trim(),
        performedAt: payload.performedAt,
        products:
          fields.product && productName.trim()
            ? [
                {
                  name: productName.trim(),
                  brand: productBrand.trim() || null,
                },
              ]
            : [],
        parts:
          fields.part && partName.trim()
            ? [
                {
                  name: partName.trim(),
                  brand: partBrand.trim() || null,
                },
              ]
            : [],
        mileageAtService: payload.mileageAtService ?? null,
        nextIntervalKm: payload.nextIntervalKm ?? null,
        nextIntervalMonths: payload.nextIntervalMonths ?? null,
      };
      if (recordId) {
        await vehiclesApi.updateMaintenance(recordId, body);
      } else {
        await vehiclesApi.createMaintenance(vehicleId, body);
      }
      navigation.goBack();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (records.loading && !records.data) return <LoadingView />;

  return (
    <Screen scroll>
      <Title>{recordId ? 'Editar mantenimiento' : 'Registrar mantenimiento'}</Title>
      <Muted>
        Al guardar confirmas que el trabajo se realizo en tu vehiculo. Este
        registro quedara en tu historial privado.
      </Muted>
      {error ? <ErrorNotice message={error} /> : null}

      <SectionTitle>Tipo de trabajo</SectionTitle>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {maintenanceTypes.map((type) => (
          <Chip
            key={type}
            label={MAINTENANCE_TYPE_LABELS[type]}
            selected={payload.type === type}
            onPress={() => changeType(type)}
          />
        ))}
      </ScrollView>

      <SectionTitle>Datos del servicio</SectionTitle>
      <Card style={{ gap: spacing.md }}>
        <Input
          label="Descripcion"
          value={payload.description}
          onChangeText={(value) =>
            setPayload((current) => ({ ...current, description: value }))
          }
          multiline
          placeholder={fields.descriptionPlaceholder}
        />
        <Row style={{ gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Fecha (AAAA-MM-DD)"
              value={payload.performedAt}
              onChangeText={(value) =>
                setPayload((current) => ({ ...current, performedAt: value }))
              }
              placeholder="2026-01-31"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Kilometraje"
              value={
                payload.mileageAtService != null
                  ? String(payload.mileageAtService)
                  : ''
              }
              onChangeText={(value) =>
                setPayload((current) => ({
                  ...current,
                  mileageAtService: value ? Number(value) : null,
                }))
              }
              keyboardType="number-pad"
              placeholder="45000"
            />
          </View>
        </Row>
        <Row style={{ gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input
              label={fields.nextKmLabel}
              value={
                payload.nextIntervalKm != null ? String(payload.nextIntervalKm) : ''
              }
              onChangeText={(value) =>
                setPayload((current) => ({
                  ...current,
                  nextIntervalKm: value ? Number(value) : null,
                }))
              }
              keyboardType="number-pad"
              hint={fields.nextKmHint}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label={fields.nextMonthsLabel}
              value={
                payload.nextIntervalMonths != null
                  ? String(payload.nextIntervalMonths)
                  : ''
              }
              onChangeText={(value) =>
                setPayload((current) => ({
                  ...current,
                  nextIntervalMonths: value ? Number(value) : null,
                }))
              }
              keyboardType="number-pad"
              hint={fields.nextMonthsHint}
            />
          </View>
        </Row>
        <Text style={styles.smallMuted}>
          Los intervalos se completan con una sugerencia editable. Ajustalos al
          manual de tu vehiculo o a lo indicado por el profesional: con ellos se
          calcula la barra de salud del mantenimiento.
        </Text>
      </Card>

      {fields.product || fields.part ? (
        <>
          <SectionTitle>Productos y repuestos (opcional)</SectionTitle>
          <Card style={{ gap: spacing.md }}>
            {fields.product ? (
              <>
                <Input
                  label={fields.product.label}
                  value={productName}
                  onChangeText={setProductName}
                  placeholder={fields.product.placeholder}
                />
                <Input
                  label={fields.product.brandLabel}
                  value={productBrand}
                  onChangeText={setProductBrand}
                  placeholder={fields.product.brandPlaceholder}
                />
              </>
            ) : null}
            {fields.product && fields.part ? <Divider /> : null}
            {fields.part ? (
              <>
                <Input
                  label={fields.part.label}
                  value={partName}
                  onChangeText={setPartName}
                  placeholder={fields.part.placeholder}
                />
                <Input
                  label={fields.part.brandLabel}
                  value={partBrand}
                  onChangeText={setPartBrand}
                  placeholder={fields.part.brandPlaceholder}
                />
              </>
            ) : null}
          </Card>
        </>
      ) : (
        <Muted>
          Este tipo de trabajo no requiere registrar productos ni repuestos.
        </Muted>
      )}

      <Button
        title={recordId ? 'Guardar cambios' : 'Guardar en mi historial'}
        loading={busy}
        onPress={submit}
        style={{ marginTop: spacing.lg }}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  garage3dCard: {
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  garage3dTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  featuredPhoto: {
    width: '100%',
    height: 240,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  featuredEmpty: {
    height: 200,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  blockEyebrow: {
    color: colors.accentStrong,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  bold: {
    fontWeight: '700',
    color: colors.text,
    fontSize: 15,
  },
  smallMuted: {
    color: colors.textMuted,
    fontSize: 12,
  },
  colorRow: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.borderStrong,
  },
  tinyMuted: {
    color: colors.textSoft,
    fontSize: 11,
  },
  warning: {
    color: colors.warning,
    fontSize: 12,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  thumbPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: {
    width: 150,
    height: 110,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  capturePhoto: {
    width: '100%',
    height: 190,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  capturePlaceholder: {
    width: '100%',
    height: 140,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  viewerWrap: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  bubble: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bubbleMine: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.borderStrong,
  },
  bubbleAuthor: {
    color: colors.textSoft,
    fontSize: 11,
    fontWeight: '700',
  },
  bubbleText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  safety: {
    color: colors.info,
    fontSize: 12,
  },
  sourcesTitle: {
    color: colors.textSoft,
    fontSize: 11,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  source: {
    color: colors.textMuted,
    fontSize: 11,
  },
  draft: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    gap: 2,
  },
  draftTitle: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  draftLine: {
    color: colors.textMuted,
    fontSize: 12,
  },
  guideText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  guideFrame: {
    width: 190,
    height: 90,
    borderRadius: radius.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extraViewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexWrap: 'wrap',
  },
  inlineResult: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  platePhoto: {
    width: '100%',
    height: 110,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  sourceLink: {
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  typingBubble: {
    opacity: 0.85,
  },
});
