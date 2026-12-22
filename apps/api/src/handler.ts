import { isRole, type AccountStore } from "./accounts.ts";
import { isStaffAction, type ApplicationStore } from "./applications/store.ts";
import type { Identity } from "./auth.ts";
import type { DocumentStorage } from "./documents/b2.ts";
import type { DocumentStore } from "./documents/store.ts";
import { parseAndValidateStudentsCsv, validateStudentObject } from "./erp/import.ts";
import type { ErpProvider } from "./erp/provider.ts";
import { validRoster, type capStore } from "./erp/cap.ts";
import { isVerificationStatus, type StudentStore } from "./erp/store.ts";
import { parseYear, type FoundationStore } from "./foundation.ts";
import { isReportType, reportToCsv, type ReportStore } from "./reports/store.ts";
import { validateSchemeInput, type SchemeStore } from "./schemes/store.ts";
import type { FixtureDataset } from "./scholarship/fixtures.ts";
import { handleScholarshipRoute } from "./scholarship/routes.ts";

type Dependencies = {
  authenticate(request: Request): Promise<Identity | null>;
  store: FoundationStore;
  accountStore?: AccountStore;
  studentStore?: StudentStore;
  cap?: ReturnType<typeof capStore>;
  documentStore?: DocumentStore;
  schemeStore?: SchemeStore;
  applicationStore?: ApplicationStore;
  reportStore?: ReportStore;
  documentStorage?: DocumentStorage;
  erpProvider?: ErpProvider | null;
  fixtures?: FixtureDataset;
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

async function readJson(request: Request, maxBytes = 4096): Promise<unknown> {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > maxBytes) return null;
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const readYear = (request: Request) => readJson(request, 4096);

const ANDROID_ASSET_LINKS = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "com.scholardesk.mobile",
      sha256_cert_fingerprints: [
        "E1:42:7B:CE:B9:6C:E2:D9:8D:A4:3D:99:EC:F5:1B:DB:2C:46:1C:C2:1C:D2:56:46:F1:57:B6:91:E0:84:D1:E1",
      ],
    },
  },
];

