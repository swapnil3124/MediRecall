import type { OcrLine, OcrResult } from '../modules/medirecall-ocr/src';
import { ExtractedMedicineFields } from '../verification/types';
import { FieldEvidence, FieldEvidenceMap } from './types';

export interface ParsedFieldEvidence {
  fields: ExtractedMedicineFields;
  fieldEvidence: FieldEvidenceMap;
  completenessScore: number;
  detectedLabels: string[];
}

interface PositionedLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number | null;
}

// --- Rejection Patterns ---

const NOISE_EXACT_OR_PREFIX =
  /^(?:mrp|m\.?r\.?p\.?|rs\.?|inr|price|incl\.?|inclusive|of all taxes|lic\.?\s*no|mfg\.?\s*lic|m\.?l\.?\s*no|dl\.?\s*no|reg\.?\s*no|gtin|ean|schedule\s*[hgx]|keep\s+out|store\s+(?:in|below|at)|protect\s+from|for\s+external|dosage\s*:|directions?\s*:|composition\s*:|each\s+(?:film|uncoated|hard|capsule|tablet|5\s*ml)|warning|caution|shake\s+well|synthetic\s+test|synthetic\s+—|synthetic\s+pharmaceutical|not\s+for\s+dispensing|copyright|©|http:\/\/|https:\/\/|localhost)/i;

const UI_OR_SLOGAN_NOISE =
  /\b(?:not\s+for\s+dispensing|synthetic\s+test|for\s+testing\s+only|keep\s+out\s+of\s+reach|store\s+in\s+a\s+cool|protect\s+from\s+light|physician|registered\s+medical\s+practitioner|all\s+rights\s+reserved|scroll|window|browser|localhost)\b/i;

const ADDRESS_INDICATORS =
  /\b(?:plot\s*no|survey\s*no|khasra|sector|phase|industrial\s+area|indl\.?\s*area|gidc|sidcul|midc|road|rd\.|marg|distt?\.?|district|tehsil|taluka|village|vill\.|pin\s*[:.-]?\s*\d{6}|india)\b/i;

// --- Batch Extraction Patterns ---

const BATCH_LABEL_REGEX =
  /\b(?:B\.?\s*N[O0]\.?|B\.?\s*N\.?|BATCH\s*(?:N[O0]\.?|NUMBER|CODE)?|L[O0]T\s*(?:N[O0]\.?|NUMBER)?|B\s*\/\s*N|8\.?\s*N[O0]\.?)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\/._-]{1,22})/i;

const BATCH_LABEL_ONLY_REGEX =
  /^(?:B\.?\s*N[O0]\.?|B\.?\s*N\.?|BATCH\s*(?:N[O0]\.?|NUMBER|CODE)?|L[O0]T\s*(?:N[O0]\.?|NUMBER)?|B\s*\/\s*N|8\.?\s*N[O0]\.?)\s*[:.#-]?$/i;

// --- Date Extraction Patterns ---

const DATE_TOKEN =
  '(?:[A-Za-z]{3,9}[\\s\\/.,-]+\\d{2,4}|\\d{1,2}[\\s\\/.-]\\d{1,2}[\\s\\/.-]\\d{2,4}|\\d{1,2}[\\s\\/.-]\\d{2,4})';

const MFG_LABEL_REGEX = new RegExp(
  `\\b(?:MFG\\.?\\s*(?:DATE|DT\\.?)?|MFD\\.?\\s*(?:DATE|DT\\.?)?|MANUFACTURING\\s+DATE|M\\.?\\s*D\\.?|DATE\\s+OF\\s+MFG)\\s*[:.#-]?\\s*(${DATE_TOKEN})`,
  'i'
);

const EXP_LABEL_REGEX = new RegExp(
  `\\b(?:EXP\\.?\\s*(?:DATE|DT\\.?)?|EXPIRY\\s*(?:DATE)?|USE\\s+BEFORE|BEST\\s+BEFORE|E\\.?\\s*D\\.?)\\s*[:.#-]?\\s*(${DATE_TOKEN})`,
  'i'
);

// --- Manufacturer vs Marketer ---

const MFR_LABEL_REGEX =
  /\b(?:MFG\.?\s*BY|MFD\.?\s*BY|MANUFACTURED\s+BY|MANUFACTURER|MANUFACTURED\s+FOR|M\/S\.?)\s*[:.-]?\s*(.*)$/i;

const MARKETER_LABEL_REGEX = /\b(?:MARKETED\s+BY|MKTD\.?\s*BY|MKT\.?\s*BY)\s*[:.-]?\s*(.*)$/i;

const COMPANY_SUFFIX_REGEX =
  /\b(?:PHARMA(?:CEUTICALS)?|LABORATORIES|LABS|PVT\.?\s*LTD\.?|PRIVATE\s+LIMITED|LTD\.?|LIMITED|LLP|HEALTHCARE|BIOTECH|FORMULATIONS|REMEDIES|MEDITEK|BIOSCIENCES)\b/i;

// --- Medicine Signals ---

const PHARMA_DOSAGE_REGEX =
  /\b(?:TABLET(?:S)?|TAB(?:S)?\.?|CAPSULE(?:S)?|CAP(?:S)?\.?|INJECTION(?:S)?|INJ\.?|SYRUP|SUSPENSION|SUSP\.?|ORAL\s+SOLUTION|OINTMENT|CREAM|GEL|DROPS|BOLUS|POWDER|INFUSION)\b/i;

const PHARMACOPEIA_OR_STRENGTH_REGEX =
  /\b(?:I\.?P\.?|B\.?P\.?|U\.?S\.?P\.?|\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|ml|iu|%|w\/v|w\/w|mg\/ml|mg\/5ml))\b/i;

