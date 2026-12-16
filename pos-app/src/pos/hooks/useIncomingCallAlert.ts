import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../api/supabase';

export interface IncomingCallCustomerSnapshot {
  found: boolean;
  source?: string | null;
  customer_id?: string | null;
  name?: string | null;
  phone: string;
  delivery_address?: string | null;
  address_id?: string | null;
  loyalty_active: boolean;
  loyalty_points: number;
  loyalty_tier?: string | null;
}

export interface IncomingCallEvent {
  id: string;
  event_id: string;
  device_id: string;
  restaurant_id: string;
  branch_id: string;
  allowed_concept_ids: string[];
  pos_terminal_id: string;
  phone_e164: string;
  caller_name_hint?: string | null;
  call_source: 'PHONE' | 'WHATSAPP' | 'WHATSAPP_BUSINESS';
  detected_at: string;
  expires_at: string;
  status: 'PENDING' | 'DISMISSED' | 'ORDER_STARTED' | 'EXPIRED';
  matched_customer_id?: string | null;
  customer_snapshot?: IncomingCallCustomerSnapshot | null;
}

interface UseIncomingCallAlertOptions {
  branchId?: string | null;
  terminalId?: string | null;
  activeConceptId?: string | null;
  userId?: string | null;
  enabled?: boolean;
}

const POLL_INTERVAL_MS = 4000;

function matchesConceptScope(ev: IncomingCallEvent | null | undefined, activeConceptId?: string | null): boolean {
  if (!ev || !activeConceptId) return false;
  return Array.isArray(ev.allowed_concept_ids) && ev.allowed_concept_ids.includes(activeConceptId);
}

