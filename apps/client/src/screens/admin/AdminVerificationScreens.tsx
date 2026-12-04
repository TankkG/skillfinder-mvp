import { Ionicons } from '@expo/vector-icons';
import type { ProfessionalVerification } from '@skillfinder/shared';
import {
  PROFESSIONAL_VERIFICATION_STATUS_LABELS,
  PROFESSIONAL_VERIFICATION_STATUSES,
} from '@skillfinder/shared';
import React, { useState } from 'react';
import {
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { adminApi } from '../../api/services';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorNotice,
  Input,
  LoadingView,
  Muted,
  Row,
  Screen,
  SectionTitle,
  Title,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { colors, radius, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { formatDateTime } from '../../utils/format';

type ReviewStatus = 'approved' | 'rejected' | 'resubmission_required' | 'in_review';

const tone = (
  status: string,
): 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' => {
  if (status === 'approved') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'in_review') return 'info';
  if (status === 'rejected') return 'danger';
  if (status === 'resubmission_required') return 'warning';
  return 'neutral';
};

const statusOptions = [
  { key: '', label: 'Todas' },
  { key: PROFESSIONAL_VERIFICATION_STATUSES.PENDING, label: 'Pendientes' },
  { key: PROFESSIONAL_VERIFICATION_STATUSES.IN_REVIEW, label: 'En revision' },
  { key: PROFESSIONAL_VERIFICATION_STATUSES.APPROVED, label: 'Aprobadas' },
  { key: PROFESSIONAL_VERIFICATION_STATUSES.REJECTED, label: 'Rechazadas' },
  {
    key: PROFESSIONAL_VERIFICATION_STATUSES.RESUBMISSION_REQUIRED,
    label: 'Nueva documentacion',
  },
];

export const AdminVerificationsScreen: React.FC = () => {
  const [status, setStatus] = useState('');
  const verifications = useAsync(
    () => adminApi.verifications(status || undefined),
    [status],
  );
  const [reviewing, setReviewing] = useState<{
    id: string;
    status: ReviewStatus;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const items = verifications.data?.items ?? [];

  const runReview = async (
    verification: ProfessionalVerification,
    next: ReviewStatus,
  ) => {
    setBusy(verification.id);
    setError(null);
    setMessage(null);
    try {
      await adminApi.reviewVerification(verification.id, {
        status: next,
        reason: reason.trim() || undefined,
      });
      setReviewing(null);
      setReason('');
      setMessage('La verificacion fue actualizada.');
      await verifications.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen scroll>
      <Title>Verificaciones de negocio</Title>
      <Muted>
        Revisa fotos del negocio y comprobantes privados. Aprobar habilita el
        perfil profesional en el directorio.
      </Muted>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {statusOptions.map((option) => (
          <Chip
            key={option.key || 'all'}
            label={option.label}
            selected={status === option.key}
            onPress={() => setStatus(option.key)}
          />
        ))}
      </ScrollView>

      {error ? <ErrorNotice message={error} /> : null}
      {message ? (
        <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
          <Text style={{ color: colors.success, fontWeight: '700' }}>{message}</Text>
        </Card>
      ) : null}

      {verifications.loading && !verifications.data ? <LoadingView /> : null}
      {verifications.error ? (
        <ErrorNotice
          message={verifications.error}
          onRetry={() => void verifications.reload()}
        />
      ) : null}
      {!verifications.loading && items.length === 0 ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title="Sin verificaciones"
          message="No hay verificaciones con este estado."
        />
      ) : null}

      {items.map((verification) => (
        <Card key={verification.id} style={{ gap: spacing.sm }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>Profesional</Text>
              <Text style={styles.smallMuted}>
                ID {verification.professionalId}
              </Text>
            </View>
            <Badge
              tone={tone(verification.status)}
              label={
                PROFESSIONAL_VERIFICATION_STATUS_LABELS[verification.status] ??
                verification.status
              }
            />
          </Row>

          {verification.submittedAt ? (
            <Text style={styles.smallMuted}>
              Enviado {formatDateTime(verification.submittedAt)}
            </Text>
          ) : null}

          <SectionTitle>Fotos del negocio</SectionTitle>
          {verification.businessPhotoUrls.length === 0 ? (
            <Muted>Sin fotos del negocio.</Muted>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.sm }}
            >
              {verification.businessPhotoUrls.map((url, index) => (
                <Image
                  key={`${verification.id}-photo-${index}`}
                  source={{ uri: url }}
                  style={styles.photo}
                />
              ))}
            </ScrollView>
          )}

          {verification.proofDocumentUrl ? (
            <Card style={{ gap: spacing.xs, backgroundColor: colors.surfaceAlt }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bold}>Comprobante privado</Text>
                  <Text style={styles.smallMuted}>
                    {verification.proofDocumentName ?? 'Documento'}
                  </Text>
                </View>
                <Ionicons
                  name="document-lock-outline"
                  size={20}
                  color={colors.primary}
                />
              </Row>
              <Button
                title="Abrir comprobante"
                small
                variant="secondary"
                onPress={() => void Linking.openURL(verification.proofDocumentUrl!)}
              />
            </Card>
          ) : (
            <Muted>Sin comprobante adjunto.</Muted>
          )}

          {verification.rejectionReason ? (
            <Text style={styles.warning}>
              Motivo: {verification.rejectionReason}
            </Text>
          ) : null}

          {reviewing?.id === verification.id ? (
            <View style={{ gap: spacing.sm }}>
              <Input
                label="Motivo (opcional para aprobar)"
                value={reason}
                onChangeText={setReason}
                multiline
                placeholder="Explica el rechazo o la documentacion faltante."
              />
              <Row style={{ gap: spacing.sm }}>
                <Button
                  title="Cancelar"
                  variant="secondary"
                  small
                  onPress={() => {
                    setReviewing(null);
                    setReason('');
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Confirmar decision"
                  small
                  loading={busy === verification.id}
                  onPress={() =>
                    void runReview(verification, reviewing.status)
                  }
                  style={{ flex: 1 }}
                />
              </Row>
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {verification.status === 'pending' ||
              verification.status === 'in_review' ||
              verification.status === 'resubmission_required' ? (
                <Button
                  title="Aprobar"
                  icon="checkmark-circle-outline"
                  small
                  loading={busy === verification.id}
                  onPress={() => void runReview(verification, 'approved')}
                />
              ) : null}
              <Row style={{ gap: spacing.sm }}>
                {verification.status !== 'rejected' ? (
                  <Button
                    title="Rechazar"
                    variant="secondary"
                    small
                    onPress={() => {
                      setReviewing({ id: verification.id, status: 'rejected' });
                      setReason('');
                    }}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {verification.status !== 'approved' ? (
                  <Button
                    title="Pedir documentos"
                    variant="secondary"
                    small
                    onPress={() => {
                      setReviewing({
                        id: verification.id,
                        status: 'resubmission_required',
                      });
                      setReason('');
                    }}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </Row>
              {verification.status === 'pending' ? (
                <Button
                  title="Marcar en revision"
                  variant="ghost"
                  small
                  onPress={() => void runReview(verification, 'in_review')}
                />
              ) : null}
            </View>
          )}
        </Card>
      ))}
    </Screen>
  );
};

const styles = StyleSheet.create({
  bold: {
    fontWeight: '700',
    color: colors.text,
    fontSize: 15,
  },
  smallMuted: {
    color: colors.textMuted,
    fontSize: 12,
  },
  warning: {
    color: colors.warning,
    fontSize: 12,
  },
  photo: {
    width: 140,
    height: 105,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
});
