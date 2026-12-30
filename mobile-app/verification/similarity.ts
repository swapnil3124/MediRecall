/**
 * String, OCR-confusion, batch, name, manufacturer, and date similarity utilities.
 * Never fabricates probabilities; all metrics are deterministic string/field comparisons.
 */

const OCR_CONFUSION_PAIRS: Array<[string, string]> = [
  ['O', '0'],
  ['I', '1'],
  ['L', '1'],
  ['S', '5'],
  ['B', '8'],
  ['Z', '2'],
  ['G', '6'],
  ['Q', '0'],
  ['D', '0'],
];

const CONFUSION_MAP: Record<string, string[]> = {};
for (const [a, b] of OCR_CONFUSION_PAIRS) {
  CONFUSION_MAP[a] = Array.from(new Set([...(CONFUSION_MAP[a] || []), b]));
  CONFUSION_MAP[b] = Array.from(new Set([...(CONFUSION_MAP[b] || []), a]));
}

export function isOcrConfusionPair(a: string, b: string): boolean {
  const ua = a.toUpperCase();
  const ub = b.toUpperCase();
  if (ua === ub) return false;
  return Boolean(CONFUSION_MAP[ua]?.includes(ub));
}

export function normalizeBatch(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function stripBatchPunctuation(raw: string | null | undefined): string {
  return normalizeBatch(raw).replace(/[^A-Z0-9]/g, '');
}

export function normalizeEntityName(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MED_STOPWORDS = new Set([
  'IP',
  'BP',
  'USP',
  'TAB',
  'TABS',
  'TABLET',
  'TABLETS',
  'CAP',
  'CAPS',
  'CAPSULE',
  'CAPSULES',
  'INJ',
  'INJECTION',
  'SYP',
  'SYRUP',
  'SUSP',
  'SUSPENSION',
  'ORAL',
  'SOLUTION',
  'MG',
  'MCG',
  'ML',
  'GM',
  'G',
  'PVT',
  'LTD',
  'LIMITED',
  'PRIVATE',
  'M/S',
  'MS',
  'PHARMA',
  'PHARMACEUTICALS',
  'LABORATORIES',
  'LABS',
  'INDIA',
  'UNIT',
  'PLOT',
]);

export function tokenizeSignificant(raw: string | null | undefined): string[] {
  const norm = normalizeEntityName(raw);
  if (!norm) return [];
  const all = norm.split(' ').filter(Boolean);
  const filtered = all.filter((t) => !MED_STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : all;
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function weightedBatchEditDistance(
  a: string,
  b: string
): { distance: number; confusionPairs: string[] } {
  const ua = a.toUpperCase();
  const ub = b.toUpperCase();
  const m = ua.length;
  const n = ub.length;
  if (m === 0) return { distance: n, confusionPairs: [] };
  if (n === 0) return { distance: m, confusionPairs: [] };

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const ca = ua[i - 1];
      const cb = ub[j - 1];
      const subCost = ca === cb ? 0 : isOcrConfusionPair(ca, cb) ? 0.25 : 1.0;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + subCost);
    }
  }

  // Backtrack confusion pairs
  const pairs: string[] = [];
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    const ca = ua[i - 1];
    const cb = ub[j - 1];
    const subCost = ca === cb ? 0 : isOcrConfusionPair(ca, cb) ? 0.25 : 1.0;
    if (Math.abs(dp[i][j] - (dp[i - 1][j - 1] + subCost)) < 1e-6) {
      if (subCost === 0.25) {
        pairs.push(`${ca}<->${cb}`);
      }
      i--;
      j--;
    } else if (Math.abs(dp[i][j] - (dp[i - 1][j] + 1)) < 1e-6) {
      i--;
    } else {
      j--;
    }
  }

  return { distance: dp[m][n], confusionPairs: Array.from(new Set(pairs)) };
}

