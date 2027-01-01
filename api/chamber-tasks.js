const crypto = require("crypto");
const { applyRateLimit } = require("./_lib/rate-limit");
const { requireChamberRole, assertTenantAccess, normalizeRole } = require("./_lib/auth");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const { createAuditEntry } = require("./_lib/case-schema");
const { logEvent, safePublicError } = require("./_lib/logger");

const store = createStorageAdapter();

const TASK_STATUSES = new Set(["todo", "in_progress", "done"]);
const TASK_CATEGORIES = new Set([
  "draft_reply",
  "collect_certified_copy",
  "verify_statute",
  "serve_notice",
  "file_petition",
  "other"
]);

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "chamber_tasks"))) return;

  const session = requireChamberRole(req, res);
  if (!session) return;

  // GET /api/chamber-tasks (Strictly tenant-scoped to session.chamberId)
  if (req.method === "GET") {
    try {
      const q = req.query || {};
      const tasks = await store.listChamberTasks({
        chamberId: session.chamberId,
        caseId: String(q.caseId || "").trim(),
        status: TASK_STATUSES.has(q.status) ? q.status : "",
        assigneeRole: normalizeRole(q.assigneeRole) || ""
      });
      return res.status(200).json({ chamberId: session.chamberId, tasks });
    } catch (err) {
      logEvent("error", "chamber_tasks_read_error", { route: "/api/chamber-tasks", chamberId: session.chamberId, errorCode: "TASKS_READ_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Failed to load chamber tasks."), code: "TASKS_READ_ERROR" });
    }
  }

  // POST /api/chamber-tasks
  if (req.method === "POST") {
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const title = String(body?.title || "").trim().slice(0, 180);
    if (title.length < 3) {
      return res.status(400).json({ error: "Task title (minimum 3 characters) is required.", code: "VALIDATION_ERROR" });
    }

    const caseId = body?.caseId ? String(body.caseId).trim() : null;
    if (caseId) {
      const linkedCase = await store.getCaseById(caseId);
      if (!linkedCase) return res.status(404).json({ error: "Linked case not found.", code: "CASE_NOT_FOUND" });
      if (!assertTenantAccess(linkedCase.chamberId, session, res)) return;
      if (linkedCase.consentGiven !== true) {
        return res.status(403).json({ error: "Cannot link task to non-consented case.", code: "CONSENT_REQUIRED" });
      }
    }

    const assigneeRole = normalizeRole(body?.assigneeRole) || "chamber_clerk";
    const category = TASK_CATEGORIES.has(body?.category) ? body.category : "other";
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.dueDate || "")) ? String(body.dueDate) : null;
    const now = new Date().toISOString();

    const taskRecord = {
      taskId: `TSK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      chamberId: session.chamberId,
      caseId,
      title,
      category,
      assigneeRole,
      assigneeEmail: String(body?.assigneeEmail || "").trim().toLowerCase().slice(0, 120) || null,
      dueDate,
      status: "todo",
      notes: String(body?.notes || "").trim().slice(0, 400),
      createdBy: session.email,
      createdRole: session.role,
      createdAt: now,
      updatedAt: now
    };

    try {
      const created = await store.createChamberTask(taskRecord);
      if (caseId) {
        await store.updateCase(caseId, (c) => ({
          ...c,
          updatedAt: now,
          auditLog: [
            ...(c.auditLog || []),
            createAuditEntry({
              actor: session.email,
              actorRole: session.role,
              action: "CHAMBER_TASK_CREATED",
              details: `Task ${created.taskId} ('${created.title}') assigned to ${created.assigneeRole}.`,
              consentTokenSnapshot: c.consentToken
            })
          ]
        }));
      }
      return res.status(201).json({ task: created });
    } catch (err) {
      logEvent("error", "chamber_tasks_create_error", { route: "/api/chamber-tasks", chamberId: session.chamberId, errorCode: "TASKS_CREATE_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Failed to create task."), code: "TASKS_CREATE_ERROR" });
    }
  }

  // PATCH /api/chamber-tasks
  if (req.method === "PATCH") {
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const taskId = String(body?.taskId || "").trim();
    if (!taskId) return res.status(400).json({ error: "taskId is required.", code: "VALIDATION_ERROR" });

    const nextStatus = body?.status !== undefined ? String(body.status).trim() : null;
    if (nextStatus !== null && !TASK_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: "status must be todo, in_progress, or done.", code: "VALIDATION_ERROR" });
    }

    try {
      const now = new Date().toISOString();
      const updated = await store.updateChamberTask(session.chamberId, taskId, (existing) => ({
        ...existing,
        status: nextStatus || existing.status,
        assigneeRole: body?.assigneeRole ? (normalizeRole(body.assigneeRole) || existing.assigneeRole) : existing.assigneeRole,
        assigneeEmail: body?.assigneeEmail !== undefined ? (String(body.assigneeEmail || "").trim().toLowerCase() || null) : existing.assigneeEmail,
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(body?.dueDate || "")) ? String(body.dueDate) : existing.dueDate,
        notes: body?.notes !== undefined ? String(body.notes || "").trim().slice(0, 400) : existing.notes,
        updatedAt: now
      }));

      if (!updated) {
        return res.status(404).json({ error: "Task not found in your chamber.", code: "TASK_NOT_FOUND" });
      }

      if (updated.caseId) {
        await store.updateCase(updated.caseId, (c) => ({
          ...c,
          updatedAt: now,
          auditLog: [
            ...(c.auditLog || []),
            createAuditEntry({
              actor: session.email,
              actorRole: session.role,
              action: "CHAMBER_TASK_UPDATED",
              details: `Task ${updated.taskId} updated to status '${updated.status}'.`,
              consentTokenSnapshot: c.consentToken
            })
          ]
        }));
      }

      return res.status(200).json({ task: updated });
    } catch (err) {
      logEvent("error", "chamber_tasks_update_error", { route: "/api/chamber-tasks", chamberId: session.chamberId, errorCode: "TASKS_UPDATE_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Failed to update task."), code: "TASKS_UPDATE_ERROR" });
    }
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};