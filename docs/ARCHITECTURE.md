# MediRecall System Architecture

**Team:** Team Helios • **Event:** INCURSION 2027 (FH-2) • **Tagline:** Scan. Verify. Act.

## 1. End-to-End Architecture

```mermaid
flowchart LR
    A[Official CDSCO Alert PDFs<br/>cdsco.gov.in] --> B[Python Extraction & Cleaning<br/>pdfplumber + Pydantic]
    B --> C[Human Review Queue<br/>PENDING_REVIEW -> APPROVED]
    C --> D[MongoDB Atlas Master Ledger]
    C --> E[Bundled Seed SQLite DB<br/>medirecall_seed.db]
    D --> F[Node.js + Express REST API<br/>Ed25519 Signed Manifest]
    F -->|Optional Online Sync| G[Mobile SQLite Database<br/>Atomic Update]
    E -->|Bundled in APK| G
    H[Medicine Packaging<br/>Strip / Bottle / Carton] --> I[Expo Camera / Gallery]
    I --> J[OpenCV Android Preprocessing<br/>CLAHE, Dot-Matrix, Glare/Blur]
    J --> K[Bundled ML Kit OCR v2<br/>Latin + Devanagari]
    K --> L[Structured Field Parser]
    L --> M[Multi-Level Verification Engine]
    G --> M
    M --> N{Verification Outcome}
    N -->|Exact + Supporting| O[MATCH - Red]
    N -->|Fuzzy / Conflict| P[NEAR MATCH - Amber]
    N -->|Batch Missing / Poor Quality| Q[INCOMPLETE - Level 3 Review]
    N -->|Clear & Unmatched| R[NOT LISTED - Slate]
```

## 2. Multi-Level Verification Flow

```mermaid
flowchart TD
    S[Extracted Fields + Image Quality] --> G1{Batch Present<br/>& Len >= 2?}
    G1 -- No --> L3[LEVEL 3: Manual Confirmation<br/>Outcome: INCOMPLETE]
    G1 -- Yes --> L1[LEVEL 1: Indexed Exact Batch Query]
    L1 --> C1{Single Candidate &<br/>Supporting Name/Mfr &<br/>No Conflicts?}
    C1 -- Yes --> M[Outcome: MATCH]
    C1 -- No, exact candidate exists --> L3N[Outcome: NEAR_MATCH<br/>Conflict / Ambiguity Review]
    C1 -- No exact batch --> L2[LEVEL 2: Confusion Variants &<br/>Weighted Edit + Cross-Field Score]
    L2 --> C2{Weighted Batch &<br/>Composite >= Threshold?}
    C2 -- Yes --> NM[Outcome: NEAR_MATCH<br/>Never Auto-Confirmed]
    C2 -- No --> Q{Image Quality POOR<br/>& Not Corrected?}
    Q -- Yes --> L3
    Q -- No --> NL[Outcome: NOT_LISTED]
```

## 3. Offline-First Design Invariants

- **Zero Runtime Cloud Dependencies:** Medicine verification never calls MongoDB Atlas, Express, or cloud OCR APIs.
- **Bundled Native Assets:** Both `medirecall_seed.db` and Google ML Kit's Latin/Devanagari models are bundled inside the installable Android APK/AAB.
- **User Data Isolation:** `scan_history`, `quarantine_logs`, and `user_preferences` are stored in separate SQLite tables preserved across atomic dataset updates.
