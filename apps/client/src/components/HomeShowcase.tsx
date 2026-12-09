import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { vehiclesApi } from '../api/services';
import { useAsync } from '../hooks/useAsync';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { Button } from './ui';
import { MaintenanceHealthBar } from './MaintenanceHealthBar';
import { Vehicle3DViewer } from './Vehicle3DViewer';

type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

const STEPS = [
  {
    icon: 'speedometer-outline' as const,
    title: 'Registra tu kilometraje',
    text: 'Actualiza los km y la barra de mantenimiento se recalcula al instante.',
  },
  {
    icon: 'build-outline' as const,
    title: 'Mantenimiento al dia',
    text: 'Cuando registras el servicio, la barra vuelve a verde.',
  },
  {
    icon: 'notifications-outline' as const,
    title: 'Avisos antes del proximo service',
    text: 'Controla los kilometros y los dias que faltan en un vistazo.',
  },
  {
    icon: 'cube-outline' as const,
    title: 'Tu auto real en 3D',
    text: 'El modelo reconstruido desde las fotos de tu vehiculo.',
  },
];

/**
 * Escaparate animado del inicio. Muestra el modelo 3D real del vehiculo (GLB)
 * y la salud de su mantenimiento, sin auto tipo juguete.
 */
export const HomeShowcase: React.FC = () => {
  const navigation = useNavigation<RootNavigation>();
  const vehicles = useAsync(() => vehiclesApi.list(), []);
  const featured = vehicles.data?.items?.[0] ?? null;
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setStep((current) => (current + 1) % STEPS.length);
    }, 3400);
    return () => clearInterval(timer);
  }, []);

  const active = STEPS[step];
  const model = featured?.model3d;
  const showModelViewer =
    Boolean(model?.modelUrl) && Platform.OS === 'web';

  const openMaintenance = () => {
    if (featured) {
      navigation.navigate('MaintenanceForm', { vehicleId: featured.id });
    } else {
      navigation.navigate('VehicleForm');
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.stage}>
        {showModelViewer && model?.modelUrl ? (
          <Vehicle3DViewer
            modelUrl={model.modelUrl}
            previewUrl={model.previewUrl}
            plate={featured?.plate}
            height={260}
            showControls={false}
          />
        ) : model?.previewUrl ? (
          <Vehicle3DViewer previewUrl={model.previewUrl} height={260} />
        ) : featured?.primaryPhotoUrl ? (
          <Image
            source={{ uri: featured.primaryPhotoUrl }}
            style={styles.heroPhoto}
          />
        ) : (
          <View style={styles.heroEmpty}>
            <Ionicons
              name="cube-outline"
              size={42}
              color={colors.primary}
            />
            <Text style={styles.emptyTitle}>Tu auto en 3D</Text>
            <Text style={styles.emptyText}>
              Agrega un vehiculo y captura sus fotos para reconstruir su modelo.
            </Text>
          </View>
        )}

        <View style={styles.topBar} pointerEvents="none">
          <View style={styles.demoPill}>
            <View style={styles.liveDot} />
            <Text style={styles.demoText}>
              {showModelViewer ? 'MODELO 3D REAL' : 'SKILLFINDER'}
            </Text>
          </View>
          <View style={styles.brandPill}>
            <Ionicons name="sparkles" size={11} color={colors.accent} />
            <Text style={styles.brandText}>SKILLFINDER</Text>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        {featured ? (
          <View style={styles.vehicleLine}>
            <View style={{ flex: 1 }}>
              <Text style={styles.vehicleName} numberOfLines={1}>
                {[featured.make, featured.model, featured.year]
                  .filter(Boolean)
                  .join(' ')}
              </Text>
              <Text style={styles.vehicleMeta} numberOfLines={1}>
                {featured.plate ? `Placa ${featured.plate}` : 'Sin placa'} ·{' '}
                {featured.currentMileage != null
                  ? `${featured.currentMileage.toLocaleString()} ${featured.mileageUnit}`
                  : 'Kilometraje sin registrar'}
              </Text>
            </View>
            {model?.modelUrl ? (
              <Pressable
                style={styles.modelLink}
                onPress={() =>
                  navigation.navigate('Vehicle3D', { id: featured.id })
                }
              >
                <Ionicons name="cube-outline" size={14} color={colors.primaryDark} />
                <Text style={styles.modelLinkText}>Ver 3D</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <MaintenanceHealthBar
          reminder={featured?.nextReminder}
          showHint={!featured}
        />

        <View style={styles.caption}>
          <View style={styles.stepIcon}>
            <Ionicons name={active.icon} size={17} color={colors.primaryDark} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.stepTitle}>{active.title}</Text>
            <Text style={styles.stepText}>{active.text}</Text>
          </View>
          <View style={styles.dots}>
            {STEPS.map((item, index) => (
              <View
                key={item.title}
                style={[styles.dot, index === step ? styles.dotActive : null]}
              />
            ))}
          </View>
        </View>

        <View style={styles.actions}>
          <Button
            title={featured ? 'Registrar mantenimiento' : 'Agregar mi vehiculo'}
            icon={featured ? 'build-outline' : 'add-circle-outline'}
            onPress={openMaintenance}
            style={{ flex: 1.35 }}
          />
          <Button
            title="Mi garaje"
            icon="car-sport-outline"
            variant="secondary"
            onPress={() =>
              navigation.navigate('Main', { screen: 'Garage' } as never)
            }
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  stage: {
    height: 260,
    backgroundColor: colors.primaryDark,
    justifyContent: 'flex-start',
  },
  heroPhoto: {
    width: '100%',
    height: 260,
    backgroundColor: colors.surfaceAlt,
  },
  heroEmpty: {
    height: 260,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  demoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(7, 14, 10, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(183, 243, 107, 0.28)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
  demoText: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(7, 14, 10, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  brandText: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  body: {
    padding: spacing.md,
    gap: spacing.md,
  },
  vehicleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  vehicleName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  vehicleMeta: {
    color: colors.textSoft,
    fontSize: 11,
  },
  modelLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  modelLinkText: {
    color: colors.primaryDark,
    fontSize: 11,
    fontWeight: '800',
  },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  stepText: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
  },
  dots: {
    gap: 4,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.24)',
  },
  dotActive: {
    height: 14,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
