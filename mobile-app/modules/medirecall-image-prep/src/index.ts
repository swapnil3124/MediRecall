import { requireNativeModule } from 'expo-modules-core';

export type QualityWarning =
  | 'BLURRY_IMAGE'
  | 'SEVERE_GLARE'
  | 'MODERATE_GLARE'
  | 'LOW_LIGHTING'
  | 'LOW_CONTRAST'
  | 'LOW_RESOLUTION';

export interface ImageQualityMetrics {
  laplacianVariance: number;
  glareRatio: number;
  meanBrightness: number;
  contrastStdDev: number;
  width: number;
  height: number;
  warnings: QualityWarning[];
  qualityStatus: 'GOOD' | 'FAIR' | 'POOR';
}

export interface PreprocessOptions {
  rotationDegrees?: 0 | 90 | 180 | 270;
  cropRect?: {
    x: number;
    y: number;
    width: number;
    height: number;
    normalized?: boolean;
  };
}

export interface PreprocessedResult {
  originalUri: string;
  workingOriginalUri: string;
  variants: {
    claheUri: string;
    dotMatrixUri: string;
    adaptiveThresholdUri: string;
  };
  quality: ImageQualityMetrics;
  processingTimeMs: number;
}

interface NativeMediRecallImagePrepModule {
  isOpenCvAvailable(): boolean;
  analyzeAndPreprocessAsync(uri: string, options?: PreprocessOptions): Promise<PreprocessedResult>;
  cleanupSessionFilesAsync(uris: string[]): Promise<number>;
}

const NativeModule = requireNativeModule<NativeMediRecallImagePrepModule>('MediRecallImagePrep');

export function isOpenCvAvailable(): boolean {
  return NativeModule.isOpenCvAvailable();
}

export async function analyzeAndPreprocessImage(
  uri: string,
  options?: PreprocessOptions
): Promise<PreprocessedResult> {
  return NativeModule.analyzeAndPreprocessAsync(uri, options);
}

export async function cleanupPreprocessedFiles(uris: string[]): Promise<number> {
  return NativeModule.cleanupSessionFilesAsync(uris);
}
