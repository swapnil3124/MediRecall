# MediRecall Privacy Policy & Data Practices (Draft)

Effective Date: 2026-12-29 • Maintainer: Team Helios (INCURSION 2027)

1. **On-Device Processing:** Camera frames, gallery images, OpenCV preprocessing, Google ML Kit OCR, and SQLite batch verification run 100% locally on the user's device. Medicine packaging images are never uploaded to MediRecall servers.
2. **Temporary Image Cleanup:** Preprocessed working files stored in app cache are deleted automatically after verification completes.
3. **No Patient Data:** MediRecall does not collect patient names, prescriptions, diagnoses, or medical histories, and does not require a user account for medicine verification.
4. **Optional Local History & Quarantine Logs:** Scan history and pharmacist quarantine logs are stored solely in the device's private SQLite database (`medirecall.db`), can be disabled in Settings, and can be deleted at any time.
5. **Network Requests:** The mobile app only makes optional HTTPS GET requests to check/download signed alert dataset updates (`/api/v1/datasets/latest` and `/download`) or open official CDSCO PDF links when explicitly tapped by the user.
