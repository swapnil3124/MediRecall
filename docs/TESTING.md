# MediRecall Testing & Quality Assurance

## Automated Test Suites

| Component | Framework | Command | Observed Result |
|---|---|---|---|
| Python Data Pipeline | `pytest` | `cd data-pipeline && .\.venv\Scripts\python.exe -m pytest -v` | 6 passed (0.68s) |
| Backend REST API | `jest` + `supertest` + `mongodb-memory-server` | `cd backend && npm run typecheck && npm test` | TypeScript clean; 7 passed (9.09s) |
| Mobile Verification, OCR Parser & Sync | `jest` + `ts-jest` | `cd mobile-app && npm run typecheck && npm test` | TypeScript clean; 3 suites, 20 passed (11.01s) |
| Admin Web Dashboard | `tsc` + `vite build` | `cd admin-dashboard && npm run typecheck && npm run build` | TypeScript clean; Vite production bundle built |

## Physical Device Tests Pending Hardware

Because no physical Android device or running emulator was attached over `adb` during automated generation, the following on-device checks remain pending physical Android hardware:
- Live camera capture & tap-to-focus on medicine strips/bottles/cartons
- On-device Google ML Kit v2 OCR accuracy across physical lighting & curved blister foil
- Live Airplane-Mode 5-pack APK demonstration timing & TTS voice playback check
- End-to-end gallery permission denied / camera permission denied UI flows on Android OS
