import { requireNativeModule } from 'expo-modules-core';

export interface OcrFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrElement {
  text: string;
  confidence: number | null;
  angle: number;
  frame: OcrFrame | null;
}

export interface OcrLine {
  text: string;
  confidence: number | null;
  angle: number;
  frame: OcrFrame | null;
  elements: OcrElement[];
}

export interface OcrBlock {
  text: string;
  frame: OcrFrame | null;
  lines: OcrLine[];
}

export interface OcrResult {
  text: string;
  blocks: OcrBlock[];
  processingTimeMs: number;
  script: string;
  engine: string;
}

interface NativeMediRecallOcrModule {
  recognizeImageAsync(uri: string, script?: 'latin' | 'devanagari'): Promise<OcrResult>;
  isBundledModelAvailable(): boolean;
}

const NativeModule = requireNativeModule<NativeMediRecallOcrModule>('MediRecallOcr');

export async function recognizeImage(
  uri: string,
  script: 'latin' | 'devanagari' = 'latin'
): Promise<OcrResult> {
  return NativeModule.recognizeImageAsync(uri, script);
}

export function isBundledOcrAvailable(): boolean {
  return NativeModule.isBundledModelAvailable();
}
