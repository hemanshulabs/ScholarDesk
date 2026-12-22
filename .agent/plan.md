# ScholarDesk implementation plan

**Current owner decision (2026-12-21):** Use the client-supplied Civil Engineering CAP Round I Excel roster as the student register for the college demonstration. Keep manual and CSV utilities separate from the roster. Exclude live ERP connections and production release work. Original ERP milestones below document the SRS.

**The scaffold and first foundation milestone are approved.**

Requirements come from the [project SRS](../project-document.pdf). The [checklist](todo.md) contains individual requirements, open decisions, and acceptance criteria.

Use Flutter for Android, TypeScript on Cloudflare Workers for the API, Neon PostgreSQL for application data, Neon Auth for sign-in, and Backblaze B2 through its S3-compatible API for new documents. The web admin scaffold uses React and Vite. See the [setup guide](../README.md). Deployment and the ERP integration contract remain open.

The [foundation milestone](foundation.md) records the Phase 0 decisions requiring confirmation and the first Phase 1 scope.

## UI design direction

- Design the Android screens in the **ScholarDesk Android** project using the Paper MCP server. Use the approved Android designs as the style reference for the web admin UI.
- Share colour, typography, spacing, component styles, and interaction states across Android and web. Adapt the admin layouts to desktop and smaller browsers, particularly for navigation, tables, and forms.
- Use the existing Android palette as the visual reference. The current boards use cobalt actions (`#1D4ED8`), cool-gray backgrounds (`#F4F6FA`), white surfaces, Plus Jakarta Sans headings, and Inter body text. Keep warning and success states recognisable with a text label.

### Paper design pass

The [Android page](https://app.paper.design/file/01MA7JK9F6WYSG5FMY6GS6124E/Pa1) already contained sign-in, home, eligible schemes, and document checklist screens. The application-status artboard was added there. The [Web Admin page](https://app.paper.design/file/01MA7JK9F6WYSG5FMY6GS6124E/Pa2) contains four new draft artboards. Paper's weekly MCP limit halted editing and readback screenshots during this pass. The board inventory confirmed that the draft frames exist.

| Draft artboard | Content to finish |
| --- | --- |
| Android application status | Show the current status and staff correction remarks first, then the next action and application history. Use the same sample application already shown on Student Home. Link the correction action to the checklist and reflect the locked ERP and annual-renewal distinction. |
| Desktop applications | Add a queue with year, status, and scheme filters, search by student or application ID, document readiness, and a link to each application. Use visible status labels and consistent column alignment. |
| Desktop application review | Put the applicant and scheme context next to document verification. Show ERP document source and read-only state, flag missing or expired uploads, and capture remarks for returns or rejections. Show only actions available for the reviewer role and application state. |
| Desktop academic years | Design the years list and the add/edit form. Include start year, first day, last day, save confirmation, and validation feedback for duplicate years or invalid dates. |
| Compact web applications | Reflow the desktop queue into stacked application summaries with search and status controls above the results. Keep status, document readiness, and the review action visible at 390 px. |

This pass covers design only. Keep implementation and Neon Auth integration separate.

## Target workflow

1. Retrieve the student's profile, admission, category, academic information, and existing documents from the college ERP.
2. Show the profile to the student and let authorised staff verify the relevant details. Reuse verified permanent documents in read-only mode.
3. Generate the scheme and category checklist for the academic year. Accept a valid income certificate and other specifically required renewals when the rules call for them.
4. Evaluate eligibility and document completeness. Show the result, missing documents, expired certificates, and document verification status.
5. Let the student submit the application. Let scholarship staff verify it, return it for correction, reject it with a reason, or approve it according to the college hierarchy. Show progress and remarks to the student.
6. Generate checklists and reports from saved records. Make earlier applications and certificates available to authorised users.

## Proposed phases

| Phase | Scope | Completion evidence |
| --- | --- | --- |
| 0. Confirm requirements | Resolve CONF items with the owner or college. Record official rules, ERP access and fields, document storage, staff hierarchy, and environment decisions. | Decisions include their source and the checklist items they affect. |
| 1. Build the foundation | Implement secure sign-in, role and record access, academic-year setup, and logical records under ACCESS and DATA. | Permissions work for protected actions and records. Student and academic-year links preserve record integrity. |
| 2. Integrate ERP and documents | Implement student and document retrieval, profile verification, permanent document locking, and year-specific uploads under ERP and DOC. Support approved interim onboarding until live ERP API access is granted: **Option A (Admin CSV/Excel student import)** and **Option B (Manual student entry + email/account linking)** in Web Admin. | An approved ERP environment (or owner-approved real college export/pilot record via Option A/B) supplies a profile and documents. A verified permanent file remains locked. A current certificate can be uploaded and retrieved for its year. |
| 3. Configure and validate rules | Implement scheme administration and the confirmed catalogue, eligibility, category and conditional checklists, and certificate validation under RULE, SCH, and CHK. | Exercises cover income boundaries, category and certificate conditions, academic-year changes, applicable documents, and missing or invalid records. |
| 4. Deliver application review | Implement submission, staff review and actions, correction, status tracking, HOD functions, and user-facing outputs under APP and UI. Capture AUD events as the actions are implemented. | Role-based checks cover the six statuses, remarks, rejection reasons, mandatory documents, and event history. |
| 5. Deliver reports and verify end to end | Generate REP reports, verify NFR items and historical access, and execute the AC checks. | Reports agree with saved records, prior years remain accessible, and each SRS acceptance criterion has recorded evidence. |

## Dependencies and review

- ERP field mappings and document storage determine the live integration. **Interim real-data options (no dummy data):** until K. K. Wagh Polytechnic provides live ERP API access (`CONF-01`/`CONF-02`), administrators may onboard approved real student records via **Option A — Admin CSV/Excel student import** (validated against unique `erp_student_id`, `admission_number`, category, income, and academic records, logged in `erp_sync_log` with source `college-csv`) or **Option B — Manual student entry + email/account linking** in the Web Admin (create/edit individual student profiles, academic records, and link to a signed-in Neon Auth account by email/subject, audited in PostgreSQL). Live ERP acceptance checks (`AC-01`–`AC-03`) still require the approved college ERP environment.
- The college's scheme and checklist decisions determine the effective rules for each year. Confirm the source's Open category wording, MNT and VJNT labels, and academic marksheet applicability before enabling those rules.
- The staff hierarchy determines who can perform final approval. The correction policy determines what can change after a return and how authorised staff handle a locked-document exception.
- Review with representative student and staff accounts. Cover reuse from a prior year, current certificate renewal, missing documents, correction, approval, and rejection, then record the outcomes against the section 17 acceptance checklist.
