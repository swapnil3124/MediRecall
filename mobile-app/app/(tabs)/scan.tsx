import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Camera,
  Crop,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  Maximize2,
  RefreshCcw,
  RotateCw,
  ZoomIn,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  InteractiveCropOverlay,
  NormalizedCropRect,
} from '../../components/InteractiveCropOverlay';
import { AppButton, Card, DisclaimerBanner } from '../../components/ui';
import { RADIUS, SPACING } from '../../constants/theme';
import { useThemePalette } from '../../hooks/useThemePalette';
import { disposeOcrTempFiles, runOfflineOcrPipeline } from '../../ocr/ocrPipeline';
import { useAppStore } from '../../store/useAppStore';

const GUIDE_CROP: NormalizedCropRect = { x: 0.06, y: 0.28, width: 0.88, height: 0.44 };
const FULL_CROP: NormalizedCropRect = { x: 0, y: 0, width: 1, height: 1 };

export default function ScanScreen() {
  const { t } = useTranslation();
  const theme = useThemePalette();
  const router = useRouter();
  const { recrop } = useLocalSearchParams<{ recrop?: string }>();
  const { width: windowW, height: windowH } = useWindowDimensions();

  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );

  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [autofocusMode, setAutofocusMode] = useState<'on' | 'off'>('on');
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const [guideCropDefault, setGuideCropDefault] = useState(true);

  const [capturing, setCapturing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [capturedDims, setCapturedDims] = useState<{ width: number; height: number } | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [cropEnabled, setCropEnabled] = useState(false);
  const [cropRectNorm, setCropRectNorm] = useState<NormalizedCropRect>(GUIDE_CROP);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scanSession = useAppStore((s) => s.scanSession);
  const setScanSession = useAppStore((s) => s.setScanSession);

  // Support jumping back from Review screen to recrop/rotate the original captured image
  useEffect(() => {
    if (recrop === '1' && scanSession.imageUri) {
      const uri = scanSession.imageUri;
      setCapturedUri(uri);
      setRotation(0);
      setCropEnabled(true);
      setCropRectNorm(GUIDE_CROP);
      setErrorMsg(null);
      Image.getSize(
        uri,
        (w, h) => setCapturedDims({ width: w, height: h }),
        () => setCapturedDims({ width: 1200, height: 1600 })
      );
    }
  }, [recrop, scanSession.imageUri]);

  const handleTapToFocus = (evt: GestureResponderEvent) => {
    const { locationX, locationY } = evt.nativeEvent;
    setFocusPoint({ x: locationX, y: locationY });
    // Toggle autofocus cycle so Android CameraX triggers refocus cleanly
    setAutofocusMode('off');
    setTimeout(() => setAutofocusMode('on'), 60);
    setTimeout(() => setFocusPoint(null), 1100);
  };

  const handleCapture = async () => {
    if (!cameraRef.current || capturing || processing) return;
    setCapturing(true);
    setErrorMsg(null);
    try {
      await disposeOcrTempFiles(scanSession.tempUris);
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.92,
        skipProcessing: false,
      });
      if (photo?.uri) {
        setCapturedUri(photo.uri);
        setCapturedDims({ width: photo.width, height: photo.height });
        setRotation(0);
        setCropEnabled(guideCropDefault);
        setCropRectNorm(guideCropDefault ? GUIDE_CROP : FULL_CROP);
      }
    } catch {
      setErrorMsg(
        t('scanner.captureError', 'Could not capture photo. Hold the camera steady and try again.')
      );
    } finally {
      setCapturing(false);
    }
  };

  const handleGalleryImport = async () => {
    if (processing) return;
    setErrorMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t('scanner.title'), t('scanner.galleryDenied'));
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsEditing: false,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        await disposeOcrTempFiles(scanSession.tempUris);
        const asset = res.assets[0];
        setCapturedUri(asset.uri);
        setCapturedDims({ width: asset.width, height: asset.height });
        setRotation(0);
        setCropEnabled(false);
        setCropRectNorm(FULL_CROP);
      }
    } catch {
      setErrorMsg(
        t('scanner.galleryError', 'Could not open selected image. Please try another photo.')
      );
    }
  };

  const handleRunOcr = async () => {
    if (!capturedUri || processing) return;
    setProcessing(true);
    setErrorMsg(null);

    try {
      await disposeOcrTempFiles(scanSession.tempUris);
      const useCustomCrop =
        cropEnabled &&
        (cropRectNorm.x > 0.01 ||
          cropRectNorm.y > 0.01 ||
          cropRectNorm.width < 0.98 ||
          cropRectNorm.height < 0.98);

      const output = await runOfflineOcrPipeline(capturedUri, {
        rotationDegrees: rotation,
        cropRect: useCustomCrop
          ? {
              x: cropRectNorm.x,
              y: cropRectNorm.y,
              width: cropRectNorm.width,
              height: cropRectNorm.height,
              normalized: true,
            }
          : undefined,
      });

      const rawText = output.consensus.fields.rawOcrText.trim();
      setScanSession({
        imageUri: capturedUri,
        workingOriginalUri: output.preprocessed.workingOriginalUri,
        tempUris: output.tempUrisToCleanup,
        quality: output.preprocessed.quality,
        extractedFields: output.consensus.fields,
        ocrTimeMs: Math.round(output.totalOcrTimeMs + output.preprocessTimeMs),
        lastResult: null,
      });

      if (!rawText) {
        setErrorMsg(t('scanner.emptyOcrError'));
      }
      router.push('/review');
    } catch {
      setErrorMsg(
        t(
          'scanner.ocrFailedActionable',
          'We could not reliably read the packaging text. Move closer, reduce foil glare, or enter the batch number manually.'
        )
      );
    } finally {
      setProcessing(false);
    }
  };

  const instructions = t('scanner.instructions', { returnObjects: true }) as string[];
  const horizontalPad = SPACING.lg * 2;
  const maxStageW = Math.max(240, windowW - horizontalPad);
  const maxStageH = Math.min(360, Math.max(220, windowH * 0.44));

  // Compute post-rotation preview dimensions that map 1-to-1 with normalized crop coordinates
  const natW = capturedDims
    ? rotation % 180 === 0
      ? capturedDims.width
      : capturedDims.height
    : 3;
  const natH = capturedDims
    ? rotation % 180 === 0
      ? capturedDims.height
      : capturedDims.width
    : 4;
  const fitScale = Math.min(maxStageW / Math.max(1, natW), maxStageH / Math.max(1, natH));
  const stageW = Math.round(natW * fitScale);
  const stageH = Math.round(natH * fitScale);
  const imgRenderW = rotation % 180 === 0 ? stageW : stageH;
  const imgRenderH = rotation % 180 === 0 ? stageH : stageW;

  if (capturedUri) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.root, { backgroundColor: theme.background }]}
      >
        <ScrollView
          contentContainerStyle={styles.previewContainer}
          scrollEnabled={!cropEnabled}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.screenTitle, { color: theme.textPrimary }]}>
              {t('scanner.previewTitle', 'Align & Crop Label')}
            </Text>
            <Text style={[styles.cropHintBadge, { color: theme.primary }]}>
              {cropEnabled
                ? t('scanner.cropCustom', 'Crop Box Active')
                : t('scanner.cropFull', 'Full Photo')}
            </Text>
          </View>

          <View
            style={[
              styles.stageOuter,
              {
                borderColor: theme.border,
                backgroundColor: '#0B1310',
                minHeight: Math.min(240, stageH),
              },
            ]}
          >
            <View style={{ width: stageW, height: stageH, position: 'relative', overflow: 'hidden' }}>
              <Image
                source={{ uri: capturedUri }}
                style={{
                  position: 'absolute',
                  width: imgRenderW,
                  height: imgRenderH,
                  left: (stageW - imgRenderW) / 2,
                  top: (stageH - imgRenderH) / 2,
                  transform: [{ rotate: `${rotation}deg` }],
                }}
                resizeMode="stretch"
              />
              {cropEnabled ? (
                <InteractiveCropOverlay
                  boxWidth={stageW}
                  boxHeight={stageH}
                  crop={cropRectNorm}
                  onChange={setCropRectNorm}
                  accentColor="#10B981"
                />
              ) : null}
            </View>
          </View>

          <Text style={[styles.helperCaption, { color: theme.textSecondary }]}>
            {cropEnabled
              ? t(
                  'scanner.cropDragHint',
                  'Drag corners or move the frame over only the medicine name, batch number, and expiry date.'
                )
              : t(
                  'scanner.cropFullHint',
                  'Using full photo. Enable Crop Label if background text or screens are visible.'
                )}
          </Text>

          <View style={styles.previewTools}>
            <Pressable
              onPress={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
              style={[styles.toolChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={t('scanner.rotate')}
            >
              <RotateCw size={16} color={theme.primary} />
              <Text style={[styles.toolText, { color: theme.textPrimary }]} numberOfLines={1}>
                {t('scanner.rotate')} ({rotation}°)
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (!cropEnabled) {
                  setCropEnabled(true);
                  setCropRectNorm(GUIDE_CROP);
                } else {
                  setCropEnabled(false);
                  setCropRectNorm(FULL_CROP);
                }
              }}
              style={[
                styles.toolChip,
                {
                  backgroundColor: cropEnabled ? theme.primaryLight : theme.surface,
                  borderColor: cropEnabled ? theme.primary : theme.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('scanner.cropFocus')}
            >
              {cropEnabled ? (
                <Maximize2 size={16} color={theme.primary} />
              ) : (
                <Crop size={16} color={theme.primary} />
              )}
              <Text style={[styles.toolText, { color: theme.textPrimary }]} numberOfLines={1}>
                {cropEnabled
                  ? t('scanner.useFullPhoto', 'Use Full')
                  : t('scanner.cropFocus')}
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <Card
              theme={theme}
              style={{ backgroundColor: theme.nearMatchBg, borderColor: theme.nearMatchBorder }}
            >
              <Text style={{ color: theme.nearMatch, fontSize: 13, lineHeight: 19 }}>
                {errorMsg}
              </Text>
            </Card>
          ) : null}

          {processing ? (
            <Card theme={theme} style={styles.loadingCard}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text style={[styles.loadingText, { color: theme.textPrimary }]}>
                {t('scanner.processingOcr')}
              </Text>
            </Card>
          ) : (
            <View style={{ gap: SPACING.sm }}>
              <AppButton
                title={t('scanner.runOcr')}
                onPress={() => void handleRunOcr()}
                theme={theme}
              />
              <AppButton
                title={t('scanner.retake')}
                onPress={() => {
                  setCapturedUri(null);
                  setErrorMsg(null);
                }}
                theme={theme}
                variant="outline"
                icon={<RefreshCcw size={18} color={theme.primary} />}
              />
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const cameraHeight = Math.min(370, Math.max(240, windowH * 0.42));

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <Text style={[styles.screenTitle, { color: theme.textPrimary }]}>
            {t('scanner.title')}
          </Text>
          <Pressable
            onPress={() => setGuideCropDefault((v) => !v)}
            style={[
              styles.modePill,
              {
                backgroundColor: guideCropDefault ? theme.primaryLight : theme.surface,
                borderColor: guideCropDefault ? theme.primary : theme.border,
              },
            ]}
          >
            <Crop size={13} color={theme.primary} />
            <Text style={{ color: theme.primaryDark, fontSize: 11, fontWeight: '700' }}>
              {guideCropDefault
                ? t('scanner.guideCropOn', 'Auto-Crop Guide: ON')
                : t('scanner.guideCropOff', 'Full Frame')}
            </Text>
          </Pressable>
        </View>

        {!permission?.granted ? (
          <Card theme={theme} style={{ gap: SPACING.md }}>
            <Text style={[styles.permTitle, { color: theme.textPrimary }]}>
              {t('scanner.permissionTitle')}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 20 }}>
              {t('scanner.permissionBody')}
            </Text>
            <AppButton
              title={t('scanner.grantPermission')}
              onPress={() => void requestPermission()}
              theme={theme}
              icon={<Camera size={18} color={theme.white} />}
            />
            <AppButton
              title={t('scanner.importGallery')}
              onPress={() => void handleGalleryImport()}
              theme={theme}
              variant="secondary"
              icon={<ImageIcon size={18} color={theme.primary} />}
            />
          </Card>
        ) : (
          <>
            <Pressable
              onPress={handleTapToFocus}
              style={[styles.cameraWrap, { height: cameraHeight }]}
              accessibilityLabel={t('scanner.tapToFocus', 'Camera preview, tap to focus')}
            >
              {isFocused ? (
                <CameraView
                  ref={cameraRef}
                  style={styles.camera}
                  facing="back"
                  enableTorch={torch}
                  zoom={zoom}
                  autofocus={autofocusMode}
                />
              ) : null}

              {guideCropDefault ? (
                <View pointerEvents="none" style={styles.overlay}>
                  <View style={styles.alignFrame}>
                    <Text style={styles.frameLabel}>BATCH NO. • MED NAME • EXP.</Text>
                  </View>
                </View>
              ) : null}

              {focusPoint ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.focusRing,
                    { left: focusPoint.x - 24, top: focusPoint.y - 24 },
                  ]}
                />
              ) : null}
            </Pressable>

            <View style={styles.controlsRow}>
              <Pressable
                onPress={() => setTorch((v) => !v)}
                style={[styles.ctrlBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={torch ? t('scanner.flashOn') : t('scanner.flashOff')}
              >
                {torch ? (
                  <Flashlight size={20} color={theme.primary} />
                ) : (
                  <FlashlightOff size={20} color={theme.textSecondary} />
                )}
                <Text style={[styles.ctrlLabel, { color: theme.textPrimary }]} numberOfLines={1}>
                  {torch ? t('scanner.flashOn') : t('scanner.flashOff')}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleCapture()}
                disabled={capturing}
                style={[styles.captureBtn, { backgroundColor: theme.primary }]}
                accessibilityRole="button"
                accessibilityLabel={t('scanner.capture')}
              >
                {capturing ? (
                  <ActivityIndicator color={theme.white} />
                ) : (
                  <Camera size={26} color={theme.white} />
                )}
              </Pressable>

              <Pressable
                onPress={() => setZoom((z) => (z === 0 ? 0.25 : z === 0.25 ? 0.5 : 0))}
                style={[styles.ctrlBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={t('scanner.zoom', 'Toggle zoom')}
              >
                <ZoomIn size={20} color={theme.primary} />
                <Text style={[styles.ctrlLabel, { color: theme.textPrimary }]}>
                  {zoom === 0 ? '1.0x' : zoom === 0.25 ? '1.5x' : '2.0x'}
                </Text>
              </Pressable>
            </View>

            <AppButton
              title={t('scanner.importGallery')}
              onPress={() => void handleGalleryImport()}
              theme={theme}
              variant="outline"
              icon={<ImageIcon size={18} color={theme.primary} />}
            />
          </>
        )}

        <Card theme={theme} style={{ gap: 6 }}>
          {Array.isArray(instructions)
            ? instructions.map((line, i) => (
                <Text key={i} style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 18 }}>
                  • {line}
                </Text>
              ))
            : null}
        </Card>

        <DisclaimerBanner text={t('disclaimer.short')} theme={theme} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  previewContainer: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  screenTitle: { fontSize: 20, fontWeight: '800' },
  cropHintBadge: { fontSize: 12, fontWeight: '700' },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    minHeight: 34,
  },
  permTitle: { fontSize: 17, fontWeight: '700' },
  cameraWrap: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: '#000',
    position: 'relative',
  },
  camera: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFill,
  },
  alignFrame: {
    position: 'absolute',
    left: '6%',
    top: '28%',
    width: '88%',
    height: '44%',
    borderWidth: 2,
    borderColor: '#10B981',
    borderStyle: 'dashed',
    borderRadius: RADIUS.md,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 6,
    backgroundColor: 'rgba(8, 127, 91, 0.08)',
  },
  frameLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  focusRing: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#10B981',
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginVertical: SPACING.xs,
    gap: SPACING.sm,
  },
  ctrlBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    minWidth: 84,
    minHeight: 54,
    gap: 4,
  },
  ctrlLabel: { fontSize: 11, fontWeight: '600' },
  captureBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  stageOuter: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  helperCaption: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  previewTools: { flexDirection: 'row', gap: SPACING.sm },
  toolChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    minHeight: 48,
  },
  toolText: { fontSize: 13, fontWeight: '600' },
  loadingCard: { alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.xl },
  loadingText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
