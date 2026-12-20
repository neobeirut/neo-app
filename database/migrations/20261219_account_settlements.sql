-- ============================================================================
-- ACCOUNT SETTLEMENTS & ALLOCATIONS (Sales on Account Due Collection)
-- Strictly additive & idempotent.
-- Supports full or partial due payments collected at the POS terminal for both
-- Client Accounts and Staff Meals, with FIFO or specific-order allocation and
-- automatic Cash-In linking to shift_cash / daily_payments.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.account_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL,
  concept_id UUID,
  branch_id TEXT,
  branch_name TEXT,
  shift_id UUID,
  shift_label TEXT,
  settlement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  account_type TEXT NOT NULL DEFAULT 'client' CHECK (account_type IN ('client', 'staff_meal')),
  account_key TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  amount_usd NUMERIC(12, 2) NOT NULL CHECK (amount_usd > 0),
  payment_method TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'LBP')),
  tendered_amount NUMERIC(14, 2),
  exchange_rate NUMERIC(12, 2) DEFAULT 90000,
  reference_no TEXT,
  notes TEXT,
  allocation_mode TEXT NOT NULL DEFAULT 'fifo' CHECK (allocation_mode IN ('fifo', 'specific')),
  daily_payment_id TEXT,
  collected_by TEXT NOT NULL,
  collected_by_id TEXT,
  is_voided BOOLEAN NOT NULL DEFAULT false,
  voided_at TIMESTAMPTZ,
  voided_by TEXT,
  void_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_settlements_restaurant_date
  ON public.account_settlements (restaurant_id, settlement_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_settlements_account_key
  ON public.account_settlements (restaurant_id, account_type, account_key)
  WHERE is_voided = false;

CREATE INDEX IF NOT EXISTS idx_account_settlements_shift
  ON public.account_settlements (shift_id)
  WHERE is_voided = false;

CREATE TABLE IF NOT EXISTS public.account_settlement_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id UUID NOT NULL REFERENCES public.account_settlements(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  order_number TEXT,
  allocated_usd NUMERIC(12, 2) NOT NULL CHECK (allocated_usd > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_settlement_allocations_order
  ON public.account_settlement_allocations (order_id);

CREATE INDEX IF NOT EXISTS idx_account_settlement_allocations_settlement
  ON public.account_settlement_allocations (settlement_id);

ALTER TABLE public.account_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_settlement_allocations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'account_settlements'
      AND policyname = 'account_settlements_all'
  ) THEN
    CREATE POLICY account_settlements_all
      ON public.account_settlements
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'account_settlement_allocations'
      AND policyname = 'account_settlement_allocations_all'
  ) THEN
    CREATE POLICY account_settlement_allocations_all
      ON public.account_settlement_allocations
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_settlements TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_settlement_allocations TO anon, authenticated, service_role;
