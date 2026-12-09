import React from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { Muted } from './ui';
import { colors, radius, spacing } from '../theme';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const modelViewerDoc = (
  modelUrl: string,
  plate?: string | null,
  showControls = true,
): string => {
  const safeModelUrl = modelUrl.replace(/"/g, '&quot;');
  const safePlate = plate ? escapeHtml(plate) : '';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; height: 100%; background: #0b0f0c; overflow: hidden; font-family: system-ui, sans-serif; }
  model-viewer {
    width: 100%;
    height: 100%;
    background: radial-gradient(circle at 50% 42%, #223126 0%, #131b16 48%, #090d0b 100%);
    --poster-color: transparent;
  }
  .hud { position: absolute; left: 12px; right: 12px; bottom: 12px; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; pointer-events: none; }
  .plate { pointer-events: none; background: rgba(0,0,0,0.65); color: #f8fafc; border: 2px solid #e2e8f0; border-radius: 8px; padding: 6px 12px; font-weight: 700; letter-spacing: 2px; font-size: 15px; }
  .controls { display: flex; gap: 8px; pointer-events: auto; }
  button { border: 0; border-radius: 8px; padding: 9px 12px; font-weight: 600; font-size: 13px; background: #16a34a; color: white; cursor: pointer; }
  button.secondary { background: rgba(255,255,255,0.16); color: #f8fafc; }
</style>
<script type="module" src="https://unpkg.com/@google/model-viewer/dist/model-viewer.min.js"></script>
</head>
<body>
  <model-viewer
    src="${safeModelUrl}"
    camera-controls
    auto-rotate
    auto-rotate-delay="1200"
    rotation-per-second="16deg"
    camera-orbit="32deg 68deg auto"
    min-field-of-view="18deg"
    max-field-of-view="45deg"
    environment-image="neutral"
    exposure="1.15"
    shadow-intensity="1.15"
    shadow-softness="0.9"
    tone-mapping="aces"
    interaction-prompt="none"
    touch-action="pan-y"
  ></model-viewer>
  <div class="hud">
    ${safePlate ? `<div class="plate">${safePlate}</div>` : '<span></span>'}
    ${
      showControls
        ? `<div class="controls">
      <button id="reset" class="secondary">Reiniciar vista</button>
      <button id="full">Pantalla completa</button>
    </div>`
        : ''
    }
  </div>
  <script>
    const viewer = document.querySelector('model-viewer');
    const reset = document.getElementById('reset');
    const full = document.getElementById('full');
    if (reset) reset.addEventListener('click', () => {
      viewer.cameraOrbit = '32deg 68deg auto';
      viewer.fieldOfView = 'auto';
      if (viewer.resetTurntableRotation) viewer.resetTurntableRotation();
      if (viewer.jumpCameraToGoal) viewer.jumpCameraToGoal();
    });
    if (full) full.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        const target = document.documentElement;
        if (target.requestFullscreen) target.requestFullscreen();
      } else if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    });
  </script>
</body>
</html>`;
};

const Iframe = 'iframe' as unknown as React.ComponentType<{
  srcDoc?: string;
  style?: object;
  title?: string;
}>;

export interface Vehicle3DViewerProps {
  modelUrl?: string | null;
  previewUrl?: string | null;
  plate?: string | null;
  height?: number;
  note?: string | null;
  emptyMessage?: string;
  showControls?: boolean;
}

/**
 * Visor reutilizable para el GLB del vehiculo. En web usa <model-viewer>
 * embebido; en plataformas nativas recurre a la vista previa entregada por el
 * proveedor o a un mensaje claro, nunca a un modelo simulado.
 */
export const Vehicle3DViewer: React.FC<Vehicle3DViewerProps> = ({
  modelUrl,
  previewUrl,
  plate,
  height = 420,
  note,
  emptyMessage = 'El visor 3D interactivo esta disponible en la version web. En esta plataforma puedes consultar la vista previa cuando el proveedor la entregue.',
  showControls = true,
}) => {
  if (modelUrl && Platform.OS === 'web') {
    return (
      <View style={styles.wrap}>
        <Iframe
          title="Modelo 3D del vehiculo"
          srcDoc={modelViewerDoc(modelUrl, plate, showControls)}
          style={{
            borderWidth: 0,
            width: '100%',
            height,
            borderRadius: radius.md,
          }}
        />
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
    );
  }

  if (previewUrl) {
    return (
      <View style={styles.wrap}>
        <Image source={{ uri: previewUrl }} style={[styles.preview, { height }]} />
        <Muted center>Vista previa del modelo generado.</Muted>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.empty}>
      <Muted center>{emptyMessage}</Muted>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    gap: spacing.xs,
  },
  preview: {
    width: '100%',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  empty: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  note: {
    color: colors.textMuted,
    fontSize: 12,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
  },
});
