# ScholarDesk — College Demonstration Guide

**Institution:** K. K. Wagh Polytechnic, Nashik  
**Scope:** Civil Engineering CAP Round I (A.Y. `2026–27`), Android student app + Web Admin dashboard + Cloudflare Worker API + Neon PostgreSQL + Backblaze B2.  
**Note:** Live college ERP integration is excluded from this demo by owner decision; student onboarding uses the supplied CAP Round I Excel workbook (`KK_Wagh_Civil_Engineering_CAP_Round_1.xlsx`), manual entry, or CSV import.

## Live URLs & Clients

- **Web Admin & API:** `https://scholardesk-api.scholardesk.workers.dev`
- **Health Check:** `https://scholardesk-api.scholardesk.workers.dev/api/health`
- **Android App:** `com.scholardesk.mobile` (installed debug APK on Motorola Edge 70 Fusion; verified HTTPS App Link `/oauthredirect`)

## Role Summary

| Role | Access |
| --- | --- |
| **Administrator** | User approvals & roles, Academic years, CAP Excel roster & linking, Manual/CSV onboarding, Scheme rules, Permanent document unlock exceptions, All reports & unified audit |
| **Verifier (Scholarship Staff)** | Student profiles, Eligibility checks, Document verification/return, Application review/verify/return/reject, Operational reports |
| **HOD (Approving Authority)** | Same review access plus **final Approval** of verified applications and unified audit report |
| **Student** | Android app (`Home`, `Schemes`, `Status`, `Docs`, `Profile`), own profile completion, PDF uploads, drafts/submissions, status tracking, year-wise history |

## Step-by-Step Demo Walkthrough

### 1. Admin: Approve a Student Account (`ACCESS-03`)
1. Open the Web Admin dashboard and sign in as **Administrator**.
2. Go to **Users & access**. Newly registered Neon Auth users appear automatically as **Pending approval**.
3. Select **Student** and click **Approve**. Audit history logs the role grant.

### 2. Admin: CAP Round I Excel Roster & Linking (`CAP-01`, `CAP-02`)
1. Open **Students → Excel roster** (all **33** candidates from the CAP Round I workbook are imported; the **1** vacant seat is excluded).
2. Click **Link account** on a candidate row.
3. Enter the student's **verified** sign-in email and confirm the **scholarship category** (for example, `NT-B`/`NT-C`/`NT-D` → `VJNT`, `SBC/OBC` → `SBC` or `OBC`).
4. Each account and Application ID can only be linked once.

### 3. Student (Android): Complete Profile & Check Eligibility (`ERP-02`, `RULE-02`, `SCH-01`–`SCH-14`)
1. Sign in on Android with the linked Student account.
2. On **Home**, verify the displayed name and Application ID, enter **Annual family income** in whole rupees, and tap **Save profile**.
3. Open **Schemes** to see live eligibility across all **14** configured schemes (`Eligible`, `Action needed`, `Not eligible`), search/filter, and tap any scheme to view the compact benefit summary, requirements checklist, and pinned action bar.

### 4. Student (Android): Upload Documents & Preview PDFs (`DOC-01`–`DOC-08`)
1. Open **Docs** (`All`, `To do`, `Uploads`).
2. Tap a required document → **Upload PDF**:
   - **PDF only**, max **256 KB**, separate scan of the **original document** (no photocopies).
   - Optional certificate number and validity date (`YYYY-MM-DD`).
   - Tap the eye icon to preview locally before submitting (multi-page `PdfRenderer` viewer).
3. Uploaded files are stored privately in Backblaze B2 and viewable anytime via **View PDF** (`Uploads` tab).
4. **Permanent document lock:** Once staff marks a permanent document **Verified**, it shows **Locked** and cannot be overwritten during annual renewal. Annual documents (e.g., **Income Certificate**) remain renewable per academic year with version history (`v1`, `v2`).

### 5. Student (Android): Pre-Submission Guard & Application (`APP-01`, `APP-08`)
1. Try tapping a scheme with missing documents: **Submit** is blocked with an inline warning (and the API returns HTTP `409`), while **Save draft** and **Upload docs** stay available.
2. Once all required scheme documents are uploaded, tap **Submit**. The application moves to **Pending**.
3. Track progress, remarks, rejection reasons, and previous academic years under **Status** (`Current` / `History`).

### 6. Staff / HOD (Web Admin): Review, Return, Verify, Approve, Reject (`APP-02`–`APP-09`)
1. Open **Applications** and click **Review** on a submitted application.
2. Preview attached PDFs directly in the embedded **Document checklist & verification** panel (`Verify`, `Return`, or `Invalid` with mandatory remark for Return/Invalid).
3. Perform workflow actions:
   - **Start review** (`pending` → `under_verification`)
   - **Return for correction** (requires remark; student updates and resubmits)
   - **Mark verified** (blocked with `409` if any mandatory doc is missing/expired/invalid)
   - **Approve application** (restricted to **HOD** / **Administrator**; Verifiers receive `403`)
   - **Reject application** (requires recorded reason)
4. Admins can unlock a verified permanent document only via **Unlock exception** with a written reason (`DOC-02`), fully logged in the audit trail.

### 7. Reports & Audit Trail (`REP-01`–`REP-14`, `AUD-01`–`AUD-02`)
1. Open **Reports & audit** to view all **14** SRS reports (`REP-01` through `REP-14`), filter/search/paginate, and export formula-safe CSV files.
2. HOD and Administrators can inspect the **Unified audit trail** across applications, documents, accounts, and roster imports.

## Demo Limitations to Disclose
- Live college ERP API integration is excluded for the demo (`CONF-01`–`CONF-03`).
- All 14 scheme amounts/mappings and category checklist nuances (`OPEN`, `MNT`/`VJNT`, `SBC/OBC`, `MINORITY`, marksheet applicability) remain marked **provisional** pending official college confirmation (`CONF-05`–`CONF-07`).
- Final staff/HOD approval hierarchy (`CONF-04`), locked-document exception policy (`CONF-08`), and exact 256 KB byte limit (`CONF-09`) await written sign-off.
- Android uses a debug-signed APK with its debug SHA-256 in `assetlinks.json` (release keystore signing is outside demo scope).
