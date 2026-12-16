import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../api/supabase';

export interface IncomingAppOrderAlert {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone?: string | null;
  orderType: string;
  totalAmount: number;
  itemsCount: number;
  isScheduled?: boolean;
  scheduledTimeDisplay?: string | null;
  createdAt: string;
}

interface UseIncomingAppOrderAlertOptions {
  restaurantId?: string | null;
  branchId?: string | number | null;
  flowBranchId?: string | null;
  enabled?: boolean;
  pollIntervalMs?: number;
}

function isAppPlacedOrder(row: any): boolean {
  if (!row) return false;
  const term = String(row.terminal_id || '').trim().toUpperCase();
  const source = String(row.order_source || '').trim().toLowerCase();
  const status = String(row.status || '').trim().toLowerCase();

  // Exclude cancelled/voided/completed orders
  if (['cancelled', 'canceled', 'rejected', 'void', 'voided', 'completed', 'paid', 'delivered', 'closed'].includes(status)) {
    return false;
  }

  if (term === 'NEO-MOBILE-APP' || term.includes('MOBILE-APP')) {
    return true;
  }

  if ((source === 'app' || source === 'mobile' || source === 'mobile_app') && (status === 'pending' || status === 'new')) {
    return true;
  }

  return false;
}

function mapRowToAlert(row: any): IncomingAppOrderAlert {
  const id = String(row.id);
  const shortNum = row.order_number
    ? String(row.order_number)
    : `#${id.slice(-6).toUpperCase()}`;

  return {
    id,
    orderNumber: shortNum,
    customerName: String(row.customer_name || 'App Customer'),
    customerPhone: row.customer_phone || null,
    orderType: String(row.order_type || 'pickup'),
    totalAmount: Number(row.total_amount || 0),
    itemsCount: Number(row.items_count || 0),
    isScheduled: Boolean(row.is_scheduled),
    scheduledTimeDisplay: row.scheduled_time_display || null,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function playAppOrderAlertChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const beep = (freq: number, startAt: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.35, ctx.currentTime + startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startAt + dur);
      osc.start(ctx.currentTime + startAt);
      osc.stop(ctx.currentTime + startAt + dur + 0.05);
    };
    beep(880, 0, 0.16);
    beep(1174.66, 0.2, 0.16);
    beep(1396.91, 0.4, 0.28);
  } catch {
    // Ignore autoplay policy restrictions
  }
}

export function useIncomingAppOrderAlert({
  restaurantId,
  branchId,
  flowBranchId,
  enabled = true,
  pollIntervalMs = 8000,
}: UseIncomingAppOrderAlertOptions) {
  const [alertQueue, setAlertQueue] = useState<IncomingAppOrderAlert[]>([]);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const isInitializedRef = useRef<boolean>(false);

  const allowedBranchIds = Array.from(
    new Set(
      [branchId ? String(branchId) : null, flowBranchId ? String(flowBranchId) : null].filter(
        Boolean
      )
    )
  ) as string[];
  const branchKey = allowedBranchIds.join('|');

  const matchesScope = useCallback(
    (row: any): boolean => {
      if (!row) return false;
      if (restaurantId && row.restaurant_id && String(row.restaurant_id) !== String(restaurantId)) {
        return false;
      }
      if (allowedBranchIds.length > 0 && row.branch_id) {
        if (!allowedBranchIds.includes(String(row.branch_id))) {
          return false;
        }
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [restaurantId, branchKey]
  );

  const enqueueIfNew = useCallback(
    (row: any) => {
      if (!row || !row.id) return;
      if (!matchesScope(row) || !isAppPlacedOrder(row)) return;

      const id = String(row.id);
      if (seenOrderIdsRef.current.has(id)) return;
      seenOrderIdsRef.current.add(id);

      const alertItem = mapRowToAlert(row);
      setAlertQueue((prev) => {
        if (prev.some((a) => a.id === id)) return prev;
        return [...prev, alertItem];
      });
      playAppOrderAlertChime();
      try {
        window.dispatchEvent(new CustomEvent('flow:order_created', { detail: { orderId: id, source: 'App' } }));
      } catch {
        // ignore
      }
    },
    [matchesScope]
  );

  useEffect(() => {
    if (!enabled || !restaurantId) return;

    let cancelled = false;
    isInitializedRef.current = false;
    seenOrderIdsRef.current = new Set();

    const queryRecentAppOrders = async () => {
      try {
        const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
        let query = supabase
          .from('pos_orders')
          .select('id, order_number, restaurant_id, branch_id, order_source, terminal_id, status, customer_name, customer_phone, order_type, total_amount, items_count, is_scheduled, scheduled_time_display, created_at')
          .eq('restaurant_id', restaurantId)
          .in('status', ['pending', 'new'])
          .gte('created_at', sinceIso)
          .order('created_at', { ascending: false })
          .limit(30);

        if (allowedBranchIds.length > 1) {
          query = query.in('branch_id', allowedBranchIds);
        } else if (allowedBranchIds.length === 1) {
          query = query.eq('branch_id', allowedBranchIds[0]);
        }

        const { data, error } = await query;
        if (cancelled || error || !Array.isArray(data)) return;

        const appOrders = data.filter(isAppPlacedOrder);
        if (!isInitializedRef.current) {
          // Seed existing pending APP orders on initial mount so page reload doesn't re-alert old orders
          appOrders.forEach((row) => seenOrderIdsRef.current.add(String(row.id)));
          isInitializedRef.current = true;
          return;
        }

        appOrders.forEach((row) => enqueueIfNew(row));
      } catch {
        // Ignore transient network errors; next poll/realtime event will catch up
      }
    };

    void queryRecentAppOrders();

    // Primary transport: Supabase Realtime INSERT subscription on pos_orders
    const channelName = `pos-app-order-alert-${restaurantId}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pos_orders' },
        (payload) => {
          if (cancelled) return;
          isInitializedRef.current = true;
          enqueueIfNew(payload.new);
        }
      )
      .subscribe();

    // Backup polling in case realtime drops on a tablet
    const timer = setInterval(() => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void queryRecentAppOrders();
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(timer);
      try {
        supabase.removeChannel(channel);
      } catch {
        // Safe cleanup
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, restaurantId, branchKey, pollIntervalMs, enqueueIfNew]);

  const dismissCurrent = useCallback(() => {
    setAlertQueue((prev) => prev.slice(1));
  }, []);

  const dismissAll = useCallback(() => {
    setAlertQueue([]);
  }, []);

  return {
    currentAlert: alertQueue[0] || null,
    pendingCount: alertQueue.length,
    dismissCurrent,
    dismissAll,
  };
}