export async function handle(
  request: Request,
  dependencies: () => Dependencies | null,
  fixturesEnabled = true,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/.well-known/assetlinks.json") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "Method not allowed" }, 405, { Allow: "GET, HEAD" });
    }
    return new Response(request.method === "HEAD" ? null : JSON.stringify(ANDROID_ASSET_LINKS, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    });
  }
  const yearPath = pathname.match(/^\/api\/admin\/academic-years\/(\d{4})$/);
  const yearList = pathname === "/api/admin/academic-years";
  const accountList = pathname === "/api/admin/accounts";
  const accountAudit = pathname === "/api/admin/accounts/audit";
  const accountPath = !accountAudit ? pathname.match(/^\/api\/admin\/accounts\/([^/]+)$/) : null;
  const studentProfile = pathname === "/api/student/profile";
  const capAdmin = pathname === "/api/admin/cap";
  const capComplete = pathname === "/api/student/cap";
  const staffStudentsList = pathname === "/api/staff/students";
  const staffStudentVerify = pathname.match(/^\/api\/staff\/students\/([^/]+)\/verify$/);
  const staffStudentLink = pathname.match(/^\/api\/staff\/students\/([^/]+)\/link$/);
  const staffStudentDetail = !staffStudentVerify && !staffStudentLink
    ? pathname.match(/^\/api\/staff\/students\/([^/]+)$/)
    : null;
  const erpSync = pathname === "/api/admin/erp/sync";
  const erpSyncLogs = pathname === "/api/admin/erp/sync-logs";
  const adminStudentCreate = pathname === "/api/admin/students";
  const adminStudentImport = pathname === "/api/admin/students/import";
  const adminStudentAcademic = pathname.match(/^\/api\/admin\/students\/([^/]+)\/academic-records$/);
  const adminStudentDocMeta = pathname.match(/^\/api\/admin\/students\/([^/]+)\/documents$/);
  const studentDocChecklist = pathname === "/api/student/documents/checklist";
  const studentDocUpload = pathname.match(/^\/api\/student\/documents\/([A-Z0-9_]+)\/upload$/);
  const staffStudentDocs = pathname.match(/^\/api\/staff\/students\/([^/]+)\/documents$/);
  const staffDocVerify = pathname.match(/^\/api\/staff\/documents\/(\d+)\/verify$/);
  const adminDocUnlock = pathname.match(/^\/api\/admin\/students\/([^/]+)\/documents\/([A-Z0-9_]+)\/unlock$/);
  const docPreview = pathname.match(/^\/api\/documents\/(upload|erp)\/(\d+)\/preview$/);
  const studentEligibility = pathname === "/api/student/eligibility";
  const staffStudentEligibility = pathname.match(/^\/api\/staff\/students\/([^/]+)\/eligibility$/);
  const adminSchemesList = pathname === "/api/admin/schemes";
  const adminSchemeStatus = pathname.match(/^\/api\/admin\/schemes\/(\d{4}-\d{2})\/([A-Z0-9-]+)\/status$/);
  const adminSchemeUpsert = !adminSchemeStatus
    ? pathname.match(/^\/api\/admin\/schemes\/(\d{4}-\d{2})\/([A-Z0-9-]+)$/)
    : null;
  const schemeRoute = Boolean(
    studentEligibility || staffStudentEligibility || adminSchemesList || adminSchemeUpsert || adminSchemeStatus,
  );
  const docRoute = Boolean(
    studentDocChecklist || (studentDocUpload && !fixturesEnabled) || staffStudentDocs || staffDocVerify || adminDocUnlock || docPreview,
  );
  const realStudentDocUpload = Boolean(
    studentDocUpload && request.headers.get("Content-Type")?.startsWith("multipart/form-data"),
  );
  const erpRoute = Boolean(capAdmin || capComplete ||
    studentProfile || staffStudentsList || (staffStudentDetail && !staffStudentDocs && !staffStudentEligibility) || staffStudentVerify || staffStudentLink || erpSync || erpSyncLogs || adminStudentCreate || adminStudentImport || adminStudentAcademic || adminStudentDocMeta,
  );
  const profile = pathname === "/api/me";
  const health = pathname === "/api/health";
  const studentAppsList = pathname === "/api/student/applications";
  const studentAppSubmit = pathname.match(/^\/api\/student\/applications\/(APP-\d{4}-\d+)\/submit$/);
  const studentAppDetail = !studentAppSubmit
    ? pathname.match(/^\/api\/student\/applications\/(APP-\d{4}-\d+)$/)
    : null;
  const staffAppsList = pathname === "/api/staff/applications";
  const staffAppsAudit = pathname === "/api/staff/applications/audit";
  const staffAppTransition = pathname.match(/^\/api\/staff\/applications\/(APP-\d{4}-\d+)\/transition$/);
  const staffAppDetail = !staffAppsAudit && !staffAppTransition
    ? pathname.match(/^\/api\/staff\/applications\/(APP-\d{4}-\d+)$/)
    : null;
  const appRoute = Boolean(
    studentAppsList || studentAppSubmit || studentAppDetail || staffAppsList || staffAppsAudit || staffAppTransition || staffAppDetail,
  );
  const staffReports = pathname === "/api/staff/reports";
  const staffReportsExport = pathname === "/api/staff/reports/export";
  const adminUnifiedAudit = pathname === "/api/admin/audit/unified";
  const studentHistory = pathname === "/api/student/history";
  const reportRoute = Boolean(staffReports || staffReportsExport || adminUnifiedAudit || studentHistory);
  const scholarshipRoute =
    !studentProfile &&
    !erpRoute &&
    !docRoute &&
    !schemeRoute &&
    !appRoute &&
    !reportRoute &&
    !realStudentDocUpload &&
    (pathname.startsWith("/api/student/") ||
      pathname.startsWith("/api/staff/") ||
      pathname === "/api/admin/reports/summary" ||
      pathname === "/api/admin/audit");
  if (scholarshipRoute && !fixturesEnabled) return json({ error: "Not found" }, 404);
  if (!health && !profile && !yearList && !yearPath && !accountList && !accountAudit && !accountPath && !erpRoute && !docRoute && !schemeRoute && !appRoute && !reportRoute && !realStudentDocUpload && !scholarshipRoute) {
    return json({ error: "Not found" }, 404);
  }

  if (!scholarshipRoute) {
    const allowed =
      capAdmin || capComplete ? null : yearPath || accountPath || staffStudentLink || adminSchemeUpsert
        ? "PUT"
        : staffStudentVerify || erpSync || studentDocUpload || staffDocVerify || adminDocUnlock || adminSchemeStatus || adminStudentCreate || adminStudentImport || adminStudentAcademic || adminStudentDocMeta || studentAppSubmit || staffAppTransition
        ? "POST"
        : studentAppsList
        ? null // Allow both GET and POST on /api/student/applications
        : "GET";
    if (allowed !== null && request.method !== allowed) {
      return json({ error: "Method not allowed" }, 405, { Allow: allowed });
    }
    if (studentAppsList && request.method !== "GET" && request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });
    }
  }
  if (health) return json({ service: "scholardesk-api", status: "ok" });

  try {
    const services = dependencies();
    if (!services) return json({ error: "Service unavailable" }, 503);
    const identity = await services.authenticate(request);
    if (!identity) return json({ error: "Sign-in required" }, 401, { "WWW-Authenticate": "Bearer" });

    let role = await services.store.findRole(identity.issuer, identity.subject);
    if (!role) {
      if (profile && services.accountStore) {
        const state = await services.accountStore.findAccountState(identity.issuer, identity.subject);
        if (!state) {
          return json(
            { error: "Your account is pending administrator approval.", status: "pending" },
            403,
          );
        }
        if (!state.enabled) {
          return json(
            { error: "Your ScholarDesk account has been disabled.", status: "disabled" },
            403,
          );
        }
        role = state.role;
      } else {
        return json({ error: "Access denied" }, 403);
      }
    }

    if (capAdmin || capComplete) {
      if (role !== (capAdmin ? "admin" : "student")) return json({ error: "Access denied" }, 403);
      if (!services.cap) return json({ error: "Roster unavailable" }, 503);
      if (capAdmin && request.method === "GET") return json({ rows: await services.cap.list(identity.issuer) });
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      const body = await readJson(request, capAdmin ? 512000 : 4096);
      if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);
      if (capComplete) {
        const income = "income" in body ? body.income : null;
        if (typeof income !== "number" || !Number.isInteger(income) || income < 0 || income > 2147483647)
          return json({ error: "Enter annual income in whole rupees." }, 400);
        return await services.cap.complete(identity, income)
          ? json({ completed: true }) : json({ error: "Contact the scholarship office to check your application link." }, 409);
      }
      if ("rows" in body) {
        if (!validRoster(body.rows)) return json({ error: "Check required CAP columns and duplicate application IDs." }, 400);
        return json(await services.cap.importRows(body.rows, identity.subject));
      }
      const { id, email, category } = body as Record<string, unknown>;
      if (typeof id !== "string" || typeof email !== "string" || typeof category !== "string")
        return json({ error: "Choose an application, email and category." }, 400);
      return await services.cap.assign(identity, id, email, category)
        ? json({ linked: true }) : json({ error: "Check the verified Student email and category. Each account and application can be linked once." }, 409);
    }

    if (scholarshipRoute) {
      const response = await handleScholarshipRoute(request, identity, role, services.fixtures);
      return response ?? json({ error: "Not found" }, 404);
    }

    if (reportRoute) {
      if (!services.reportStore || !services.studentStore) {
        return json({ error: "Service unavailable" }, 503);
      }

      if (studentHistory) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) {
          return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        }
        const history = await services.reportStore.getStudentHistory(me.erpStudentId);
        return history ? json(history) : json({ error: "Student record not found." }, 404);
      }

      if (adminUnifiedAudit) {
        if (role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const params = new URL(request.url).searchParams;
        const page = Number(params.get("page") ?? 1);
        const pageSize = Number(params.get("pageSize") ?? 25);
        return json(await services.reportStore.getUnifiedAudit({
          source: params.get("source") ?? undefined,
          q: params.get("q") ?? undefined,
          page: Number.isFinite(page) ? page : 1,
          pageSize: Number.isFinite(pageSize) ? pageSize : 25,
        }));
      }

      if (staffReports || staffReportsExport) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const params = new URL(request.url).searchParams;
        const rawType = params.get("type") ?? "student_wise";
        if (!isReportType(rawType)) {
          return json({ error: "Unknown report type." }, 400);
        }
        if (rawType === "audit" && role !== "hod" && role !== "admin") {
          return json({ error: "Access denied" }, 403);
        }
        const page = Number(params.get("page") ?? 1);
        const pageSize = Number(params.get("pageSize") ?? (staffReportsExport ? 200 : 25));
        const report = await services.reportStore.getReport({
          type: rawType,
          academicYear: params.get("academicYear") ?? undefined,
          category: params.get("category") ?? undefined,
          schemeCode: params.get("schemeCode") ?? undefined,
          status: params.get("status") ?? undefined,
          q: params.get("q") ?? undefined,
          page: Number.isFinite(page) ? page : 1,
          pageSize: Number.isFinite(pageSize) ? pageSize : 25,
        });
        if (staffReportsExport) {
          const csv = reportToCsv(report);
          return new Response(csv, {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": `attachment; filename="scholardesk-${rawType}.csv"`,
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "no-store",
            },
          });
        }
        return json(report);
      }
    }

    if (appRoute) {
      if (!services.applicationStore || !services.studentStore || !services.schemeStore) {
        return json({ error: "Service unavailable" }, 503);
      }

      if (studentAppsList) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) {
          return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        }
        if (request.method === "GET") {
          const list = await services.applicationStore.listForStudent(me.erpStudentId);
          return json(list);
        }
        const body = await readJson(request, 8192);
        if (typeof body !== "object" || body === null) return json({ error: "Invalid application payload." }, 400);
        const { schemeCode, academicYear, submit, studentNote } = body as {
          schemeCode?: unknown;
          academicYear?: unknown;
          submit?: unknown;
          studentNote?: unknown;
        };
        if (typeof schemeCode !== "string" || !schemeCode.trim()) {
          return json({ error: "schemeCode is required." }, 400);
        }
        const result = await services.applicationStore.createOrSaveDraft({
          erpStudentId: me.erpStudentId,
          schemeCode,
          academicYear: typeof academicYear === "string" ? academicYear : undefined,
          submit: Boolean(submit),
          studentNote: typeof studentNote === "string" ? studentNote : undefined,
          actorSubject: identity.subject,
          actorRole: role,
          schemeStore: services.schemeStore,
        });
        return result.ok ? json({ application: result.application }, 201) : json({ error: result.error }, result.status);
      }

      if (studentAppDetail) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        const app = await services.applicationStore.getByCode(studentAppDetail[1], role);
        if (!app) return json({ error: "Application not found." }, 404);
        if (role === "student" && app.erpStudentId !== me.erpStudentId) return json({ error: "Access denied" }, 403);
        return json({ application: app });
      }

      if (studentAppSubmit) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        const body = await readJson(request, 8192);
        const studentNote = typeof body === "object" && body !== null && typeof (body as { studentNote?: unknown }).studentNote === "string"
          ? (body as { studentNote: string }).studentNote
          : undefined;
        const result = await services.applicationStore.submitOrResubmit({
          applicationCode: studentAppSubmit[1],
          erpStudentId: me.erpStudentId,
          studentNote,
          actorSubject: identity.subject,
          actorRole: role,
          schemeStore: services.schemeStore,
        });
        return result.ok ? json({ application: result.application }) : json({ error: result.error }, result.status);
      }

      if (staffAppsAudit) {
        if (role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        return json({ entries: await services.applicationStore.listAudit() });
      }

      if (staffAppsList) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const params = new URL(request.url).searchParams;
        const list = await services.applicationStore.listForStaff({
          status: params.get("status") ?? undefined,
          academicYear: params.get("academicYear") ?? undefined,
          schemeCode: params.get("schemeCode") ?? undefined,
          q: params.get("q") ?? undefined,
        });
        return json(list);
      }

      if (staffAppDetail) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const app = await services.applicationStore.getByCode(staffAppDetail[1], role);
        return app ? json({ application: app }) : json({ error: "Application not found." }, 404);
      }

      if (staffAppTransition) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readJson(request, 8192);
        if (typeof body !== "object" || body === null) return json({ error: "Provide action and optional remarks." }, 400);
        const { action, remarks } = body as { action?: unknown; remarks?: unknown };
        if (!isStaffAction(action)) {
          return json({ error: "Invalid action. Use start_review, verify, approve, return, or reject." }, 400);
        }
        const result = await services.applicationStore.transitionByStaff({
          applicationCode: staffAppTransition[1],
          action,
          remarks: typeof remarks === "string" ? remarks : undefined,
          actorSubject: identity.subject,
          actorRole: role,
          schemeStore: services.schemeStore,
        });
        return result.ok ? json({ application: result.application }) : json({ error: result.error }, result.status);
      }
    }

    if (schemeRoute) {
      if (!services.schemeStore || !services.studentStore) {
        return json({ error: "Service unavailable" }, 503);
      }

      if (studentEligibility) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) {
          return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        }
        const report = await services.schemeStore.evaluateForStudent(
          me.erpStudentId,
          new URL(request.url).searchParams.get("academicYear") ?? undefined,
        );
        return report ? json(report) : json({ error: "Student record not found." }, 404);
      }

      if (staffStudentEligibility) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        let erpStudentId = "";
        try { erpStudentId = decodeURIComponent(staffStudentEligibility[1]); } catch { return json({ error: "Invalid ERP student ID." }, 400); }
        const report = await services.schemeStore.evaluateForStudent(
          erpStudentId,
          new URL(request.url).searchParams.get("academicYear") ?? undefined,
        );
        return report ? json(report) : json({ error: "Student record not found." }, 404);
      }

      if (adminSchemesList) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const params = new URL(request.url).searchParams;
        const result = await services.schemeStore.listSchemes({
          academicYear: params.get("academicYear") ?? undefined,
          activeOnly: params.get("active") === "true",
        });
        return json(result);
      }

      if (adminSchemeUpsert) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readYear(request);
        const parsed = validateSchemeInput(body);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        const scheme = await services.schemeStore.upsertScheme(
          { academicYear: adminSchemeUpsert[1], schemeCode: adminSchemeUpsert[2], ...parsed.value },
          identity.subject,
        );
        return json({ scheme });
      }

      if (adminSchemeStatus) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readYear(request);
        if (typeof body !== "object" || body === null || typeof (body as { active?: unknown }).active !== "boolean") {
          return json({ error: "Provide a boolean 'active' field." }, 400);
        }
        const scheme = await services.schemeStore.setActive(
          adminSchemeStatus[2],
          adminSchemeStatus[1],
          (body as { active: boolean }).active,
          identity.subject,
        );
        return scheme ? json({ scheme }) : json({ error: "Scheme not found for that academic year." }, 404);
      }
    }

    if (docRoute || realStudentDocUpload) {
      if (!services.documentStore || !services.studentStore) {
        return json({ error: "Service unavailable" }, 503);
      }

      if (studentDocChecklist) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) {
          return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        }
        const checklist = await services.documentStore.getChecklist(me.erpStudentId, new URL(request.url).searchParams.get("academicYear") ?? undefined);
        return checklist ? json(checklist) : json({ error: "Checklist not found." }, 404);
      }

      if (studentDocUpload) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        if (!services.documentStorage) return json({ error: "Document storage is not configured." }, 503);
        const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!me) {
          return json({ error: "Your account is not linked to an ERP student record yet.", status: "unlinked" }, 404);
        }
        const form = await request.formData().catch(() => null);
        const file = form?.get("file");
        if (!(file instanceof File)) {
          return json({ error: "Attach a PDF file under the 'file' field." }, 400);
        }
        const originalConfirmed = form?.get("originalScanConfirmed") === "true";
        const academicYear = String(form?.get("academicYear") ?? me.academicYear).trim() || me.academicYear;
        const certificateNumber = form?.get("certificateNumber");
        const issuedDate = form?.get("issuedDate");
        const validUntil = form?.get("validUntil");

        const result = await services.documentStore.uploadDocument({
          erpStudentId: me.erpStudentId,
          docCode: studentDocUpload[1],
          academicYear,
          actorSubject: identity.subject,
          actorRole: role,
          fileName: file.name,
          mimeType: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
          originalScanConfirmed: originalConfirmed,
          certificateNumber: typeof certificateNumber === "string" ? certificateNumber : null,
          issuedDate: typeof issuedDate === "string" ? issuedDate : null,
          validUntil: typeof validUntil === "string" ? validUntil : null,
          storage: services.documentStorage,
        });
        return result.ok ? json(result) : json({ error: result.error }, result.status);
      }

      if (staffStudentDocs) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        let erpStudentId = "";
        try { erpStudentId = decodeURIComponent(staffStudentDocs[1]); } catch { return json({ error: "Invalid ERP student ID." }, 400); }
        const checklist = await services.documentStore.getChecklist(erpStudentId, new URL(request.url).searchParams.get("academicYear") ?? undefined);
        return checklist ? json(checklist) : json({ error: "Student record not found." }, 404);
      }

      if (staffDocVerify) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readYear(request);
        if (typeof body !== "object" || body === null) return json({ error: "Provide status and remarks." }, 400);
        const { status: nextStatus, remarks } = body as { status?: unknown; remarks?: unknown };
        if (nextStatus !== "verified" && nextStatus !== "returned" && nextStatus !== "invalid") {
          return json({ error: "Status must be verified, returned, or invalid." }, 400);
        }
        const result = await services.documentStore.verifyDocument({
          uploadId: staffDocVerify[1],
          actorSubject: identity.subject,
          actorRole: role,
          status: nextStatus,
          remarks: typeof remarks === "string" ? remarks : "",
        });
        return result.ok ? json(result) : json({ error: result.error }, result.status);
      }

      if (adminDocUnlock) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        let erpStudentId = "";
        try { erpStudentId = decodeURIComponent(adminDocUnlock[1]); } catch { return json({ error: "Invalid ERP student ID." }, 400); }
        const body = await readYear(request);
        const reason = typeof body === "object" && body !== null && typeof (body as { reason?: unknown }).reason === "string"
          ? (body as { reason: string }).reason
          : "";
        const result = await services.documentStore.unlockPermanentDocument({
          erpStudentId,
          docCode: adminDocUnlock[2],
          actorSubject: identity.subject,
          actorRole: role,
          reason,
        });
        return result.ok ? json({ unlocked: true }) : json({ error: result.error }, result.status);
      }

      if (docPreview) {
        const target = await services.documentStore.getPreviewTarget(docPreview[1] as "upload" | "erp", docPreview[2]);
        if (!target) return json({ error: "Document not found." }, 404);
        if (role === "student") {
          const me = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
          if (!me || me.erpStudentId !== target.erpStudentId) {
            return json({ error: "Access denied" }, 403);
          }
        }
        if (target.storageKey) {
          if (!services.documentStorage) return json({ error: "Document storage is not configured." }, 503);
          const bytes = await services.documentStorage.getPdf(target.storageKey);
          if (!bytes) return json({ error: "Document file not found in storage." }, 404);
          return new Response(new Uint8Array(bytes), {
            status: 200,
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": `inline; filename="${target.fileName}"`,
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "no-store",
            },
          });
        }
        return json({
          error: "Preview unavailable until live ERP document storage is connected (CONF-03).",
          storageRef: target.storageRef,
        }, 404);
      }
    }

    if (erpRoute) {
      if (!services.studentStore) return json({ error: "Service unavailable" }, 503);

      if (studentProfile) {
        if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
        const found = await services.studentStore.getProfileByAccount(identity.issuer, identity.subject);
        if (!found) {
          return json(
            { error: "Student profile pending.", status: "unlinked", candidate: services.cap && role === "student" ? await services.cap.pending(identity) : undefined },
            404,
          );
        }
        return json({ profile: found });
      }

      if (staffStudentsList) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const params = new URL(request.url).searchParams;
        const result = await services.studentStore.listStudents({
          q: params.get("q") ?? undefined,
          department: params.get("department") ?? undefined,
          category: params.get("category") ?? undefined,
          status: params.get("status") ?? undefined,
        });
        return json(result);
      }

      if (erpSyncLogs) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        return json({ logs: await services.studentStore.listSyncLogs() });
      }

      if (erpSync) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        if (!services.erpProvider) {
          return json({ error: "Live college ERP integration is not configured yet (CONF-01)." }, 503);
        }
        const log = await services.studentStore.syncFromErp(services.erpProvider, identity.subject);
        return json({ sync: log });
      }

      if (adminStudentCreate) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readJson(request, 32768);
        if (typeof body !== "object" || body === null) {
          return json({ error: "Provide a valid student payload." }, 400);
        }
        const checked = validateStudentObject(body as Record<string, unknown>, 1, "manual-entry");
        if (!checked.ok) return json({ error: checked.error.error }, 400);
        const accountEmail = typeof (body as { accountEmail?: unknown }).accountEmail === "string"
          ? (body as { accountEmail: string }).accountEmail
          : null;
        const result = await services.studentStore.upsertStudent({
          student: checked.value,
          actorSubject: identity.subject,
          issuer: identity.issuer,
          source: "manual-entry",
          accountEmail,
        });
        return result.ok ? json({ profile: result.profile, linked: result.linked }) : json({ error: result.error }, result.status);
      }

      if (adminStudentImport) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        // Cap CSV payload at ~1 MB to protect Worker memory.
        const body = await readJson(request, 1_048_576);
        if (typeof body !== "object" || body === null || typeof (body as { csv?: unknown }).csv !== "string") {
          return json({ error: "Provide a JSON body with a 'csv' string." }, 400);
        }
        const { csv, dryRun, autoLinkByEmail } = body as { csv: string; dryRun?: unknown; autoLinkByEmail?: unknown };
        const parsed = parseAndValidateStudentsCsv(csv);
        const report = await services.studentStore.importStudents({
          rows: parsed.valid,
          parseErrors: parsed.errors,
          actorSubject: identity.subject,
          issuer: identity.issuer,
          dryRun: dryRun !== false,
          autoLinkByEmail: Boolean(autoLinkByEmail),
        });
        return json(report);
      }

      if (adminStudentAcademic) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        let erpStudentId = "";
        try { erpStudentId = decodeURIComponent(adminStudentAcademic[1]); } catch { return json({ error: "Invalid ERP student ID." }, 400); }
        const body = await readJson(request, 4096);
        if (typeof body !== "object" || body === null) return json({ error: "Invalid academic record payload." }, 400);
        const b = body as Record<string, unknown>;
        const pct = b.percentage === null || b.percentage === undefined || b.percentage === "" ? null : Number(b.percentage);
        const result = await services.studentStore.addAcademicRecord({
          erpStudentId,
          record: {
            academicYear: String(b.academicYear ?? "").trim(),
            semester: String(b.semester ?? "").trim(),
            examName: String(b.examName ?? "").trim(),
            percentage: pct,
            resultStatus: String(b.resultStatus ?? "Pass").trim() || "Pass",
          },
        });
        return result.ok ? json({ profile: result.profile }) : json({ error: result.error }, result.status);
      }

      if (adminStudentDocMeta) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        let erpStudentId = "";
        try { erpStudentId = decodeURIComponent(adminStudentDocMeta[1]); } catch { return json({ error: "Invalid ERP student ID." }, 400); }
        const body = await readJson(request, 4096);
        if (typeof body !== "object" || body === null) return json({ error: "Invalid document metadata payload." }, 400);
        const b = body as Record<string, unknown>;
        const docTypeRaw = String(b.docType ?? "permanent").toLowerCase();
        const docType = docTypeRaw === "annual" || docTypeRaw === "academic" || docTypeRaw === "conditional" ? docTypeRaw : "permanent";
        const statusRaw = String(b.verificationStatus ?? "verified").toLowerCase();
        const verificationStatus = statusRaw === "pending" || statusRaw === "expired" || statusRaw === "missing" ? statusRaw : "verified";
        const permanent = b.permanent === undefined ? docType === "permanent" : Boolean(b.permanent);
        const locked = b.locked === undefined ? (permanent && verificationStatus === "verified") : Boolean(b.locked);
        const result = await services.studentStore.addDocumentMetadata({
          erpStudentId,
          actorSubject: identity.subject,
          source: "manual-entry",
          doc: {
            docCode: String(b.docCode ?? "").trim().toUpperCase(),
            title: String(b.title ?? "").trim(),
            docType,
            academicYear: String(b.academicYear ?? "").trim(),
            permanent,
            locked,
            verificationStatus,
            certificateNumber: typeof b.certificateNumber === "string" && b.certificateNumber.trim() ? b.certificateNumber.trim() : null,
            issuedDate: typeof b.issuedDate === "string" && b.issuedDate.trim() ? b.issuedDate.trim() : null,
            validUntil: typeof b.validUntil === "string" && b.validUntil.trim() ? b.validUntil.trim() : null,
            storageRef: null,
          },
        });
        return result.ok ? json({ profile: result.profile }) : json({ error: result.error }, result.status);
      }

      const rawId = (staffStudentDetail ?? staffStudentVerify ?? staffStudentLink)?.[1] ?? "";
      let erpStudentId = "";
      try {
        erpStudentId = decodeURIComponent(rawId);
      } catch {
        return json({ error: "Invalid ERP student ID." }, 400);
      }

      if (staffStudentDetail) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const found = await services.studentStore.getProfileById(erpStudentId);
        return found ? json({ profile: found }) : json({ error: "Student record not found." }, 404);
      }

      if (staffStudentVerify) {
        if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readYear(request);
        if (typeof body !== "object" || body === null) {
          return json({ error: "Provide a valid verification status." }, 400);
        }
        const { status: nextStatus, remarks } = body as { status?: unknown; remarks?: unknown };
        if (!isVerificationStatus(nextStatus)) {
          return json({ error: "Status must be pending, verified, or flagged." }, 400);
        }
        const result = await services.studentStore.verifyStudent({
          erpStudentId,
          actorSubject: identity.subject,
          status: nextStatus,
          remarks: typeof remarks === "string" ? remarks : "",
        });
        return result.ok ? json({ profile: result.profile }) : json({ error: result.error }, result.status);
      }

      if (staffStudentLink) {
        if (role !== "admin") return json({ error: "Access denied" }, 403);
        const body = await readYear(request);
        if (typeof body !== "object" || body === null) {
          return json({ error: "Provide accountSubject, accountEmail, or null." }, 400);
        }
        const { accountSubject, accountEmail } = body as { accountSubject?: unknown; accountEmail?: unknown };
        if (accountSubject !== undefined && accountSubject !== null && typeof accountSubject !== "string") {
          return json({ error: "accountSubject must be a string or null." }, 400);
        }
        if (accountEmail !== undefined && accountEmail !== null && typeof accountEmail !== "string") {
          return json({ error: "accountEmail must be a string or null." }, 400);
        }
        const result = await services.studentStore.linkAccount({
          erpStudentId,
          issuer: identity.issuer,
          accountSubject: typeof accountSubject === "string" ? accountSubject.trim() || null : null,
          accountEmail: typeof accountEmail === "string" ? accountEmail.trim() || null : null,
        });
        return result.ok ? json({ profile: result.profile }) : json({ error: result.error }, result.status);
      }
    }

    if (!profile && role !== "admin") return json({ error: "Access denied" }, 403);
    if (profile) return json({ role, status: "active" });

    if (accountList || accountAudit || accountPath) {
      if (!services.accountStore) return json({ error: "Service unavailable" }, 503);
      if (accountList) {
        const params = new URL(request.url).searchParams;
        const result = await services.accountStore.listAccounts(identity.issuer, {
          q: params.get("q") ?? undefined,
          role: params.get("role") ?? undefined,
          status: params.get("status") ?? undefined,
        });
        return json(result);
      }
      if (accountAudit) {
        return json({ entries: await services.accountStore.listAudit(identity.issuer) });
      }
      let targetSubject = "";
      try {
        targetSubject = decodeURIComponent(accountPath?.[1] ?? "");
      } catch {
        return json({ error: "Provide a valid user subject ID." }, 400);
      }
      const body = await readYear(request);
      if (typeof body !== "object" || body === null) {
        return json({ error: "Provide a valid role and enabled flag." }, 400);
      }
      const { role: nextRole, enabled } = body as { role?: unknown; enabled?: unknown };
      if (!isRole(nextRole) || typeof enabled !== "boolean") {
        return json({ error: "Provide a valid role and enabled flag." }, 400);
      }
      const result = await services.accountStore.updateAccount({
        actorIssuer: identity.issuer,
        actorSubject: identity.subject,
        targetIssuer: identity.issuer,
        targetSubject,
        role: nextRole,
        enabled,
      });
      return result.ok ? json({ account: result.account }) : json({ error: result.error }, result.status);
    }

    if (yearList) return json({ years: await services.store.listYears() });

    const year = parseYear(Number(yearPath?.[1]), await readYear(request));
    if (!year) return json({ error: "Enter valid dates and a matching start year." }, 400);
    const saved = await services.store.saveYear(year, request.headers.get("If-None-Match") === "*");
    return saved
      ? json({ year: saved })
      : json({ error: "This academic year already exists." }, 412);
  } catch (error) {
    console.error("Foundation request failed", { code: error instanceof Error ? error.name : "Unknown" });
    return json({ error: "Service unavailable" }, 503);
  }
}
