# ScholarDesk requirements checklist

**College demonstration scope: the supplied Civil Engineering CAP workbook replaces live college ERP connectivity.** Sources refer to sections of the [project SRS](../project-document.pdf). IDs in this checklist connect implementation work to acceptance checks. See [Phase 0 and foundation decisions](foundation.md) for provider and college dependencies.

## College demo scope (2026-12-21)

- [x] **CAP-01** Import the Civil Engineering CAP Round I Excel roster using Application ID. Neon read-back matched 33 candidates. One vacant seat was excluded.
  - Re-verified (2026-12-21). Direct comparison of `C:\Users\heman\Downloads\KK_Wagh_Civil_Engineering_CAP_Round_1.xlsx` (`33` candidates, `1` vacant excluded) against live Neon `br-empty-king-bnqb230c` `scholardesk.cap_roster` (`33` rows) returned `0` field differences (`OBC: 15`, `SC: 5`, `SEBC: 3`, `OPEN: 2`, `ST: 2`, `NT-C: 2`, `NT-D: 2`, `NT-B: 1`, `SBC/OBC: 1`).
- [ ] **CAP-02** Verify an administrator linking a verified Student account and confirming the category, followed by Android income entry and document upload.
  - Automated + live Neon/B2 E2E evidence (2026-12-21).
    - Isolated PGlite E2E ([cap.test.mjs](../apps/api/test/cap.test.mjs)) + all **12/12** API tests passed, covering `ACCESS-03` approval, CAP import, verified-email linking + category confirmation (`NT-C` → `VJNT`), income entry, `SCH-10` eligibility, malformed `validUntil` `400`, pre-submission document completeness check (`409` on early submit/resubmit; drafts allowed), PDF upload & cross-student `403` preview RBAC, draft → submit → return → resubmit → verify → `verifier approve 403` → `hod approve`, second-student reject with reason, status history (`8` entries), `REP-06`/`REP-07`, and unified audit.
    - Live Neon (`scholardesk_worker` role) + real Backblaze B2 E2E passed with synthetic `SYNTH_CAP_E2E_01`: verified `33` CAP rows, `3` accounts, `14` schemes, existing B2 upload `id=4` (`62,937` bytes, `%PDF-`), **5** real 2-page PDF uploads/downloads, full 8-step application workflow (`APP-2026-0003`), and all **14** SRS reports, then cleaned up all **5** B2 object versions and all synthetic DB rows (`SYNTH_LEFTOVER: 0`).
    - Pre-existing live record `APP-2026-0002` (`KKWP26-CO-0001`, submitted before the new pre-submission document guard was deployed) was left untouched. Interactive linking of one of the `33` real `cap_roster` candidates still awaits owner confirmation of email ↔ Application ID and category mapping.
