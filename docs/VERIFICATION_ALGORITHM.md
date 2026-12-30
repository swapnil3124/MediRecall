# Multi-Level Verification Engine Specification

Implemented in `mobile-app/verification/engine.ts` and `mobile-app/verification/similarity.ts`.

## Design Principles

1. Batch numbers are **not** globally unique across manufacturers or products. A batch-only match must never confirm `MATCH` when product identity is uncertain or conflicting.
2. Fuzzy similarity and OCR confusion substitutions (`O<->0`, `I<->1`, `L<->1`, `S<->5`, `B<->8`, `Z<->2`, `G<->6`) never auto-confirm `MATCH`; they produce `NEAR_MATCH` and require human review.
3. Unreadable scans or missing batch numbers never produce `NOT_LISTED`; they remain in `INCOMPLETE` (`LEVEL_3_MANUAL_CONFIRMATION`).

## Verification Levels

- **Level 1 (`LEVEL_1_EXACT`)**: Normalizes batch preserving leading zeros and meaningful punctuation, queries indexed SQLite `normalized_batch_number` and `alnum_batch_number`, cross-checks medicine name, manufacturer, and expiry date. Confirms `MATCH` only when exactly one valid candidate exists with supporting product/manufacturer evidence and zero material conflicts.
- **Level 2 (`LEVEL_2_FUZZY_CROSS_FIELD`)**: Generates bounded single-char OCR confusion variants, queries candidate pools, computes weighted edit distance (cost `0.25` for known OCR confusion pairs vs `1.0` otherwise), token entity similarity for medicine/manufacturer, and expiry consistency (±1 month tolerance). Surfaces ranked `NEAR_MATCH` candidates with field comparisons.
- **Level 3 (`LEVEL_3_MANUAL_CONFIRMATION`)**: Triggered on missing batch, `POOR` image quality, multiple indistinguishable candidates, or material field conflicts. Allows editing extracted fields and re-running verification.

## Calibrated Thresholds (`DEFAULT_VERIFICATION_THRESHOLDS`)

- `exactNameConfirm`: `0.55`
- `exactMfrConfirm`: `0.55`
- `nameConflictThreshold`: `0.32`
- `mfrConflictThreshold`: `0.32`
- `fuzzyBatchMin`: `0.68`
- `nearMatchComposite`: `0.56`
