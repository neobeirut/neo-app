/**
 * FLOW Local Store Hub Client
 *
 * Connects the POS / Waiter / KDS frontend to the on-premise Local Store Hub
 * running on port 9191 (printer-server/print-server.js + local-hub.js), and
 * provides durable localStorage fallback caches for single-terminal offline use.
 */

export interface LocalHubStatus {
  ok: boolean;
  hub_version?: string;
  branch_id?: string;
  branch_name?: string;
  cloud_online: boolean;
  cloud_last_reachable_at?: string | null;
  cloud_last_error?: string | null;
  snapshot_updated_at?: string | null;
  cached_printers_count: number;
  cached_routes_count: number;
  cached_users_count: number;
  active_lan_orders: number;
  active_lan_kds_fires: number;
  pending_cloud_sync_count: number;
  last_cloud_reconcile_at?: string | null;
  pos_hosted_locally?: boolean;
}

const OFFLINE_CACHE_PREFIX = 'flow_pos_offline_cache_v1_';

export function saveOfflineCache<T>(key: string, data: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      `${OFFLINE_CACHE_PREFIX}${key}`,
      JSON.stringify({ savedAt: new Date().toISOString(), data })
    );
  } catch (err) {
    console.warn(`[OfflineCache] Could not save ${key}:`, err);
  }
}

export function loadOfflineCache<T>(key: string): { savedAt: string; data: T } | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.data !== undefined) return parsed;
  } catch {}
  return null;
}

export function getLocalHubBaseUrl(): string | null {
  if (typeof window === 'undefined') return null;

  const proto = window.location.protocol;
  const host = window.location.hostname;
  const port = window.location.port;

  // 1. If POS is being served directly by the Local Store Hub (http://<LAN-IP>:9191/pos)
  if (proto === 'http:' && port === '9191') {
    return window.location.origin;
  }

  const storedIp = (window.localStorage.getItem('flow_pos_print_server_ip') || '').trim();
  const storedPort = (window.localStorage.getItem('flow_pos_print_server_port') || '9191').trim() || '9191';

  const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '::1';

  // 2. If running on HTTPS, browsers block plain HTTP to LAN IPs (mixed content),
  //    except localhost / 127.0.0.1 which are treated as potentially trustworthy.
  if (proto === 'https:') {
    if (storedIp && isLocalHost(storedIp)) {
      return `http://${storedIp}:${storedPort}`;
    }
    if (isLocalHost(host)) {
      return `http://127.0.0.1:${storedPort}`;
    }
    return null;
  }

  // 3. Running on HTTP (local dev or LAN HTTP)
  const targetIp = storedIp || (isLocalHost(host) ? '127.0.0.1' : host);
  if (!targetIp) return null;
  return `http://${targetIp}:${storedPort}`;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 2000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHubStatus(): Promise<LocalHubStatus | null> {
  const base = getLocalHubBaseUrl();
  if (!base) return null;
  try {
    const res = await fetchWithTimeout(`${base}/hub/status`, { method: 'GET' }, 1800);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchHubSnapshot(conceptId?: string | null): Promise<any | null> {
  const base = getLocalHubBaseUrl();
  if (!base) return null;
  try {
    const qs = conceptId ? `?concept_id=${encodeURIComponent(conceptId)}` : '';
    const res = await fetchWithTimeout(`${base}/hub/snapshot${qs}`, { method: 'GET' }, 2500);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function pushCatalogSnapshotToHub(params: {
  conceptId?: string | null;
  catalog?: any;
  screensKey?: string;
  screens?: any;
}): Promise<boolean> {
  const base = getLocalHubBaseUrl();
  if (!base) return false;
  try {
    const res = await fetchWithTimeout(
      `${base}/hub/snapshot/catalog`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conceptId: params.conceptId || 'default',
          catalog: params.catalog,
          screensKey: params.screensKey,
          screens: params.screens
        })
      },
      2500
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchHubOrders(): Promise<any[]> {
  const base = getLocalHubBaseUrl();
  if (!base) return [];
  try {
    const res = await fetchWithTimeout(`${base}/hub/orders`, { method: 'GET' }, 2000);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.orders) ? data.orders : [];
  } catch {
    return [];
  }
}

export async function pushOrderToHub(orderPayload: any): Promise<{ ok: boolean; order?: any }> {
  const base = getLocalHubBaseUrl();
  if (!base) return { ok: false };
  try {
    const res = await fetchWithTimeout(
      `${base}/hub/orders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload)
      },
      2500
    );
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

export async function fetchHubKdsFires(stationKey?: string): Promise<any[]> {
  const base = getLocalHubBaseUrl();
  if (!base) return [];
  try {
    const qs = stationKey ? `?station=${encodeURIComponent(stationKey)}` : '';
    const res = await fetchWithTimeout(`${base}/hub/kds${qs}`, { method: 'GET' }, 2000);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.fires) ? data.fires : [];
  } catch {
    return [];
  }
}

export async function pushKdsFireToHub(firePayload: any): Promise<boolean> {
  const base = getLocalHubBaseUrl();
  if (!base) return false;
  try {
    const res = await fetchWithTimeout(
      `${base}/hub/kds`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(firePayload)
      },
      2000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function updateHubKdsStatus(
  fireId: string | number,
  status: string,
  itemId?: string | number
): Promise<boolean> {
  const base = getLocalHubBaseUrl();
  if (!base) return false;
  try {
    const res = await fetchWithTimeout(
      `${base}/hub/kds/status`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fireId, status, itemId })
      },
      2000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function triggerHubSyncNow(): Promise<any | null> {
  const base = getLocalHubBaseUrl();
  if (!base) return null;
  try {
    const res = await fetchWithTimeout(`${base}/hub/sync-now`, { method: 'POST' }, 8000);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