- Use the client's Civil Engineering CAP Round I Excel workbook as the student register. Manual and CSV utilities remain separate from the roster. The owner excluded live ERP connectivity and production release from the demo. Keep the original ERP requirements below for SRS traceability.
- CAP-01, CAP-02 and UI-01 web evidence (2026-12-21). The dashboard separates roster entries, linked accounts and completed profiles. [Browser checks](foundation.md#web-dashboard-2026-12-21) covered roster status filters, account-link dialog, workbook preview and application queue filters. Live account assignment remains open.

## Decisions to confirm before development (SRS §18)

- [ ] **CONF-01** Confirm ERP API availability and the authorised integration method.
- [ ] **CONF-02** Confirm the exact fields provided by the ERP. Identify the authoritative sources for family income, category and scheme-specific inputs, and permanent-document verification status.
- [ ] **CONF-03** Confirm document storage and retrieval mechanisms for existing ERP documents and new uploads.
- [ ] **CONF-04** Confirm the staff approval hierarchy, who can perform final approval, whether the HOD approves applications, and the correction and resubmission steps.
- [ ] **CONF-05** Verify official 2026–27 scheme criteria, category mapping, income limits, benefits, and conditions. Resolve the SRS entries labelled Open for the EBC/EWS and SEBC schemes, the MNT checklist label alongside VJNT in the catalogue, and the minority scheme's applicable student criteria.
- [ ] **CONF-06** Confirm income certificate validity, renewal periods, and scheme or college exceptions.
- [ ] **CONF-07** Confirm when each additional academic marksheet is required, based on the college checklist and year of study.
- [ ] **CONF-08** Confirm the procedure and permissions for authorised correction of a locked permanent document.
- [ ] **CONF-09** Confirm any changes to the college upload instructions and the exact byte limit represented by 256 KB.

## Login, access, and administration (SRS §§4, 11.1–11.2)

- [ ] **ACCESS-01** Implement secure login and role-based access for students, scholarship staff/verifiers, HOD/approving authorities, and system administrators.
  - Foundation evidence. Synthetic access tokens verified each role and rejected invalid, expired, wrong-audience, and unapproved-client credentials. Live OIDC discovery (`200`, `S256` PKCE, `EdDSA`), JWKS (`200`, 1 `Ed25519` key), unauthenticated `401` guards (Worker and Vite proxy), and `/auth/login` framing/cache headers passed. The owner confirmed live web administrator sign-in and sign-out. Both clients received signed Neon login redirects. The updated Android debug build installed and launched on the Motorola with verified App Links. Two Flutter widget tests and four API tests passed, including denied academic-year access with a synthetic Android student token. Live account sign-in, role verification, non-admin denial and sign-out on the updated clients remain open.
- [ ] **ACCESS-02** Enforce authorisation on student profiles, category and income data, certificates, applications, history, reports, and audit records. Scope student access to their own records.
- [ ] **ACCESS-03** Let administrators manage user accounts and permissions.
  - Implementation & verification evidence (2026-12-20). Added migration [002_access_audit.sql](../packages/database/migrations/002_access_audit.sql) (applied to active Neon branch `br-empty-king-bnqb230c`: `accounts.updated_at` and `scholardesk.account_audit_log`), backend store/routes ([accounts.ts](../apps/api/src/accounts.ts), [handler.ts](../apps/api/src/handler.ts), [index.ts](../apps/api/src/index.ts)), Web Admin [accounts-view.tsx](../apps/admin/src/accounts-view.tsx) + pending/disabled gate in [academic-years.tsx](../apps/admin/src/academic-years.tsx), and Android pending/disabled screen with Retry + Sign out ([account_client.dart](../apps/mobile/lib/src/api/account_client.dart), [main.dart](../apps/mobile/lib/main.dart)). Local `accounts.test.mjs` passed (5/5 API tests), verifying automatic `pending` detection via `neon_auth."user"` FULL OUTER JOIN, search/status/role filters, role transitions (`student`/`verifier`/`hod`/`admin`), enable/disable, self-lockout & last-admin guards (`409`), admin-only enforcement (`403`), immediate access loss when disabled, and atomic audit logging. `npm run typecheck` and `flutter analyze` passed. Deployed API Worker version `b9c6e685-1159-40d9-b20e-7ee5cb950d67` verified live (`401` on `/api/admin/accounts`, `/api/admin/accounts/audit`, `PUT /api/admin/accounts/:subject`, `/api/me`; `405` on `PUT /api/admin/accounts/audit`; `200` on `/api/health` and `assetlinks.json`). Kept open pending live browser approval of the pending Neon Auth user, rebuilding `apps/admin/dist` for Cloudflare when approved, and reinstalling the updated Android APK to test pending/disabled + retry live.
- [ ] **ACCESS-04** Let administrators configure academic years.
  - Foundation evidence. The local PostgreSQL-compatible test verified administrator-only access, duplicate protection, and invalid date rejection. The owner saved 2026–27 through the signed-in admin panel and a direct Neon read-back confirmed sample dates `2026-07-01` to `2027-06-30` (official college dates remain unconfirmed). The owner subsequently reported editing 2026–27 to `2027-06-29` and restoring `2027-06-30` via the admin UI; direct Neon read-back confirmed the restored row (`2026-07-01` to `2027-06-30`, `xmin 3155`), though the intermediate `2027-06-29` value was not observed directly before restore. Live student/non-admin denial checks remain open.
- [ ] **ACCESS-05** Let administrators configure ERP integration.
- [ ] **ACCESS-06** Let authorised administrators access system reports and audit records.

## Logical records and integrity (SRS §§11.3, 11.6, 14)

These are logical records. The implementation may organise them according to the approved data design.

- [ ] **DATA-01** Maintain student details with a unique ERP student ID and use that ID to prevent duplicate students.
  - Phase 2 synthetic-ERP evidence (2026-12-20). Migration [003_student_profiles.sql](../packages/database/migrations/003_student_profiles.sql) applied on Neon `br-empty-king-bnqb230c` enforces `erp_student_id` as `PRIMARY KEY`, unique `admission_number`, and unique `(issuer, account_subject)` account links. `erp_students.test.mjs` verified idempotent double sync without duplicates and `409` duplicate account-link rejection. Live college ERP verification remains pending (`CONF-01`/`CONF-02`).
- [ ] **DATA-02** Maintain admission details.
- [ ] **DATA-03** Maintain academic details.
- [ ] **DATA-04** Maintain student category details.
- [ ] **DATA-05** Maintain scholarship scheme details.
  - Phase 3 reference-data evidence (2026-12-20). Migration [005_schemes_eligibility.sql](../packages/database/migrations/005_schemes_eligibility.sql) applied on Neon `br-empty-king-bnqb230c` creates `scholardesk.scholarship_schemes` (`UNIQUE (scheme_code, academic_year)`) seeded with all 14 SRS §7.1–§7.4 schemes for `2026-27` (`reference_only = true`). Official figures await `CONF-05`.
- [ ] **DATA-06** Maintain eligibility criteria.
  - Phase 3 reference-data evidence (2026-12-20). Stored per scheme and academic year in `scholardesk.scholarship_schemes` (categories, income limit + `lte`/`gt`, admission year range, NCL requirement, required document codes, fee coverage, maintenance allowance) with evaluation snapshots persisted in `scholardesk.eligibility_evaluations`. Official criteria await `CONF-05`.
- [ ] **DATA-07** Maintain a document master.
- [ ] **DATA-08** Maintain student document records.
- [ ] **DATA-09** Maintain academic-year income certificate records.
- [ ] **DATA-10** Maintain scholarship application records.
  - Phase 4 evidence (2026-12-20). Migration [008_applications_workflow.sql](../packages/database/migrations/008_applications_workflow.sql) applied on Neon `br-empty-king-bnqb230c` creates `scholardesk.scholarship_applications` (`UNIQUE (erp_student_id, academic_year, scheme_code)` preventing duplicates, snapshots `scheme_name`/`category_snapshot`/`income_snapshot`/`missing_doc_codes`), with least-privilege `scholardesk_worker` grants (no `DELETE`).
- [ ] **DATA-11** Maintain document verification records.
- [ ] **DATA-12** Maintain staff and user details.
  - Foundation evidence. Migration 001 stores issuer, subject, role, and enabled status and is applied to the supplied Neon branch. A synthetic account was read back and rolled back. Staff profile details and account administration are outside this milestone.
- [ ] **DATA-13** Maintain application status history.
  - Phase 4 evidence (2026-12-20). Append-only `scholardesk.application_status_history` (`SELECT, INSERT` only for `scholardesk_worker`) records every status change with actor, role, remarks, and timestamp.
- [ ] **DATA-14** Maintain audit logs.
  - Phase 4 evidence (2026-12-20). Append-only `scholardesk.application_audit_log` (`SELECT, INSERT` only for `scholardesk_worker`), exposed via `GET /api/staff/applications/audit` (`hod`/`admin` only).
- [ ] **DATA-15** Associate applications and documents with the correct student and academic year. Preserve the links and prior versions needed to retrieve historical applications and certificates.

## Student profile and ERP integration (SRS §§1, 4–5, FR-01–FR-03, BR-01)

- [ ] **ERP-01** Fetch student ID, name, admission number, admission details and year, course, department, academic year, year of study, academic records, and category from the existing college ERP.
  - Phase 2 synthetic-ERP evidence (2026-12-20). Implemented configurable `ErpProvider` ([provider.ts](../apps/api/src/erp/provider.ts)), PostgreSQL store ([store.ts](../apps/api/src/erp/store.ts)), and `POST /api/admin/erp/sync` + `GET /api/admin/erp/sync-logs`. Production Worker switched to `ERP_MODE=college-erp` (`b7659ad0-f1a2-44ad-88f3-40921536666d`) and synthetic rows cleared from Neon per owner request. Live college ERP connection awaits `CONF-01`/`CONF-02`.
- [ ] **ERP-01A** *(Interim option A)* Admin CSV/Excel student import in Web Admin — upload an official college export sheet into `students`, `student_academic_records`, and `student_erp_documents` with row-level validation, duplicate protection (`erp_student_id`, `admission_number`), dry-run preview, and `erp_sync_log` audit entry (`mode: 'college-csv'`).
  - Implementation & verification evidence (2026-12-20). Added RFC-4180 CSV parser/validator ([import.ts](../apps/api/src/erp/import.ts)), `importStudents` in [store.ts](../apps/api/src/erp/store.ts), `POST /api/admin/students/import` (`admin` only, `dryRun` preview + optional `autoLinkByEmail` against `neon_auth."user"`) in [handler.ts](../apps/api/src/handler.ts), and [student-onboarding-panels.tsx](../apps/admin/src/student-onboarding-panels.tsx) (template download, `.csv` upload, dry-run preview table, Excel UTF-8 export note). Verified in [erp_import.test.mjs](../apps/api/test/erp_import.test.mjs) (9/9 API tests), `npm run typecheck`, deployed Worker `a8ce0dbe-09b0-468e-b132-7eedc417010e`, and 8/8 live route guard checks (`401`/`405`/`404`/`200`). Kept open pending `apps/admin/dist` rebuild/deploy and live import with a real college CSV.
- [ ] **ERP-01B** *(Interim option B)* Manual student entry and account linking in Web Admin — let administrators add/edit approved individual student profiles and academic records (same uniqueness and validation rules) and link them to signed-in Neon Auth accounts by email/subject, with full audit logging.
  - Implementation & verification evidence (2026-12-20). Added `upsertStudent` (`POST /api/admin/students`, `admin` only, duplicate `admission_number` `409` check, `erp_sync_log` audit entry `mode: 'manual-entry'`), upgraded `PUT /api/staff/students/:erpStudentId/link` to accept `accountEmail` or `accountSubject`, and wired `ManualStudentPanel` + email-linking UI in [students-view.tsx](../apps/admin/src/students-view.tsx). Verified in [erp_import.test.mjs](../apps/api/test/erp_import.test.mjs) and deployed Worker `a8ce0dbe-09b0-468e-b132-7eedc417010e`. Kept open pending `apps/admin/dist` rebuild/deploy and live admin entry test.
- [ ] **ERP-02** Display ERP personal, academic, admission, and category information in the student profile.
  - Phase 2 evidence (2026-12-20). Implemented read-only `GET /api/student/profile` (`student`/`admin`), Web Admin [students-view.tsx](../apps/admin/src/students-view.tsx), and Flutter [student_profile_screen.dart](../apps/mobile/lib/src/screens/student_profile_screen.dart) with loading, unlinked empty state, error/retry, and sign-out. `flutter analyze`, `npm run typecheck`, and `erp_students.test.mjs` passed.
- [ ] **ERP-03** Let authorised staff verify category, admission year, course, academic year, eligibility information, and other scheme-related student details.
  - Phase 2 evidence (2026-12-20). Implemented `GET /api/staff/students`, `GET /api/staff/students/:erpStudentId`, `POST /api/staff/students/:erpStudentId/verify` (remarks required when flagging), and admin-only `PUT /api/staff/students/:erpStudentId/link`. Tested RBAC (`403` for students on staff/sync/link), flag remark validation (`400`), and reviewer/timestamp persistence.
- [ ] **ERP-04** Retrieve existing documents and their verification information from ERP storage. Cover the admission confirmation letter, admission fee receipt, domicile certificate, SSC and HSC marksheets, HSC leaving certificate, caste certificate, caste validity certificate, and other applicable certificates.
  - Phase 2 synthetic-ERP evidence (2026-12-20). Migration 003 created `scholardesk.student_erp_documents` with read-only `permanent`/`locked` metadata, certificate number, validity, and verification status, populated by synthetic ERP sync and displayed read-only on Web Admin and Android. Live ERP document storage awaits `CONF-03`.

## Document reuse, renewal, and validation (SRS §§4–5, 9, 11.8, 16, FR-04–FR-05, FR-08, BR-02–BR-05, BR-08, BR-10, BR-13)

- [ ] **DOC-01** Display previously verified permanent documents in read-only mode. Enforce the lock during annual renewal and block duplicate upload, re-upload, or replacement through the normal flow.
  - Phase 2 evidence (2026-12-20). Enforced in [store.ts](../apps/api/src/documents/store.ts) (`409` on locked permanent docs), tested in [documents.test.mjs](../apps/api/test/documents.test.mjs), and shown read-only on Web Admin [documents-panel.tsx](../apps/admin/src/documents-panel.tsx) and Flutter [live_documents_screen.dart](../apps/mobile/lib/src/screens/live_documents_screen.dart). Live ERP document verification awaits `CONF-03`.
- [ ] **DOC-02** Apply the confirmed authorised correction procedure for locked documents if the college permits exceptions.
  - Phase 2 evidence (2026-12-20). Admin-only `POST /api/admin/students/:erpStudentId/documents/:docCode/unlock` requires a written reason, audits `document.unlocked_exception`, and unlocks the doc; non-admins receive `403`. Policy confirmation awaits `CONF-08`.
- [ ] **DOC-03** Accept the current valid income certificate when the scheme and academic-year rules require one. Restrict routine renewal uploads to the income certificate and other specifically required renewal documents.
- [ ] **DOC-04** Create a separate income certificate record for each applicable student and academic year. Store the certificate number, upload date, validity, verification status, and associated file.
  - Phase 2 evidence (2026-12-20). Migration [004_documents.sql](../packages/database/migrations/004_documents.sql) applied on Neon `br-empty-king-bnqb230c` creates `document_master` (18 SRS rows), `document_uploads`, `income_certificate_records` (`UNIQUE (erp_student_id, academic_year)`), and `document_audit_log`.
- [ ] **DOC-05** Preserve access to previous income certificates and other historical documents for authorised reference and audit.
  - Phase 2 evidence (2026-12-20). Upload versioning retains `v1`/`v2` rows (`is_current = false` on prior versions) with preview URLs and audit trail; verified in `documents.test.mjs`.
- [ ] **DOC-06** In upload guidance, require one separately scanned original per PDF and give the college instruction against uploading photocopies. Let staff review the uploaded scans as part of verification.
- [ ] **DOC-07** Validate PDF format and the 256 KB maximum per document before accepting an upload, subject to CONF-09.
  - Phase 2 evidence (2026-12-20). Backend enforces `.pdf` extension, `application/pdf` MIME, `%PDF-` magic bytes, `<= 262144` bytes, `originalScanConfirmed === true`, and SHA-256 duplicate rejection (`409`); tested in `documents.test.mjs`. Backblaze B2 SigV4 client ([b2.ts](../apps/api/src/documents/b2.ts)) streams private PDFs through `GET /api/documents/:source/:id/preview` with `nosniff`/`no-store` and strict ownership RBAC.
- [ ] **DOC-08** Check document availability, format, size, validity, and verification status. Identify missing mandatory documents and flag expired or invalid certificates for verification or renewal. Check caste validity and Non-Creamy Layer certificates wherever applicable.
  - Phase 2 evidence (2026-12-20). Past `valid_until` dates are flagged dynamically as `expired` (tested with expired `NCL_CERT` in `documents.test.mjs`).

## Scheme management and eligibility (SRS §7, FR-06, BR-06, BR-14)

- [ ] **RULE-01** Let administrators manage schemes, eligibility conditions, and category-wise document rules by academic year. Preserve applicable rules for historical records.
  - Phase 3 evidence (2026-12-20). Implemented `GET /api/admin/schemes`, admin-only `PUT /api/admin/schemes/:academicYear/:schemeCode`, and admin-only `POST /api/admin/schemes/:academicYear/:schemeCode/status` ([store.ts](../apps/api/src/schemes/store.ts), [handler.ts](../apps/api/src/handler.ts)) plus Web Admin [schemes-view.tsx](../apps/admin/src/schemes-view.tsx) (`Schemes & rules` tab in [main.tsx](../apps/admin/src/main.tsx)). `schemes.test.mjs` verified deactivating `2026-27` `SCH-09` preserves `2025-26` `SCH-09` as active. Kept open pending `CONF-05` official rule confirmation and `apps/admin/dist` rebuild.
- [ ] **RULE-02** Automatically evaluate eligibility using the student's category, family income, applicable income limits, scheme, admission year, academic year, scheme conditions, and required certificates and their validity.
  - Phase 3 evidence (2026-12-20). `evaluateForStudent` checks category, income (`lte`/`gt`), admission year bounds, NCL flag, and required/expired document statuses from Neon (`students`, `student_erp_documents`, `document_uploads`, `document_master`), returning `eligible`, `conditional`, or `not_eligible` with `checks[]`, `missingDocuments[]`, and `reasons[]`. Verified in [schemes.test.mjs](../apps/api/test/schemes.test.mjs) (8/8 API tests pass). Live ERP verification awaits `CONF-01`/`CONF-02`/`CONF-05`.
- [ ] **RULE-03** Use the proper threshold comparison for each confirmed rule. Verify income below, at, and above a threshold, along with applicable and missing certificate cases.
  - Phase 3 evidence (2026-12-20). `schemes.test.mjs` verified OBC `SCH-09` (`lte 250000`) and `SCH-12` (`gt 250000`) at `185000` (missing docs → `conditional`), `250000` (verified docs → `SCH-09` `eligible`, `SCH-12` `not_eligible`), and `250001` (`SCH-09` `not_eligible`, `SCH-12` `eligible`, girl tuition coverage `100%`). Official rules await `CONF-05`.
- [ ] **RULE-04** Display eligible schemes and the eligibility result to students. Supply the recorded results for staff review and scheme-wise reporting.
  - Phase 3 evidence (2026-12-20). Wired `GET /api/student/eligibility` (`student`/`admin`) and `GET /api/staff/students/:erpStudentId/eligibility` (`verifier`/`hod`/`admin`), persisted latest outcomes to `scholardesk.eligibility_evaluations`, and added Android [live_schemes_screen.dart](../apps/mobile/lib/src/screens/live_schemes_screen.dart) (`Schemes` tab in [main.dart](../apps/mobile/lib/main.dart)) with filters, benefit summaries, scheme details sheet, and personalized document checklist. Deployed Worker version `477a564c-2662-4b76-8a35-f231436daad6` passed 11/11 live route guard checks (`401`/`405`/`404`/`200`).

### 2026–27 scheme catalogue (SRS §7.1–7.4)

Each item tracks one configurable scheme. The figures and labels are from the SRS reference sheets. Confirm them under CONF-05 before using them for live eligibility. Amounts below are in INR. Fee benefits refer to tuition, development, and examination fees as specified.

**Directorate of Technical Education (§7.1)**

- [ ] **SCH-01** Dr. Panjabrao Deshmukh Vastigruh Nirvah Bhatta Yojna. EBC/EWS/SEBC, income up to 8,00,000, maintenance up to 51,000, and no tuition, development, or examination fee benefit.
- [ ] **SCH-02** Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti Yojna for EBC/EWS. The SRS lists category Open and income up to 8,00,000. Tuition and examination fees are 100% for girls and 50% for boys. No development fee or maintenance benefit.
- [ ] **SCH-03** Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti Yojna for SEBC. The SRS lists category Open, income up to 8,00,000, and a required Non-Creamy Layer Certificate. Tuition and examination fees are 100% for girls and 50% for boys. No development fee or maintenance benefit.
- [ ] **SCH-04** Scholarship for Students of Minority Communities Pursuing Higher and Professional Courses. Income up to 8,00,000 and maintenance of 25,000. No tuition, development, or examination fee benefit.

**Social Justice and Special Assistance Department (§7.2)**

- [ ] **SCH-05** Government of India Post-Matric Scholarship. SC, income up to 2,50,000, tuition/development/examination fees at 100%, and maintenance of 5,500.
- [ ] **SCH-06** Post-Matric Tuition Fee and Examination Fee (Freeship). SC, income above 2,50,000, tuition/development/examination fees at 100%, and no maintenance benefit.

**Tribal Development Department (§7.3)**

- [ ] **SCH-07** Post-Matric Scholarship Scheme (Government of India). ST, income up to 2,50,000, tuition/development/examination fees at 100%, and maintenance of 5,500.
- [ ] **SCH-08** Tuition Fee and Examination Fee for Tribal Students (Freeship). ST, income above 2,50,000, tuition/development/examination fees at 100%, and no maintenance benefit.

**VJNT, OBC and SBC Welfare Department (§7.4)**

- [ ] **SCH-09** Post-Matric Scholarship to OBC Students. OBC, income up to 2,50,000, Non-Creamy Layer Certificate required, tuition and examination fees at 100% for girls and 50% for boys, maintenance of 1,700, and no development fee benefit.
- [ ] **SCH-10** Post-Matric Scholarship to VJNT Students. VJNT, income up to 2,50,000, Non-Creamy Layer Certificate required, tuition and examination fees at 100%, maintenance of 1,700, and no development fee benefit.
- [ ] **SCH-11** Post-Matric Scholarship to SBC Students. SBC, income up to 2,50,000, Non-Creamy Layer Certificate required, tuition and examination fees at 100%, maintenance of 1,700, and no development fee benefit.
- [ ] **SCH-12** Tuition Fees and Examination Fees to OBC Students (Freeship). OBC, income above 2,50,000, Non-Creamy Layer Certificate required, tuition and examination fees at 100% for girls and 50% for boys, and no development fee or maintenance benefit.
- [ ] **SCH-13** Tuition Fees and Examination Fees to SBC Students (Freeship). SBC, income above 2,50,000, Non-Creamy Layer Certificate required, tuition and examination fees at 100%, and no development fee or maintenance benefit.
- [ ] **SCH-14** Tuition Fees and Examination Fees to VJNT Students (Freeship). VJNT, income above 2,50,000, Non-Creamy Layer Certificate required, tuition and examination fees at 100%, and no development fee or maintenance benefit.

## Document checklist rules (SRS §8, FR-07–FR-08, BR-07–BR-09)

- [ ] **CHK-01** Generate the checklist for the student's category, scheme, and academic year by combining common, category-specific, applicable academic, and circumstance-specific rules.
- [ ] **CHK-02** Configure the common documents for all categories. Include the Admission Confirmation Letter, Admission Fee Receipt (2026–27 in the reference), Domicile Certificate, SSC Marksheet, HSC Marksheet, HSC Leaving Certificate, Declaration Certificate of Parents/Guardians about Number of Children Beneficiaries, and Ration Card.
- [ ] **CHK-03** Configure EBC requirements, including the Income Certificate, required academic documents, and common admission documents.
- [ ] **CHK-04** Configure EWS requirements, including the Income Certificate, EWS Certificate, required academic documents, and common admission documents.
- [ ] **CHK-05** Configure SEBC requirements, including the Income Certificate, Caste Certificate, Non-Creamy Layer Certificate, required academic documents, and common admission documents.
- [ ] **CHK-06** Configure ST requirements, including the Income Certificate, Caste Certificate, Caste Validity Certificate, required academic documents, and common admission documents.
- [ ] **CHK-07** Configure OBC / MNT / SBC requirements as labelled in §8.2, with the mapping confirmed under CONF-05. Include the Income Certificate, Caste Certificate, Non-Creamy Layer Certificate, required academic documents, and common admission documents.
- [ ] **CHK-08** Configure SC requirements, including the Income Certificate, Caste Certificate, required academic documents, and common admission documents.
- [ ] **CHK-09** Request the Gap Certificate, Father/Guardian Death Certificate, and Hosteller Certificate only when each applies to the student's circumstances.
- [ ] **CHK-10** Configure the SY-FY Summer Examination Marksheet and TY-FY and SY Summer Examination Marksheet requirements according to the confirmed college checklist and year of study.
- [ ] **CHK-11** Mark which checklist requirements are met by existing records. Show the checklist and identify missing, expired, invalid, or pending verification documents.

## Applications, verification, and status (SRS §§4–5, 12, FR-09–FR-10, BR-11–BR-12)

- [ ] **APP-01** Let students submit a scholarship application for the relevant scheme and academic year. Set its initial state to Pending.
  - Phase 4 evidence (2026-12-20). Implemented `POST /api/student/applications` (`draft` or `pending` on submit), `POST /api/student/applications/:code/submit`, and Android [live_schemes_screen.dart](../apps/mobile/lib/src/screens/live_schemes_screen.dart) (`Save as draft` / `Submit application`). Rejects `not_eligible` (`400`) and duplicates (`409`). Verified in [applications.test.mjs](../apps/api/test/applications.test.mjs).
  - Owner decision (2026-12-21): enforce all required scheme documents uploaded (`verified` or `pending_review`) before submitting or resubmitting (`409` from API; submit/resubmit disabled with inline warning on Android `Schemes` and `Status` screens; saving a draft stays allowed). Deployed on Worker `d1fa22b6-1281-473f-bcd3-ddf8f6a54d18`. Verified in `applications.test.mjs`, `cap.test.mjs`, and `reports.test.mjs` (**12/12** API tests pass) and `flutter analyze` + `flutter test` (**3/3** pass).
- [ ] **APP-02** Let authorised staff list and open applications, verify student and category details and family income, review documents, check validity, identify missing items, and record document verification and remarks.
  - Phase 4 evidence (2026-12-20). Implemented `GET /api/staff/applications` (search/status/year/scheme filters + 6-status summary), `GET /api/staff/applications/:code`, and Web Admin [live-applications-view.tsx](../apps/admin/src/live-applications-view.tsx) embedding `DocumentsPanel`.
- [ ] **APP-03** Let authorised staff mark applications Verified after reviewing details and documents. Block final verification while mandatory documents are missing.
  - Phase 4 evidence (2026-12-20). `transitionByStaff` re-evaluates live Neon document readiness and blocks `verify` with `409` whenever any mandatory document is missing/expired/invalid; tested in `applications.test.mjs`.
- [ ] **APP-04** Enable approval by the authorised staff or approving authority under the confirmed hierarchy.
  - Phase 4 evidence (2026-12-20). `approve` transition on `verified` applications restricted to `hod` and `admin` (`verifier` receives `403`); final hierarchy confirmation remains open under `CONF-04`.
- [ ] **APP-05** Let authorised staff return applications with correction remarks or requests for additional documents. Show the request to the student and support the confirmed correction and resubmission flow.
  - Phase 4 evidence (2026-12-20). `return` requires non-empty remarks (`400` otherwise), shows remarks on Android [live_applications_screen.dart](../apps/mobile/lib/src/screens/live_applications_screen.dart), and allows resubmission (`returned_for_correction` → `pending`).
- [ ] **APP-06** Let authorised staff reject an application with a recorded reason.
  - Phase 4 evidence (2026-12-20). `reject` requires non-empty reason (`400` otherwise), stores `rejection_reason`, and marks the application terminal (`409` on further transitions).
- [ ] **APP-07** Let the HOD or approving authority view summaries, review verification reports, and monitor application progress. Enable approval actions when included in the confirmed college process.
  - Phase 4 evidence (2026-12-20). Web Admin shows 6-status summary cards, full queue, approval action buttons (for `hod`/`admin`), and `application_audit_log` table. Final workflow awaits `CONF-04`.
- [ ] **APP-08** Let students track current application status and show staff remarks and correction requests.
  - Phase 4 evidence (2026-12-20). Added Android `Apps` tab ([live_applications_screen.dart](../apps/mobile/lib/src/screens/live_applications_screen.dart)) displaying all statuses, remarks, rejection reasons, missing docs, status history, and resubmit flow.
- [ ] **APP-09** Maintain permitted status transitions, the role allowed to perform each transition, and the resulting status history. Support all six SRS statuses below.
  - Phase 4 evidence (2026-12-20). Strict transition matrix in [store.ts](../apps/api/src/applications/store.ts) enforces all 6 SRS statuses (`pending`, `under_verification`, `verified`, `approved`, `returned_for_correction`, `rejected`) plus pre-submission `draft`; 10/10 API tests pass and Worker `f7de1342-a4c0-418a-b646-c5bee844cbd3` passed 13/13 live route guard checks. Kept open pending `CONF-04`, `apps/admin/dist` rebuild, and Android APK reinstall.

| Status | Meaning |
| --- | --- |
| Pending | Submitted and awaiting verification. |
| Under Verification | Staff is actively reviewing the application. |
| Verified | Application details and documents have been verified. |
| Approved | An authorised authority has approved the application. |
| Returned for Correction | The student needs to correct details or supply additional documents. |
| Rejected | The application was rejected with a recorded reason. |

## User-facing outputs (SRS §§4, 15)

- [ ] **UI-01** Display student profile, category, admission and academic information, family income, eligible schemes, and the eligibility result to the permitted users.
- [ ] **UI-02** Display the required checklist, missing documents, expired certificates, document verification status, and read-only permanent documents.
  - Android evidence (2026-12-21) for UI-01, UI-02, UI-03 and DOC-05. [Student screen test](../apps/mobile/test/student_screens_test.dart) covers the linked dashboard, CAP profile, scheme search, locked checklist item and two-page history preview using fixtures. [Device and API checks](foundation.md#android-student-screens-2026-12-21) cover launch, checklist controls and access rules. Full CAP-02 and real PDF rendering remain open.
- [ ] **UI-03** Display application status, staff remarks, and previous scholarship history to authorised users.

## Audit and retention (SRS §11.7, FR-12, BR-13, BR-15)

- [ ] **AUD-01** Log document uploads, document and application verification, approval, rejection, and status changes, including returns for correction. Record the actor, action, time, affected record, and relevant status changes or remarks.
- [ ] **AUD-02** Make audit history and prior-year applications and certificates retrievable for authorised reference and audits.

## Reports and history (SRS §§5, 13, FR-11, BR-13)

Enable scholarship staff to generate reports within their permissions, the HOD to review verification reports and summaries, and administrators to access system reports and audits.

- [ ] **REP-01** Generate the Student-wise Scholarship Report.
  - Phase 5 evidence (2026-12-20). Implemented via `GET /api/staff/reports?type=student_wise` & CSV export ([store.ts](../apps/api/src/reports/store.ts)), Web Admin [live-reports-view.tsx](../apps/admin/src/live-reports-view.tsx); verified in [reports.test.mjs](../apps/api/test/reports.test.mjs). Kept open pending live college data (`ERP-01`/`ERP-01A`/`ERP-01B`).
- [ ] **REP-02** Generate the Category-wise Scholarship Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=category_wise` + dashboard distribution bars; verified in `reports.test.mjs`.
- [ ] **REP-03** Generate the Scheme-wise Eligibility Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=scheme_eligibility` from `scholardesk.eligibility_evaluations`; verified in `reports.test.mjs`.
- [ ] **REP-04** Generate the Pending Document Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=pending_documents`; verified in `reports.test.mjs`.
- [ ] **REP-05** Generate the Verified Application Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=verified_applications`; verified in `reports.test.mjs`.
- [ ] **REP-06** Generate the Approved Application Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=approved_applications`; verified in `reports.test.mjs`.
- [ ] **REP-07** Generate the Rejected Application Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=rejected_applications` + CSV export verified in `reports.test.mjs`.
- [ ] **REP-08** Generate the Missing Document Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=missing_documents` (includes dynamic expired-date check); verified in `reports.test.mjs`.
- [ ] **REP-09** Generate the Income Certificate Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=income_certificates` from `scholardesk.income_certificate_records`; verified in `reports.test.mjs`.
- [ ] **REP-10** Generate Academic Year-wise Scholarship History.
  - Phase 5 evidence (2026-12-20). Implemented via `type=academic_year_history`, Web Admin comparison table, and Android `Year history` toggle (`GET /api/student/history`); exact `2025-26` vs `2026-27` counts verified in `reports.test.mjs`.
- [ ] **REP-11** Generate the Staff Verification Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=staff_verification`; verified in `reports.test.mjs`.
- [ ] **REP-12** Generate the Audit Report.
  - Phase 5 evidence (2026-12-20). Implemented via `type=audit` & `GET /api/admin/audit/unified` (`hod`/`admin` only; `verifier` denied `403`), combining `application_audit_log`, `document_audit_log`, `account_audit_log`, and `erp_sync_log`.
- [ ] **REP-13** Generate the Application Status Report, including Pending and the other §12 statuses.
  - Phase 5 evidence (2026-12-20). Implemented via `type=application_status` with status filter; verified in `reports.test.mjs`.
- [ ] **REP-14** Generate the Scholarship Document Checklist as an output of the application workflow.
  - Phase 5 evidence (2026-12-20). Implemented via `type=document_checklist`; verified in `reports.test.mjs`.

## Non-functional requirements (SRS §11)

- [ ] **NFR-01** Verify secure login and role-based access for protected screens, records, and actions (§11.1).
- [ ] **NFR-02** Verify that only authorised users can access personal, category, and financial information, including via documents and reports (§11.2).
- [ ] **NFR-03** Verify reliable retrieval and accurate student and scholarship records across retrieval, uploads, and review (§11.3).
- [ ] **NFR-04** Verify efficient retrieval of student profiles and documents in a representative ERP environment (§11.4).
- [ ] **NFR-05** Review the student and staff interfaces for clear instructions, status, actions, and feedback (§11.5).
- [ ] **NFR-06** Verify consistent student, academic-year, application, and document history links across renewals and status changes (§11.6).
- [ ] **NFR-07** Verify the audit history for uploads, verification, approval, rejection, and status changes (§11.7).
- [ ] **NFR-08** Verify that file handling enforces the college's PDF-only format and per-document size limit (§11.8).

## Project acceptance (SRS §17)

Final Excel-demo acceptance evidence (2026-12-21): [srs_acceptance.test.mjs](../apps/api/test/srs_acceptance.test.mjs) passed (part of **13/13** API suites), live Neon (`scholardesk_worker`) + Backblaze B2 E2E passed with cleanup, Worker **`b92b3785-49c6-43d0-98b8-8cf9dde62567`** (`index-C6TKJnyH.js` / `index-gaCEDX46.css`) is live, and the redesigned Android APK (`flutter analyze` clean, **3/3** widget tests) is installed on Motorola Edge 70 Fusion. See [DEMO_GUIDE.md](../docs/DEMO_GUIDE.md). Items requiring live college ERP or `CONF-*` college sign-off remain unchecked per `AGENTS.md`.

- [ ] **AC-01** Successfully fetch student information from the approved ERP environment (ERP-01).
  - Demo-scope pass (2026-12-21): **33/33** CAP Round I Excel candidates matched live Neon `cap_roster` (`0` diffs); live ERP excluded from demo (`CONF-01`/`CONF-02`).
- [ ] **AC-02** Confirm the displayed category and admission details match the ERP record (ERP-02–ERP-03, UI-01).
  - Demo-scope pass (2026-12-21): verified in `srs_acceptance.test.mjs` and `cap.test.mjs` (profile displays confirmed category, admission year/type, income). Live real-candidate linking pending owner confirmation (`CAP-02`).
- [ ] **AC-03** Retrieve previously verified permanent documents (ERP-04).
  - Demo-scope pass (2026-12-21): verified in `erp_students.test.mjs` (synthetic ERP metadata) and `srs_acceptance.test.mjs` (uploaded permanent docs). Live ERP document storage pending `CONF-03`.
- [x] **AC-04** Confirm permanent documents remain locked during routine renewal (DOC-01).
  - Verified (2026-12-21): enforced for **both** ERP permanent docs and verified permanent uploads in [documents/store.ts](../apps/api/src/documents/store.ts) (`409` on overwrite; admin-only `DOC-02` unlock with written reason). Tested in `documents.test.mjs` and `srs_acceptance.test.mjs`.
- [x] **AC-05** Create and manage academic-year income certificate records (DOC-03–DOC-05).
  - Verified (2026-12-21): separate `income_certificate_records` per `(erp_student_id, academic_year)`, version history (`v1`/`v2`), expiry flagging, and real Backblaze B2 upload/download verified in `documents.test.mjs`, `srs_acceptance.test.mjs`, and live Neon/B2 E2E.
- [ ] **AC-06** Check scholarship eligibility using the configured scheme rules (RULE-01–RULE-04 and SCH-01–SCH-14).
  - Reference-rule pass (2026-12-21): all **14** SRS §7.1–§7.4 schemes verified in `srs_acceptance.test.mjs`, `schemes.test.mjs`, and `scholarship.test.mjs` (`250000`/`250001` & `800000`/`800001` boundaries, NCL, gender fee %, year preservation). Kept open pending official `CONF-05` confirmation.
- [ ] **AC-07** Generate the correct category-wise document checklists (CHK-01–CHK-11).
  - Demo-scope pass (2026-12-21): `EBC`, `EWS`, `SEBC`, `ST`, `OBC`, `SC`, `VJNT`, `SBC` checklists and conditional exclusion (`CHK-09`) verified in `srs_acceptance.test.mjs`. `CHK-10` marksheets await `CONF-07`.
- [x] **AC-08** Identify missing and invalid documents (DOC-07–DOC-08, CHK-11).
  - Verified (2026-12-21): PDF extension/MIME/`%PDF-`/256 KB/original-scan/SHA-256 duplicate/date format (`YYYY-MM-DD`) and expired-certificate flagging verified in `documents.test.mjs`, `cap.test.mjs`, `srs_acceptance.test.mjs`, and live Android `Docs` screen.
- [ ] **AC-09** Verify and approve an application using the authorised roles (APP-02–APP-04, APP-07).
  - Automated + live Neon/B2 E2E pass (2026-12-21): `verify` blocked while mandatory docs missing (`409`); `verifier` denied `approve` (`403`); `hod` approves (`200`). Kept open pending `CONF-04` hierarchy confirmation.
- [x] **AC-10** Return an application for correction and reject an application with recorded remarks (APP-05–APP-06).
  - Verified (2026-12-21): empty return/reject remarks rejected (`400`); remarks & rejection reasons stored, shown on Android & Web Admin, and resubmission enforced with pre-submission document completeness check (`409` if missing).
- [x] **AC-11** Confirm students can track their own application status (APP-08–APP-09, UI-03).
  - Verified (2026-12-21): all 6 SRS statuses + `draft`, `allowedActions`, timeline history, cross-student `403`, and redesigned Android `Status` screen + drawer verified in `applications.test.mjs`, `cap.test.mjs`, `srs_acceptance.test.mjs`, and device build.
- [x] **AC-12** Retrieve previous applications and certificates for authorised reference (DOC-05, UI-03, AUD-02, REP-10).
  - Verified (2026-12-21): prior-year applications, income certificates, upload versions, and unified audit retrieval verified in `reports.test.mjs`, `srs_acceptance.test.mjs`, `documents.test.mjs`, and live Neon/B2 E2E.
- [x] **AC-13** Generate all required reports and confirm their results against recorded data (REP-01–REP-14).
  - Verified (2026-12-21): all **14** reports (`REP-01`–`REP-14`), formula-safe CSV export, pagination, and RBAC (`student` `403`; `verifier` `403` on `audit`) verified in `reports.test.mjs`, `srs_acceptance.test.mjs`, and live Neon `scholardesk_worker` run.

## SRS traceability

| Functional requirement | Checklist coverage | Business rules |
| --- | --- | --- |
| FR-01 ERP registration | ERP-01, ACCESS-05, DATA-01 | BR-01 |
| FR-02 Profile and category verification | ERP-02, ERP-03, UI-01 | BR-01 |
| FR-03 Existing document retrieval | ERP-04 | BR-01, BR-13 |
| FR-04 Permanent document locking | DOC-01, DOC-02 | BR-02, BR-03 |
| FR-05 Annual income certificate | DOC-03–DOC-05, DATA-09 | BR-04, BR-05, BR-13 |
| FR-06 Eligibility | RULE-01–RULE-04, SCH-01–SCH-14 | BR-06, BR-14 |
| FR-07 Category-wise checklist | CHK-01–CHK-11 | BR-07, BR-08, BR-09, BR-14 |
| FR-08 Document validation | DOC-06–DOC-08, CHK-11 | BR-08, BR-10, BR-11 |
| FR-09 Scholarship staff verification | APP-02–APP-07 | BR-11, BR-12, BR-15 |
| FR-10 Application status tracking | APP-01, APP-08, APP-09, DATA-13 | BR-12, BR-15 |
| FR-11 Reports and history | REP-01–REP-14, UI-03 | BR-13 |
| FR-12 Audit trail | AUD-01, AUD-02, DATA-14 | BR-13, BR-15 |