export function useIncomingCallAlert({
  branchId,
  terminalId,
  activeConceptId,
  userId,
  enabled = true,
}: UseIncomingCallAlertOptions) {
  const [queue, setQueue] = useState<IncomingCallEvent[]>([]);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const dismissedIdsRef = useRef<Set<string>>(new Set());

  const playSoftRingChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Audio playback blocked or unavailable
    }
  }, []);

  const ingestEvents = useCallback(
    (incoming: IncomingCallEvent[], playChimeOnNew: boolean) => {
      const nowMs = Date.now();
      const valid = incoming.filter(
        (ev) =>
          ev &&
          ev.status === 'PENDING' &&
          ev.branch_id === branchId &&
          ev.pos_terminal_id === terminalId &&
          matchesConceptScope(ev, activeConceptId) &&
          !dismissedIdsRef.current.has(ev.id) &&
          new Date(ev.expires_at).getTime() > nowMs
      );

      let addedNew = false;
      setQueue((prev) => {
        const byEventId = new Map<string, IncomingCallEvent>();
        for (const item of prev) {
          if (
            matchesConceptScope(item, activeConceptId) &&
            new Date(item.expires_at).getTime() > nowMs &&
            !dismissedIdsRef.current.has(item.id)
          ) {
            byEventId.set(item.event_id, item);
          }
        }
        for (const ev of valid) {
          if (!seenEventIdsRef.current.has(ev.event_id)) {
            seenEventIdsRef.current.add(ev.event_id);
            addedNew = true;
          }
          byEventId.set(ev.event_id, ev);
        }
        return Array.from(byEventId.values()).sort(
          (a, b) => new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime()
        );
      });

      if (addedNew && playChimeOnNew) {
        playSoftRingChime();
      }
    },
    [branchId, terminalId, activeConceptId, playSoftRingChime]
  );

  // Immediately clear any queued calls that do not belong to the newly active concept
  useEffect(() => {
    setQueue((prev) => prev.filter((ev) => matchesConceptScope(ev, activeConceptId)));
  }, [activeConceptId]);

  // Expire stale events locally every second
  useEffect(() => {
    if (queue.length === 0) return;
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      setQueue((prev) => prev.filter((ev) => new Date(ev.expires_at).getTime() > nowMs));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [queue.length]);

  // Supabase Realtime + backup polling (resilient across network interruptions)
  useEffect(() => {
    if (!enabled || !branchId || !terminalId || !activeConceptId) return;
    let cancelled = false;

    const fetchPending = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const url = `/api/flow-connect/pos/pending?branch_id=${encodeURIComponent(
          branchId
        )}&terminal_id=${encodeURIComponent(terminalId)}&concept_id=${encodeURIComponent(
          activeConceptId
        )}`;
        const resp = await fetch(url);
        if (!resp.ok) return;
        const data = await resp.json();
        if (!cancelled && data?.ok && Array.isArray(data.events)) {
          ingestEvents(data.events, true);
        }
      } catch {
        // Network interruption — will automatically retry on next poll or online event
      }
    };

    fetchPending();

    const channel = supabase
      .channel(`flow-connect-calls-${branchId}-${terminalId}-${activeConceptId}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'flow_connect_call_events',
        },
        (payload) => {
          const row = payload.new as IncomingCallEvent;
          if (
            row &&
            row.branch_id === branchId &&
            row.pos_terminal_id === terminalId &&
            matchesConceptScope(row, activeConceptId)
          ) {
            ingestEvents([row], true);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'flow_connect_call_events',
        },
        (payload) => {
          const row = payload.new as IncomingCallEvent;
          if (!row) return;
          if (row.status !== 'PENDING') {
            dismissedIdsRef.current.add(row.id);
            setQueue((prev) => prev.filter((item) => item.id !== row.id));
          }
        }
      )
      .subscribe();

    const pollId = window.setInterval(fetchPending, POLL_INTERVAL_MS);
    const onOnline = () => fetchPending();
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      window.removeEventListener('online', onOnline);
      supabase.removeChannel(channel);
    };
  }, [enabled, branchId, terminalId, activeConceptId, ingestEvents]);

  const sendEventAction = useCallback(
    async (eventRowId: string, action: 'DISMISSED' | 'ORDER_STARTED') => {
      dismissedIdsRef.current.add(eventRowId);
      setQueue((prev) => prev.filter((ev) => ev.id !== eventRowId));
      if (!branchId || !terminalId) return;
      try {
        await fetch(`/api/flow-connect/pos/events/${encodeURIComponent(eventRowId)}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            branch_id: branchId,
            terminal_id: terminalId,
            user_id: userId || undefined,
          }),
        });
      } catch {
        // Non-blocking
      }
    },
    [branchId, terminalId, userId]
  );

  const dismissCurrent = useCallback(() => {
    const current = queue[0];
    if (current) {
      sendEventAction(current.id, 'DISMISSED');
    }
  }, [queue, sendEventAction]);

  const markOrderStarted = useCallback(
    (eventRowId: string) => {
      sendEventAction(eventRowId, 'ORDER_STARTED');
    },
    [sendEventAction]
  );

  const createCustomerExplicit = useCallback(
    async (payload: {
      restaurantId?: string;
      conceptId: string;
      phone: string;
      name: string;
      deliveryAddress?: string;
    }) => {
      const resp = await fetch('/api/flow-connect/pos/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurant_id: payload.restaurantId,
          concept_id: payload.conceptId,
          phone: payload.phone,
          name: payload.name,
          delivery_address: payload.deliveryAddress || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || 'Failed to create customer');
      }
      return data.customer as {
        customer_id: string;
        name: string;
        phone: string;
        delivery_address?: string | null;
        address_id?: string | null;
        loyalty_points: number;
        loyalty_tier?: string | null;
      };
    },
    []
  );

  const linkOrderToCustomer = useCallback(
    async (posOrderId: number | string, customerId: string, addressId?: string | null) => {
      const numericId = Number(posOrderId);
      if (!Number.isFinite(numericId) || numericId <= 0 || !customerId) return;
      try {
        await fetch('/api/flow-connect/pos/orders/link-customer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pos_order_id: numericId,
            customer_id: customerId,
            branch_id: branchId || undefined,
            address_id: addressId || undefined,
          }),
        });
      } catch {
        // Non-blocking loyalty readiness link
      }
    },
    [branchId]
  );

  return {
    currentCall: queue[0] || null,
    pendingCount: queue.length,
    dismissCurrent,
    markOrderStarted,
    createCustomerExplicit,
    linkOrderToCustomer,
  };
}
