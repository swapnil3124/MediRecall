# MediRecall Public Release & Play Store Readiness Checklist

## Google Play Data Safety Preparation
- [x] Zero patient PII, account credentials, or medicine images transmitted by mobile app
- [x] Optional local-only scan history with user toggle and clear-history button
- [x] Declare Camera permission strictly for on-device OCR scanning (no audio recording permission)
- [ ] Complete Google Play Console Data Safety form reflecting optional dataset sync telemetry (IP/HTTP request logs only)

## Google Play Health Apps Declaration
- [ ] Declare app category accurately (medical reference / supply-chain alert lookup, non-diagnostic)
- [ ] Include prominent in-app safety disclaimer & CDSCO source attribution (present in Onboarding, Home, Result, Settings, About)
- [ ] Attach legal & regulatory review sign-off before public store distribution

## Technical & Security Pre-Flight
- [x] Replace placeholder `EXPO_PUBLIC_SIGNING_PUBLIC_KEY_HEX` with production public key corresponding to secret Render `DATASET_SIGNING_PRIVATE_KEY_HEX`
- [x] Verify `com.teamhelios.medirecall` package availability on Google Play Console
- [ ] Run physical Android device Airplane Mode 5-pack test on `preview` APK and `production` AAB
- [ ] Configure MongoDB Atlas production cluster, Render service, and Vercel admin dashboard with production TLS origins
