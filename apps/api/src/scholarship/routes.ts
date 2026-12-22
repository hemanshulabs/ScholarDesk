import type { Identity } from "../auth.ts";
import type { Role } from "../foundation.ts";
import { createFixtureDataset, type FixtureDataset, type StudentDocument, type StudentRecord } from "./fixtures.ts";
import { ALLOWED_TRANSITIONS, evaluateSchemes, validatePdfUpload, type ApplicationStatus } from "./rules.ts";

let defaultDataset: FixtureDataset | null = null;
export function getDefaultFixtureDataset(): FixtureDataset {
  if (!defaultDataset) defaultDataset = createFixtureDataset();
  return defaultDataset;
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") return null;
  if (!request.body) return null;
  const text = await request.text();
  if (text.length > 8192) return null;
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function resolveStudent(dataset: FixtureDataset, subject: string): StudentRecord {
  const mappedId = dataset.subjectToStudentId.get(subject) ?? "KKWP26-CO-0412";
  return dataset.students.get(mappedId) ?? dataset.students.values().next().value!;
}

function docSummary(docs: StudentDocument[]) {
  const mandatory = docs.filter((d) => d.mandatory);
  const ready = mandatory.filter((d) => d.status === "verified" || d.status === "uploaded").length;
  const missing = mandatory.filter((d) => d.status === "missing" || d.status === "expired");
  return {
    mandatoryTotal: mandatory.length,
    mandatoryReady: ready,
    missingCount: missing.length,
    missingTitles: missing.map((d) => d.title),
  };
}

function hasValidNcl(docs: StudentDocument[]): boolean {
  const ncl = docs.find((d) => d.code === "NCL_CERT");
  if (!ncl) return false;
  return ncl.status === "verified" && (!ncl.validUntil || ncl.validUntil >= "2026-12-20");
}

function hasValidIncome(docs: StudentDocument[]): boolean {
  const inc = docs.find((d) => d.code === "INCOME_CERT_2026");
  return Boolean(inc && (inc.status === "verified" || inc.status === "uploaded"));
}

function appendAudit(dataset: FixtureDataset, role: Role, actor: string, action: string, target: string, detail: string) {
  const id = `AUD-${String(dataset.auditLog.length + 1).padStart(3, "0")}`;
  dataset.auditLog.unshift({ id, at: new Date().toISOString(), actor, actorRole: role, action, target, detail });
}

export async function handleScholarshipRoute(
  request: Request,
  identity: Identity,
  role: Role,
  dataset: FixtureDataset = getDefaultFixtureDataset(),
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // Student routes — scoped strictly to the student's own mapped fixture record (ACCESS-02).
  if (path === "/api/student/overview") {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
    const student = resolveStudent(dataset, identity.subject);
    const docs = dataset.documents.get(student.erpStudentId) ?? [];
    const activeApp = [...dataset.applications.values()].find((a) => a.erpStudentId === student.erpStudentId) ?? null;
    const schemes = evaluateSchemes({
      category: student.category,
      gender: student.gender,
      familyIncome: student.familyIncome,
      hasValidNcl: hasValidNcl(docs),
      hasValidIncomeCertificate: hasValidIncome(docs),
    });
    return json({
      source: dataset.source,
      student,
      application: activeApp,
      documents: docSummary(docs),
      eligibleCount: schemes.filter((s) => s.eligible).length,
      pastApplications: dataset.pastApplications.get(student.erpStudentId) ?? [],
    });
  }

  if (path === "/api/student/schemes") {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
    const student = resolveStudent(dataset, identity.subject);
    const docs = dataset.documents.get(student.erpStudentId) ?? [];
    const schemes = evaluateSchemes({
      category: student.category,
      gender: student.gender,
      familyIncome: student.familyIncome,
      hasValidNcl: hasValidNcl(docs),
      hasValidIncomeCertificate: hasValidIncome(docs),
    });
    return json({ source: dataset.source, category: student.category, familyIncome: student.familyIncome, schemes });
  }

  if (path === "/api/student/documents") {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
    const student = resolveStudent(dataset, identity.subject);
    const docs = dataset.documents.get(student.erpStudentId) ?? [];
    return json({
      source: dataset.source,
      uploadRules: { format: "PDF", maxSizeBytes: 262144, originalOnly: true, noPhotocopies: true },
      summary: docSummary(docs),
      documents: docs,
    });
  }

  const uploadMatch = path.match(/^\/api\/student\/documents\/([A-Z0-9_]+)\/upload$/);
  if (uploadMatch) {
    if (method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
    const student = resolveStudent(dataset, identity.subject);
    const docs = dataset.documents.get(student.erpStudentId) ?? [];
    const doc = docs.find((d) => d.code === uploadMatch[1]);
    if (!doc) return json({ error: "Document not found in checklist." }, 404);
    if (doc.locked || doc.permanent) {
      return json({ error: "Verified permanent documents are locked and cannot be re-uploaded during renewal." }, 409);
    }
    const body = await readJson(request);
    if (!body) return json({ error: "Enter valid document upload details." }, 400);
    const validation = validatePdfUpload(body);
    if (!validation.ok) return json({ error: validation.error }, 400);

    doc.status = "uploaded";
    doc.source = "upload";
    doc.fileName = String(body.fileName).trim();
    doc.sizeBytes = Number(body.sizeBytes);
    doc.uploadedAt = new Date().toISOString().slice(0, 10);
    if (typeof body.certificateNumber === "string" && body.certificateNumber.trim()) {
      doc.certificateNumber = body.certificateNumber.trim();
    }
    if (typeof body.validUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.validUntil)) {
      doc.validUntil = body.validUntil;
    }
    appendAudit(dataset, role, student.name, "document.uploaded", doc.code, `${doc.fileName} (${doc.sizeBytes} bytes)`);
    return json({ document: doc, summary: docSummary(docs) });
  }

  const resubmitMatch = path.match(/^\/api\/student\/applications\/([A-Z0-9-]+)\/resubmit$/);
  if (resubmitMatch) {
    if (method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (role !== "student" && role !== "admin") return json({ error: "Access denied" }, 403);
    const student = resolveStudent(dataset, identity.subject);
    const app = dataset.applications.get(resubmitMatch[1]);
    if (!app || app.erpStudentId !== student.erpStudentId) return json({ error: "Application not found." }, 404);
    if (app.status !== "Returned for Correction") {
      return json({ error: "Only returned applications can be resubmitted." }, 409);
    }
    const docs = dataset.documents.get(student.erpStudentId) ?? [];
    const summary = docSummary(docs);
    if (summary.missingCount > 0) {
      return json({ error: "Upload all mandatory documents before resubmitting.", missing: summary.missingTitles }, 422);
    }
    const now = new Date().toISOString();
    app.status = "Pending";
    app.updatedAt = now;
    app.latestRemark = "Resubmitted by student with updated documents.";
    app.history.push({ status: "Pending", actor: student.name, actorRole: role, remark: app.latestRemark, at: now });
    appendAudit(dataset, role, student.name, "application.resubmitted", app.id, app.latestRemark);
    return json({ application: app });
  }

  // Staff / HOD / Admin queue & review routes (ACCESS-02, APP-02–09).
  if (path === "/api/staff/applications") {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
    const statusFilter = url.searchParams.get("status")?.trim();
    const query = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const items = [...dataset.applications.values()]
      .map((app) => {
        const student = dataset.students.get(app.erpStudentId)!;
        const docs = dataset.documents.get(app.erpStudentId) ?? [];
        return { ...app, studentName: student.name, category: student.category, department: student.department, documents: docSummary(docs) };
      })
      .filter((item) => (!statusFilter || item.status === statusFilter))
      .filter((item) => !query || item.id.toLowerCase().includes(query) || item.studentName.toLowerCase().includes(query) || item.erpStudentId.toLowerCase().includes(query));
    return json({ source: dataset.source, applications: items });
  }

  const appDetailMatch = path.match(/^\/api\/staff\/applications\/([A-Z0-9-]+)$/);
  if (appDetailMatch) {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
    const app = dataset.applications.get(appDetailMatch[1]);
    if (!app) return json({ error: "Application not found." }, 404);
    const student = dataset.students.get(app.erpStudentId)!;
    const docs = dataset.documents.get(app.erpStudentId) ?? [];
    return json({
      source: dataset.source,
      application: app,
      student,
      documents: docs,
      summary: docSummary(docs),
      allowedNextStatuses: ALLOWED_TRANSITIONS[app.status],
    });
  }

  const decisionMatch = path.match(/^\/api\/staff\/applications\/([A-Z0-9-]+)\/decision$/);
  if (decisionMatch) {
    if (method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
    const app = dataset.applications.get(decisionMatch[1]);
    if (!app) return json({ error: "Application not found." }, 404);
    const body = await readJson(request);
    if (!body || typeof body.status !== "string") return json({ error: "Provide a valid target status." }, 400);
    const nextStatus = body.status as ApplicationStatus;
    const remark = typeof body.remark === "string" ? body.remark.trim() : "";

    if (!ALLOWED_TRANSITIONS[app.status]?.includes(nextStatus)) {
      return json({ error: `Cannot move application from ${app.status} to ${nextStatus}.` }, 409);
    }
    if (nextStatus === "Approved" && role !== "hod" && role !== "admin") {
      return json({ error: "Only the approving authority (HOD) or administrator can grant final approval." }, 403);
    }
    if ((nextStatus === "Returned for Correction" || nextStatus === "Rejected") && !remark) {
      return json({ error: `A remark is required when setting status to ${nextStatus}.` }, 400);
    }
    const docs = dataset.documents.get(app.erpStudentId) ?? [];
    const summary = docSummary(docs);
    if (nextStatus === "Verified" && summary.missingCount > 0) {
      return json({ error: "Cannot verify application while mandatory documents are missing.", missing: summary.missingTitles }, 422);
    }

    const now = new Date().toISOString();
    app.status = nextStatus;
    app.updatedAt = now;
    app.latestRemark = remark || `Status changed to ${nextStatus}.`;
    app.history.push({ status: nextStatus, actor: role === "hod" ? "HOD" : role === "admin" ? "Administrator" : "Scholarship Desk", actorRole: role, remark: app.latestRemark, at: now });
    appendAudit(dataset, role, role === "hod" ? "HOD" : role === "admin" ? "Administrator" : "Scholarship Desk", `application.${nextStatus.toLowerCase().replace(/\s+/g, "_")}`, app.id, app.latestRemark);
    return json({ application: app, allowedNextStatuses: ALLOWED_TRANSITIONS[app.status] });
  }

  // Reports summary & Audit log (REP-01–14, AUD-01–02).
  if (path === "/api/admin/reports/summary") {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "verifier" && role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
    const byStatus: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    let missingDocumentApplications = 0;
    for (const app of dataset.applications.values()) {
      byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;
      const student = dataset.students.get(app.erpStudentId)!;
      byCategory[student.category] = (byCategory[student.category] ?? 0) + 1;
      if (docSummary(dataset.documents.get(app.erpStudentId) ?? []).missingCount > 0) missingDocumentApplications++;
    }
    return json({
      source: dataset.source,
      totalApplications: dataset.applications.size,
      byStatus,
      byCategory,
      missingDocumentApplications,
    });
  }

  if (path === "/api/admin/audit") {
    if (method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (role !== "hod" && role !== "admin") return json({ error: "Access denied" }, 403);
    return json({ source: dataset.source, entries: dataset.auditLog });
  }

  return null;
}
