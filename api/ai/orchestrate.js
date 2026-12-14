import { handleAiAssistantRequest } from '../ai-assistant-server.js';
import { handleExtractInvoiceRequest } from './_extract-invoice.js';
import handleAttendanceExtraHoursNotify from './_attendance-extra-hours-notify.js';
import {
  verifyStaffOrAdminRequest,
  enforceRateLimit,
  applyRateLimitHeaders,
  setStrictCorsHeaders,
  getClientIp,
} from '../_lib/aiSecurity.js';

async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export async function handleOrchestrateHttp(req, res, { supabaseClient = null } = {}) {
  if (req?.query?.__action === 'extract-invoice' || String(req?.url || '').includes('extract-invoice')) {
    return handleExtractInvoiceRequest(req, res, { supabaseClient });
  }
  if (
    req?.query?.__action === 'attendance-extra-hours-notify' ||
    String(req?.url || '').includes('attendance-extra-hours-notify')
  ) {
    return handleAttendanceExtraHoursNotify(req, res);
  }
  setStrictCorsHeaders(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 200;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, error: 'Method not allowed' }));
    return;
  }

  try {
    const body = await parseBody(req);
    const auth = await verifyStaffOrAdminRequest(req, {
      supabaseClient,
      allowedRoles: ['admin', 'manager', 'superadmin', 'owner', 'administrator'],
      allowPosStaffJwt: true,
      requiredBranchId: body?.branchId || body?.branch_id || null,
      requiredConceptId: body?.conceptId || body?.concept_id || null,
    });
    if (!auth.ok) {
      res.statusCode = auth.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: auth.error }));
      return;
    }

    const rl = enforceRateLimit(`ai_orchestrate:${auth.actor.id}:${getClientIp(req)}`, {
      maxRequests: 30,
      windowMs: 60_000,
    });
    applyRateLimitHeaders(res, rl);
    if (!rl.allowed) {
      res.statusCode = 429;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: 'Rate limit exceeded for AI orchestrator.' }));
      return;
    }

    const result = await handleAiAssistantRequest(body);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: true, data: result }));
  } catch (err) {
    console.error('AI Orchestrator Error:', err?.message || err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, error: 'Server-side AI orchestration error' }));
  }
}

export default async function handler(req, res) {
  return handleOrchestrateHttp(req, res);
}