export function normalizedBatchSimilarity(a: string, b: string): number {
  const na = normalizeBatch(a);
  const nb = normalizeBatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  return Math.max(0, 1 - levenshteinDistance(na, nb) / maxLen);
}

export function weightedBatchSimilarity(
  a: string,
  b: string
): { similarity: number; confusionPairs: string[] } {
  const na = stripBatchPunctuation(a);
  const nb = stripBatchPunctuation(b);
  if (!na || !nb) return { similarity: 0, confusionPairs: [] };
  if (na === nb) return { similarity: 1, confusionPairs: [] };
  const { distance, confusionPairs } = weightedBatchEditDistance(na, nb);
  const maxLen = Math.max(na.length, nb.length);
  return {
    similarity: Math.max(0, 1 - distance / maxLen),
    confusionPairs,
  };
}

export function generateBatchConfusionVariants(batch: string, maxVariants = 24): string[] {
  const alnum = stripBatchPunctuation(batch);
  if (!alnum) return [];
  const results = new Set<string>([alnum]);

  // Single-character OCR confusion substitutions
  for (let i = 0; i < alnum.length && results.size < maxVariants; i++) {
    const ch = alnum[i];
    const alts = CONFUSION_MAP[ch];
    if (!alts) continue;
    for (const alt of alts) {
      results.add(alnum.slice(0, i) + alt + alnum.slice(i + 1));
      if (results.size >= maxVariants) break;
    }
  }

  return Array.from(results);
}

export function tokenEntitySimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const ta = tokenizeSignificant(a);
  const tb = tokenizeSignificant(b);
  if (ta.length === 0 || tb.length === 0) return 0;

  // Compute soft token overlap using normalized Levenshtein between tokens
  let matchedWeight = 0;
  for (const tokA of ta) {
    let best = 0;
    for (const tokB of tb) {
      if (tokA === tokB) {
        best = 1;
        break;
      }
      const maxLen = Math.max(tokA.length, tokB.length);
      const sim = maxLen >= 4 ? Math.max(0, 1 - levenshteinDistance(tokA, tokB) / maxLen) : 0;
      if (sim >= 0.78 && sim > best) {
        best = sim;
      }
    }
    matchedWeight += best;
  }

  const containmentA = matchedWeight / ta.length;
  const containmentB = matchedWeight / tb.length;
  // Blend containment (helps when scanned label has brand+generic or abbreviated mfr) with F1-like harmonic mean
  const denom = containmentA + containmentB;
  const f1 = denom > 0 ? (2 * containmentA * containmentB) / denom : 0;
  return Math.max(f1, 0.65 * Math.max(containmentA, containmentB));
}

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

export function parseYearMonth(raw: string | null | undefined): { year: number; month: number } | null {
  if (!raw) return null;
  const s = raw.trim();

  let m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m) return { year: Number(m[1]), month: Number(m[2]) };

  m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m) return { year: Number(m[2]), month: Number(m[1]) };

  m = s.match(/^(\d{1,2})[-/.](\d{2})$/);
  if (m) return { year: 2000 + Number(m[2]), month: Number(m[1]) };

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const yr = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    return { year: yr, month: Number(m[2]) };
  }

  m = s.match(/([A-Za-z]+)[-/\s.,]+(\d{2,4})/);
  if (m) {
    const mo = MONTH_MAP[m[1].toLowerCase()];
    if (mo) {
      const yr = Number(m[2]) < 100 ? 2000 + Number(m[2]) : Number(m[2]);
      return { year: yr, month: mo };
    }
  }

  return null;
}

export function compareExpiryDates(
  scanned: string | null | undefined,
  official: string | null | undefined
): boolean | null {
  const a = parseYearMonth(scanned);
  const b = parseYearMonth(official);
  if (!a || !b) return null;
  const monthsDiff = Math.abs((a.year - b.year) * 12 + (a.month - b.month));
  return monthsDiff <= 1;
}