const STRENGTH_REGEX =
  /\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|ml|iu|%|w\/v|w\/w|mg\/ml|mg\/5ml)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:mg|ml|g))?)\b/i;

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function normalizeRawOcrText(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .replace(/[|]/g, 'I')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Reconstruct reading-order lines using ML Kit bounding boxes so horizontally
 * adjacent label + value blocks (e.g., "B.No." | "GTL1317") are merged cleanly.
 */
function buildSpatialLines(ocrResult: OcrResult): PositionedLine[] {
  const flat: PositionedLine[] = [];
  for (const block of ocrResult.blocks || []) {
    for (const line of block.lines || []) {
      const text = normalizeRawOcrText(line.text);
      if (!text) continue;
      flat.push({
        text,
        x: line.frame?.x ?? 0,
        y: line.frame?.y ?? flat.length * 30,
        width: line.frame?.width ?? text.length * 10,
        height: line.frame?.height ?? 24,
        confidence: line.confidence ?? null,
      });
    }
  }

  if (flat.length === 0 && ocrResult.text.trim()) {
    const rawLines = ocrResult.text.split(/\r?\n/);
    rawLines.forEach((ln, idx) => {
      const text = normalizeRawOcrText(ln);
      if (text) {
        flat.push({ text, x: 0, y: idx * 30, width: text.length * 10, height: 24, confidence: null });
      }
    });
    return flat;
  }

  flat.sort((a, b) => a.y - b.y || a.x - b.x);

  const merged: PositionedLine[] = [];
  for (const curr of flat) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const prevMidY = prev.y + prev.height / 2;
      const currMidY = curr.y + curr.height / 2;
      const avgH = Math.max(12, (prev.height + curr.height) / 2);
      const sameRow = Math.abs(currMidY - prevMidY) <= avgH * 0.55;
      const toTheRight = curr.x >= prev.x + prev.width * 0.6;
      if (sameRow && toTheRight) {
        prev.text = `${prev.text} ${curr.text}`.trim();
        prev.width = curr.x + curr.width - prev.x;
        if (prev.confidence !== null && curr.confidence !== null) {
          prev.confidence = Math.min(prev.confidence, curr.confidence);
        }
        continue;
      }
    }
    merged.push({ ...curr });
  }
  return merged;
}

