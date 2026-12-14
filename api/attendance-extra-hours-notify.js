import { createClient } from '@supabase/supabase-js';

const AUTHORITATIVE_URL = 'https://ilrlychrraagugntqdfr.supabase.co';
const AUTHORITATIVE_ANON_KEY = 'sb_publishable_kOFvZiJuLPN9uliL649IHg_Z-CESFMg';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || AUTHORITATIVE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  AUTHORITATIVE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

function isValidExpoToken(token) {
  const str = String(token || '').trim();
  return str.startsWith('ExponentPushToken[') || str.startsWith('ExpoPushToken[');
}

async function sendExpoPushMessages(messages) {
  if (!messages.length) return { sent: 0, errors: [] };
  const chunks = [];
  for (let i = 0; i < messages.length; i += 100) {
    chunks.push(messages.slice(i, i + 100));
  }

  let sent = 0;
  const errors = [];
  for (const chunk of chunks) {
    try {
      const resp = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(chunk)
      });
      if (resp.ok) {
        sent += chunk.length;
      } else {
        const text = await resp.text();
        errors.push(`Expo HTTP ${resp.status}: ${text.slice(0, 200)}`);
      }
    } catch (err) {
      errors.push(err?.message || 'Expo push request failed');
    }
  }
  return { sent, errors };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const {
      mode = 'extra_hours_alert', // 'extra_hours_alert' | 'extra_hours_reviewed'
      restaurant_id,
      attendance_id,
      employee_id,
      employee_name,
      branch,
      shift_date,
      extra_hours_before = 0,
      extra_hours_after = 0,
      extra_hours_total = 0,
      approved_extra_hours = 0,
      extra_hours_status = 'pending',
      reviewer_name
    } = req.body || {};

    const empDisplayName = employee_name || 'Employee';

    if (mode === 'extra_hours_reviewed') {
      // Notify the employee on their Mobile App about approved/rejected extra hours
      let tokenQuery = supabase
        .from('user_push_tokens')
        .select('user_name, push_token');
      if (restaurant_id) tokenQuery = tokenQuery.eq('restaurant_id', restaurant_id);

      const { data: allTokens } = await tokenQuery;
      const targetNameLower = empDisplayName.trim().toLowerCase();
      const matchedTokens = [...new Set(
        (allTokens || [])
          .filter((t) => String(t.user_name || '').trim().toLowerCase() === targetNameLower && isValidExpoToken(t.push_token))
          .map((t) => t.push_token)
      )];

      const statusLabel =
        extra_hours_status === 'approved'
          ? 'Approved'
          : extra_hours_status === 'partial'
          ? 'Partially Approved'
          : 'Rejected';

      const title = `⏱ Extra Hours ${statusLabel}`;
      const body =
        Number(approved_extra_hours) > 0
          ? `${Number(approved_extra_hours).toFixed(2)}h extra hours approved for ${shift_date || 'your shift'} by ${reviewer_name || 'Manager'}.`
          : `Your extra hours for ${shift_date || 'your shift'} were marked as ${statusLabel.toLowerCase()} by ${reviewer_name || 'Manager'}.`;

      const messages = matchedTokens.map((token) => ({
        to: token,
        sound: 'default',
        priority: 'high',
        title,
        body,
        data: {
          type: 'extra_hours_reviewed',
          attendance_id,
          employee_id,
          shift_date,
          approved_extra_hours: Number(approved_extra_hours),
          extra_hours_status
        }
      }));

      const pushResult = await sendExpoPushMessages(messages);
      return res.status(200).json({
        success: true,
        recipients: matchedTokens.length,
        sent: pushResult.sent,
        errors: pushResult.errors
      });
    }

    // Default mode: 'extra_hours_alert' -> Notify Admins & Managers on Mobile App
    let usersQuery = supabase
      .from('users')
      .select('id, name, role, branch, restaurant_id');
    if (restaurant_id) usersQuery = usersQuery.eq('restaurant_id', restaurant_id);

    const { data: users, error: usersErr } = await usersQuery;
    if (usersErr) {
      return res.status(500).json({ success: false, error: usersErr.message });
    }

    const adminRoles = new Set(['admin', 'manager', 'superadmin', 'general manager', 'branch manager', 'owner']);
    const branchLower = String(branch || '').trim().toLowerCase();

    const targetManagers = (users || []).filter((u) => {
      const roleLower = String(u.role || '').trim().toLowerCase();
      if (!adminRoles.has(roleLower)) return false;
      if (['admin', 'superadmin', 'owner'].includes(roleLower)) return true;
      const userBranch = String(u.branch || '').trim().toLowerCase();
      if (!userBranch || userBranch === 'all') return true;
      return branchLower ? userBranch.includes(branchLower) : true;
    });

    if (targetManagers.length === 0) {
      return res.status(200).json({ success: true, recipients: 0, sent: 0 });
    }

    let tokenQuery = supabase
      .from('user_push_tokens')
      .select('user_name, push_token');
    if (restaurant_id) tokenQuery = tokenQuery.eq('restaurant_id', restaurant_id);
    const { data: allTokens } = await tokenQuery;

    const managerNamesLower = new Set(targetManagers.map((m) => String(m.name || '').trim().toLowerCase()));
    const matchedTokens = [...new Set(
      (allTokens || [])
        .filter((t) => managerNamesLower.has(String(t.user_name || '').trim().toLowerCase()) && isValidExpoToken(t.push_token))
        .map((t) => t.push_token)
    )];

    const parts = [];
    if (Number(extra_hours_before) > 0) parts.push(`${Number(extra_hours_before).toFixed(2)}h before shift`);
    if (Number(extra_hours_after) > 0) parts.push(`${Number(extra_hours_after).toFixed(2)}h after shift`);
    const breakdownText = parts.length > 0 ? ` (${parts.join(' + ')})` : '';

    const title = `⏱ Extra Hours Alert: ${empDisplayName}`;
    const body = `${empDisplayName} logged ${Number(extra_hours_total).toFixed(2)}h extra${breakdownText} at ${branch || 'Branch'}. Open record to review.`;

    const messages = matchedTokens.map((token) => ({
      to: token,
      sound: 'default',
      priority: 'high',
      title,
      body,
      data: {
        type: 'extra_hours_alert',
        attendance_id,
        employee_id,
        employee_name: empDisplayName,
        branch,
        shift_date,
        extra_hours_before: Number(extra_hours_before),
        extra_hours_after: Number(extra_hours_after),
        extra_hours_total: Number(extra_hours_total)
      }
    }));

    const pushResult = await sendExpoPushMessages(messages);
    return res.status(200).json({
      success: true,
      managersMatched: targetManagers.length,
      recipients: matchedTokens.length,
      sent: pushResult.sent,
      errors: pushResult.errors
    });
  } catch (err) {
    console.error('[attendance-extra-hours-notify] error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Internal error' });
  }
}
