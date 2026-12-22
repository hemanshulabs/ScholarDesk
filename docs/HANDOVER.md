# ScholarDesk — Final Project Handover

**Institution:** K. K. Wagh Polytechnic, Nashik  
**Academic Year Scope:** `2026–27` (Civil Engineering CAP Round I college demo)  
**Handover Date:** `2026-12-21`

## Deployed Environment

| Component | Value |
| --- | --- |
| Live Web Admin & API | `https://scholardesk-api.scholardesk.workers.dev` |
| Health Endpoint | `https://scholardesk-api.scholardesk.workers.dev/api/health` (`HTTP 200`) |
| Cloudflare Account | `freetrialaiagent@gmail.com` (`e2a673426526c35957c203167077c103`) |
| Worker Name / Version | `scholardesk-api` / `2fe9dbe7-088f-4931-9dea-ddb8fb00aa88` |
| Web Admin Bundle | `index-DbySfN8P.js` / `index--GuzOYO0.css` (emerald-green UI) |
| Neon Database & Auth | Branch `br-empty-king-bnqb230c` (least-privilege `scholardesk_worker` role) |
| Document Storage | Backblaze B2 private bucket `scholardesk` (`us-east-005`) |
| Android APK | `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` (`48.8 MB`, universal release, debug-signed for demo App Links) |
| Bundled Server & OAuth | Default values built into `apps/mobile/lib/main.dart` & `apps/mobile/lib/src/api/account_client.dart` (no `--dart-define` required) |
| App Link Verification | `https://scholardesk-api.scholardesk.workers.dev/.well-known/assetlinks.json` (debug SHA-256 verified on Motorola Edge 70 Fusion) |

## Verified Live Data Snapshot (2026-12-21)

- **CAP Round I Excel Roster (`cap_roster`):** `33` candidates (`0` field diffs vs `KK_Wagh_Civil_Engineering_CAP_Round_1.xlsx`, `1` vacant seat excluded). `0` linked without owner confirmation.
- **Active Accounts (`scholardesk.accounts`):** `1` admin, `1` hod, `2` student (`0` pending Neon Auth users).
- **Uploaded Documents (`document_uploads`):** `11` total, `11` verified (stored privately in Backblaze B2).
- **Applications (`scholarship_applications`):** `1` approved.
- **Catalogues:** `1` academic year (`2026-27`), `14` reference schemes (`SCH-01`–`SCH-14`), `18` document master rows.

## Final Verification Summary

| Suite / Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| API test suites (`npm run test:foundation`) | **13 / 13** passed (including `srs_acceptance.test.mjs`, `cap.test.mjs`, `applications.test.mjs`, `documents.test.mjs`, `schemes.test.mjs`, `reports.test.mjs`) |
| 4-Role RBAC matrix (`unauth`, `pending`, `disabled`, `student`, `cross-student`, `verifier`, `hod`, `admin`) | **44 / 44** passed |
| Live Neon (`scholardesk_worker`) + Backblaze B2 E2E | Passed (5 real 2-page PDFs round-tripped, all 14 reports verified, synthetic records cleaned) |
| `flutter analyze` | No issues |
| `flutter test` | **3 / 3** passed (including 320 px narrow-width layout) |
| Self-contained Android APK (no `--dart-define`) | Built, installed, App Links verified, and launched on Motorola Edge 70 Fusion |

## Key Operational Notes & Demo Scope

- **Secrets & credentials:** Stored only in ignored local files (`.env.deploy.local`, `apps/api/.env.deploy.secrets`, `packages/database/.env`) and Cloudflare Worker secrets (`DATABASE_URL`, `B2_KEY_ID`, `B2_APPLICATION_KEY`). Never commit credentials.
- **Live ERP excluded:** Per owner decision, live college ERP integration (`CONF-01`–`CONF-03`) is excluded. Use **Students → Excel roster**, **Manual entry**, or **CSV import**.
- **Pre-submission document guard:** API (`409`) and Android disable submission/resubmission until all required scheme documents are uploaded; drafts remain allowed.
- **Permanent document lock:** Verified permanent documents (both ERP metadata and uploaded PDFs) are locked read-only (`409`); admin-only unlock (`DOC-02`) requires a written reason and is audited.
- **Pending college confirmations (`CONF-04`–`CONF-09`):** Approval hierarchy, official 2026–27 scheme amounts/mappings (`OPEN`, `MNT`/`VJNT`, `SBC/OBC`, `MINORITY`), income validity, SY/TY marksheet applicability, locked-doc exception policy, and exact 256 KB byte limit.
- **Before any production/Play Store release:** Sign with a release keystore and add its SHA-256 fingerprint to `apps/admin/public/.well-known/assetlinks.json`.

See [DEMO_GUIDE.md](DEMO_GUIDE.md) for the step-by-step presentation script, [todo.md](../.agent/todo.md) for SRS traceability, and [README.md](../README.md) for local commands.