function isValidParsedDate(raw: string): boolean {
  const s = raw.trim();
  // MMM YYYY / MMM-YY
  let m = s.match(/^([A-Za-z]{3,9})[\s\/.,-]+(\d{2,4})$/);
  if (m) {
    const mo = MONTH_MAP[m[1].toLowerCase()];
    const yr = Number(m[2]) < 100 ? 2000 + Number(m[2]) : Number(m[2]);
    return Boolean(mo && yr >= 2010 && yr <= 2040);
  }
  // MM/YYYY or MM/YY
  m = s.match(/^(\d{1,2})[\s\/.-](\d{2,4})$/);
  if (m) {
    const mo = Number(m[1]);
    const yr = Number(m[2]) < 100 ? 2000 + Number(m[2]) : Number(m[2]);
    return mo >= 1 && mo <= 12 && yr >= 2010 && yr <= 2040;
  }
  // DD/MM/YYYY
  m = s.match(/^(\d{1,2})[\s\/.-](\d{1,2})[\s\/.-](\d{2,4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const yr = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    return d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && yr >= 2010 && yr <= 2040;
  }
  return false;
}

function looksLikeDateOrPriceOrBarcodeOrPin(token: string, lineContext: string): boolean {
  const s = token.trim();
  if (/^(?:RS|INR|MRP)/i.test(s)) return true;
  if (/^\d+\.\d{2}$/.test(s)) return true; // price
  if (/^\d{12,14}$/.test(s)) return true; // EAN/GTIN barcode
  if (/^\d{10}$/.test(s) && /\b(?:ph|tel|mob|phone|call|helpline)\b/i.test(lineContext)) return true;
  if (/^\d{6}$/.test(s) && ADDRESS_INDICATORS.test(lineContext)) return true; // PIN code
  if (isValidParsedDate(s)) return true;
  if (/^\d+(?:\.\d+)?(?:MG|MCG|ML|GM|IU)$/i.test(s)) return true; // dosage strength
  return false;
}

function cleanBatchToken(raw: string, lineContext: string): string | null {
  const trimmed = raw.trim().replace(/^[:.#-]+|[,;.)]+$/g, '');
  if (trimmed.length < 2 || trimmed.length > 24) return null;
  if (looksLikeDateOrPriceOrBarcodeOrPin(trimmed, lineContext)) return null;
  if (
    /^(?:DATE|MFG|MFD|EXP|EXPIRY|MRP|QTY|TAB|TABS|CAP|CAPS|NET|NO\.?|NUMBER|CODE|LOT|BATCH|BY|SYNTHETIC|TESTING|DISPENSING|LABEL|ONLY|FOR)$/i.test(
      trimmed
    )
  ) {
    return null;
  }
  // Reject license numbers if line mentions Lic/M.L./DL/Reg
  if (/\b(?:lic\.?|m\.?l\.?|dl\.?\s*no|reg\.?\s*no)\b/i.test(lineContext) && !BATCH_LABEL_REGEX.test(lineContext)) {
    return null;
  }
  // Batch codes practically always contain digits or alphanumeric mix; reject pure common words
  if (/^[A-Za-z]+$/.test(trimmed) && trimmed.length > 4) return null;
  return trimmed.toUpperCase();
}

function inferDosageForm(text: string): string | null {
  const map: Array<[string, RegExp]> = [
    ['Tablet', /\b(?:tab(?:let)?s?)\b/i],
    ['Capsule', /\b(?:cap(?:sule)?s?)\b/i],
    ['Injection', /\b(?:inj(?:ection)?s?)\b/i],
    ['Syrup', /\b(?:syrup|susp(?:ension)?|oral\s+liquid|oral\s+solution)\b/i],
    ['Ointment', /\b(?:ointment|cream|gel)\b/i],
    ['Drops', /\b(?:drops)\b/i],
  ];
  for (const [label, rx] of map) {
    if (rx.test(text)) return label;
  }
  return null;
}

function stripAddressTail(rawCompany: string): string | null {
  let cleaned = rawCompany.replace(/\s+/g, ' ').trim();
  // Remove PIN codes and everything after common address markers
  const m = cleaned.match(
    /^(.*?(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Limited|LLP|Pharmaceuticals|Pharma|Laboratories|Labs|Healthcare|Biotech|Formulations|Remedies))(?:\s*[,;-]\s*.*)?$/i
  );
  if (m && m[1]) {
    cleaned = m[1].trim();
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.split(',')[0].trim();
  }
  if (cleaned.length < 4 || ADDRESS_INDICATORS.test(cleaned)) {
    // Reject if the extracted string itself is only an address (e.g. "Plot No 24, Sector 5")
    if (/^(?:plot|survey|khasra|sector|vill|village|dist|road|pin|gidc|sidcul)/i.test(cleaned)) {
      return null;
    }
  }
  return cleaned.length >= 4 ? cleaned : null;
}

function scoreMedicineCandidate(
  line: string,
  nextLine: string | undefined,
  lineIdx: number,
  manufacturerLineIdx: number
): { candidateText: string; score: number; reasons: string[] } | null {
  if (NOISE_EXACT_OR_PREFIX.test(line) || UI_OR_SLOGAN_NOISE.test(line)) return null;
  if (BATCH_LABEL_REGEX.test(line) || BATCH_LABEL_ONLY_REGEX.test(line)) return null;
  if (MFG_LABEL_REGEX.test(line) || EXP_LABEL_REGEX.test(line)) return null;
  if (MFR_LABEL_REGEX.test(line) || MARKETER_LABEL_REGEX.test(line)) return null;
  if (lineIdx === manufacturerLineIdx) return null;
  if (ADDRESS_INDICATORS.test(line)) return null;

  // Reject truncated lowercase fragments like "aptive" or "tion of"
  if (/^[a-z]{2,}/.test(line) && !PHARMA_DOSAGE_REGEX.test(line)) return null;
  if (line.length < 4) return null;

  const words = line.split(/\s+/).filter((w) => /[A-Za-z]{3,}/.test(w));
  if (words.length === 0) return null;

  // Combine with next line if next line is a strength/dosage continuation (e.g. "40mg (Telma 40)")
  let combined = line;
  if (
    nextLine &&
    !NOISE_EXACT_OR_PREFIX.test(nextLine) &&
    !BATCH_LABEL_REGEX.test(nextLine) &&
    !MFG_LABEL_REGEX.test(nextLine) &&
    !EXP_LABEL_REGEX.test(nextLine) &&
    !MFR_LABEL_REGEX.test(nextLine) &&
    !ADDRESS_INDICATORS.test(nextLine) &&
    (PHARMA_DOSAGE_REGEX.test(nextLine) || PHARMACOPEIA_OR_STRENGTH_REGEX.test(nextLine))
  ) {
    combined = `${line} ${nextLine}`.replace(/\s+/g, ' ').trim();
  }

  let score = 0;
  const reasons: string[] = [];

  if (PHARMA_DOSAGE_REGEX.test(combined)) {
    score += 2.5;
    reasons.push('dosage-form cue');
  }
  if (PHARMACOPEIA_OR_STRENGTH_REGEX.test(combined)) {
    score += 1.8;
    reasons.push('strength/pharmacopeia cue');
  }
  // Uppercase or Title-Cased product header near top of label
  if (/^[A-Z][A-Za-z0-9()+\-\/\s]{3,}$/.test(line)) {
    score += 1.0;
    reasons.push('title formatting');
  }
  if (words.length >= 2) {
    score += 0.8;
    reasons.push('multi-word product text');
  }
  if (lineIdx <= 2) {
    score += 0.5;
    reasons.push('upper label position');
  }
  if (COMPANY_SUFFIX_REGEX.test(line)) {
    score -= 2.5; // avoid mistaking company name for medicine name
  }

  // Fundamental safety rule: require >= 2.0 score; never accept random single fragments
  if (score < 2.0) return null;
  return { candidateText: combined, score, reasons };
}

export function parseStructuredMedicineFields(
  ocrResult: OcrResult,
  imageQualityStatus: 'GOOD' | 'FAIR' | 'POOR' | 'MANUAL' = 'GOOD',
  imageQualityWarnings: string[] = []
): ParsedFieldEvidence {
  const rawText = normalizeRawOcrText(ocrResult.text || '');
  const lines = buildSpatialLines(ocrResult);
  const detectedLabels: string[] = [];

  let batchEv: FieldEvidence = {
    value: null,
    reliability: 'NOT_DETECTED',
    source: 'OCR_LABELED',
    ocrConfidence: null,
    reason: 'No validated batch number label detected.',
  };
  let mfgEv: FieldEvidence = {
    value: null,
    reliability: 'NOT_DETECTED',
    source: 'OCR_LABELED',
    ocrConfidence: null,
    reason: 'No manufacturing date label detected.',
  };
  let expEv: FieldEvidence = {
    value: null,
    reliability: 'NOT_DETECTED',
    source: 'OCR_LABELED',
    ocrConfidence: null,
    reason: 'No expiry date label detected.',
  };
  let mfrEv: FieldEvidence = {
    value: null,
    reliability: 'NOT_DETECTED',
    source: 'OCR_LABELED',
    ocrConfidence: null,
    reason: 'No manufacturer label detected.',
  };
  let medEv: FieldEvidence = {
    value: null,
    reliability: 'NOT_DETECTED',
    source: 'OCR_CONTEXTUAL',
    ocrConfidence: null,
    reason: 'Insufficient pharmaceutical product evidence; left blank rather than guessing.',
  };

  let manufacturerLineIdx = -1;
  let marketerFallback: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const lineObj = lines[i];
    const line = lineObj.text;

    // 1. Batch-first extraction
    if (!batchEv.value) {
      if (BATCH_LABEL_ONLY_REGEX.test(line) && i + 1 < lines.length) {
        const nextLine = lines[i + 1].text;
        const firstTok = nextLine.split(/\s+/)[0] || '';
        const candidate = cleanBatchToken(firstTok, `${line} ${nextLine}`);
        if (candidate) {
          batchEv = {
            value: candidate,
            reliability: candidate.length >= 3 ? 'RELIABLY_DETECTED' : 'NEEDS_REVIEW',
            source: 'OCR_LABELED',
            ocrConfidence: lines[i + 1].confidence,
            matchedLabel: line,
            reason: `Extracted from next-line batch label "${line}".`,
          };
          detectedLabels.push('BATCH_LABEL_MULTILINE');
        }
      } else {
        const m = line.match(BATCH_LABEL_REGEX);
        if (m && m[1]) {
          const candidate = cleanBatchToken(m[1], line);
          if (candidate) {
            batchEv = {
              value: candidate,
              reliability: candidate.length >= 3 ? 'RELIABLY_DETECTED' : 'NEEDS_REVIEW',
              source: 'OCR_LABELED',
              ocrConfidence: lineObj.confidence,
              matchedLabel: m[0],
              reason: `Extracted from inline batch label.`,
            };
            detectedLabels.push('BATCH_LABEL');
          }
        }
      }
    }

    // 2. Manufacturing date
    if (!mfgEv.value) {
      const m = line.match(MFG_LABEL_REGEX);
      if (m && m[1] && isValidParsedDate(m[1])) {
        mfgEv = {
          value: m[1].trim(),
          reliability: 'RELIABLY_DETECTED',
          source: 'OCR_LABELED',
          ocrConfidence: lineObj.confidence,
          matchedLabel: 'MFG',
          reason: 'Validated date following manufacturing label.',
        };
        detectedLabels.push('MFG_LABEL');
      }
    }

    // 3. Expiry date
    if (!expEv.value) {
      const m = line.match(EXP_LABEL_REGEX);
      if (m && m[1] && isValidParsedDate(m[1])) {
        expEv = {
          value: m[1].trim(),
          reliability: 'RELIABLY_DETECTED',
          source: 'OCR_LABELED',
          ocrConfidence: lineObj.confidence,
          matchedLabel: 'EXP',
          reason: 'Validated date following expiry label.',
        };
        detectedLabels.push('EXP_LABEL');
      }
    }

    // 4. Manufacturer (distinct from Marketer)
    if (!mfrEv.value) {
      const m = line.match(MFR_LABEL_REGEX);
      if (m) {
        let rawCompany = (m[1] || '').trim();
        if (!rawCompany && i + 1 < lines.length) {
          rawCompany = lines[i + 1].text;
        } else if (
          rawCompany &&
          i + 1 < lines.length &&
          !COMPANY_SUFFIX_REGEX.test(rawCompany) &&
          COMPANY_SUFFIX_REGEX.test(lines[i + 1].text)
        ) {
          rawCompany = `${rawCompany} ${lines[i + 1].text}`;
        }
        const cleanedCompany = stripAddressTail(rawCompany);
        if (cleanedCompany) {
          manufacturerLineIdx = i;
          mfrEv = {
            value: cleanedCompany,
            reliability: COMPANY_SUFFIX_REGEX.test(cleanedCompany)
              ? 'RELIABLY_DETECTED'
              : 'NEEDS_REVIEW',
            source: 'OCR_LABELED',
            ocrConfidence: lineObj.confidence,
            matchedLabel: 'Mfg. By',
            reason: 'Extracted from manufacturer label.',
          };
          detectedLabels.push('MFR_LABEL');
        }
      } else {
        const mk = line.match(MARKETER_LABEL_REGEX);
        if (mk && mk[1]) {
          marketerFallback = stripAddressTail(mk[1]);
        } else if (
          COMPANY_SUFFIX_REGEX.test(line) &&
          !NOISE_EXACT_OR_PREFIX.test(line) &&
          !ADDRESS_INDICATORS.test(line) &&
          !PHARMA_DOSAGE_REGEX.test(line)
        ) {
          const cleanedCompany = stripAddressTail(line);
          if (cleanedCompany) {
            manufacturerLineIdx = i;
            mfrEv = {
              value: cleanedCompany,
              reliability: 'NEEDS_REVIEW',
              source: 'OCR_CONTEXTUAL',
              ocrConfidence: lineObj.confidence,
              reason: 'Identified via company suffix without explicit "Mfg. By" label.',
            };
            detectedLabels.push('MFR_ENTITY');
          }
        }
      }
    }
  }

  // Note: Never silently promote Marketed-by to Manufacturer; only record note if manufacturer missing
  if (!mfrEv.value && marketerFallback) {
    mfrEv.reason = `Marketer detected ("${marketerFallback}"), but actual manufacturer was not printed.`;
  }

  // 5. Context-aware Medicine Name ranking (never blindly picks line 0 or fragments)
  let bestMed: { candidateText: string; score: number; reasons: string[]; conf: number | null } | null =
    null;
  for (let i = 0; i < lines.length; i++) {
    const scored = scoreMedicineCandidate(
      lines[i].text,
      lines[i + 1]?.text,
      i,
      manufacturerLineIdx
    );
    if (scored && (!bestMed || scored.score > bestMed.score)) {
      bestMed = { ...scored, conf: lines[i].confidence };
    }
  }

  if (bestMed) {
    medEv = {
      value: bestMed.candidateText,
      reliability: bestMed.score >= 3.3 ? 'RELIABLY_DETECTED' : 'NEEDS_REVIEW',
      source: 'OCR_CONTEXTUAL',
      ocrConfidence: bestMed.conf,
      reason: `Ranked candidate (${bestMed.reasons.join(', ')})`,
    };
  }

  const strengthMatch = rawText.match(STRENGTH_REGEX);
  const strength = strengthMatch ? strengthMatch[1].trim() : null;
  const dosageForm = inferDosageForm(rawText);

  let completenessScore = 0;
  if (batchEv.value) completenessScore += batchEv.reliability === 'RELIABLY_DETECTED' ? 4 : 2.5;
  if (medEv.value) completenessScore += medEv.reliability === 'RELIABLY_DETECTED' ? 2.5 : 1.5;
  if (mfrEv.value) completenessScore += mfrEv.reliability === 'RELIABLY_DETECTED' ? 1.5 : 1.0;
  if (expEv.value) completenessScore += 1;
  if (mfgEv.value) completenessScore += 0.5;
  completenessScore += Math.min(2, detectedLabels.length * 0.4);

  const fieldEvidence: FieldEvidenceMap = {
    batchNumber: batchEv,
    medicineName: medEv,
    manufacturerName: mfrEv,
    expiryDate: expEv,
    manufacturingDate: mfgEv,
  };

  return {
    fields: {
      medicineName: medEv.value,
      batchNumber: batchEv.value,
      manufacturerName: mfrEv.value,
      expiryDate: expEv.value,
      manufacturingDate: mfgEv.value,
      strength,
      dosageForm,
      rawOcrText: rawText,
      imageQualityStatus,
      imageQualityWarnings,
      fieldEvidence,
    },
    fieldEvidence,
    completenessScore,
    detectedLabels,
  };
}

/**
 * Selects consensus extraction across original and OpenCV-preprocessed variants
 * strictly by structural completeness and inter-variant agreement (never by alert match).
 */
export function selectConsensusExtraction(evidences: ParsedFieldEvidence[]): ParsedFieldEvidence {
  if (evidences.length === 0) {
    const emptyEv = (reason: string): FieldEvidence => ({
      value: null,
      reliability: 'NOT_DETECTED',
      source: 'OCR_CONTEXTUAL',
      ocrConfidence: null,
      reason,
    });
    const fieldEvidence: FieldEvidenceMap = {
      batchNumber: emptyEv('No OCR output'),
      medicineName: emptyEv('No OCR output'),
      manufacturerName: emptyEv('No OCR output'),
      expiryDate: emptyEv('No OCR output'),
      manufacturingDate: emptyEv('No OCR output'),
    };
    return {
      fields: {
        medicineName: null,
        batchNumber: null,
        manufacturerName: null,
        expiryDate: null,
        manufacturingDate: null,
        strength: null,
        dosageForm: null,
        rawOcrText: '',
        fieldEvidence,
      },
      fieldEvidence,
      completenessScore: 0,
      detectedLabels: [],
    };
  }

  const batchCounts = new Map<string, number>();
  for (const ev of evidences) {
    if (ev.fields.batchNumber) {
      batchCounts.set(ev.fields.batchNumber, (batchCounts.get(ev.fields.batchNumber) || 0) + 1);
    }
  }

  let best = evidences[0];
  let bestScore = -1;
  for (const ev of evidences) {
    const agreementBonus = ev.fields.batchNumber
      ? ((batchCounts.get(ev.fields.batchNumber) || 1) - 1) * 1.8
      : 0;
    const total = ev.completenessScore + agreementBonus;
    if (total > bestScore) {
      bestScore = total;
      best = ev;
    }
  }

  // Merge secondary reliable fields from other variants only if primary lacked them
  const mergedFields = { ...best.fields };
  const mergedEvidence: FieldEvidenceMap = { ...best.fieldEvidence };

  for (const ev of evidences) {
    if (!mergedFields.medicineName && ev.fields.medicineName) {
      mergedFields.medicineName = ev.fields.medicineName;
      mergedEvidence.medicineName = ev.fieldEvidence.medicineName;
    }
    if (!mergedFields.manufacturerName && ev.fields.manufacturerName) {
      mergedFields.manufacturerName = ev.fields.manufacturerName;
      mergedEvidence.manufacturerName = ev.fieldEvidence.manufacturerName;
    }
    if (!mergedFields.expiryDate && ev.fields.expiryDate) {
      mergedFields.expiryDate = ev.fields.expiryDate;
      mergedEvidence.expiryDate = ev.fieldEvidence.expiryDate;
    }
    if (!mergedFields.manufacturingDate && ev.fields.manufacturingDate) {
      mergedFields.manufacturingDate = ev.fields.manufacturingDate;
      mergedEvidence.manufacturingDate = ev.fieldEvidence.manufacturingDate;
    }
    if (!mergedFields.strength && ev.fields.strength) mergedFields.strength = ev.fields.strength;
    if (!mergedFields.dosageForm && ev.fields.dosageForm) mergedFields.dosageForm = ev.fields.dosageForm;
  }

  // Downgrade batch reliability to NEEDS_REVIEW if different variants disagreed on batch reading
  if (batchCounts.size > 1 && mergedEvidence.batchNumber.value) {
    mergedEvidence.batchNumber = {
      ...mergedEvidence.batchNumber,
      reliability: 'NEEDS_REVIEW',
      reason: 'OCR variants produced differing batch readings; please verify carefully.',
    };
  }

  mergedFields.fieldEvidence = mergedEvidence;

  return {
    fields: mergedFields,
    fieldEvidence: mergedEvidence,
    completenessScore: bestScore,
    detectedLabels: Array.from(new Set(evidences.flatMap((e) => e.detectedLabels))),
  };
}
