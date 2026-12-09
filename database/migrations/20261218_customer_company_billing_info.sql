-- ============================================================================
-- CUSTOMER COMPANY INFO & CORPORATE RECEIPT BILLING
-- File: database/migrations/20261218_customer_company_billing_info.sql
--
-- Adds optional company details (company_name, company_mof, company_address)
-- to whatsapp_contacts and corporate receipt billing fields to pos_orders
-- so staff can choose whether an order/receipt is issued under Personal or
-- Company details.
-- ============================================================================

BEGIN;

-- 1. Add company details to customer directory (whatsapp_contacts)
ALTER TABLE public.whatsapp_contacts
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS company_mof TEXT,
  ADD COLUMN IF NOT EXISTS company_address TEXT;

CREATE INDEX IF NOT EXISTS idx_whatsapp_contacts_company_name
  ON public.whatsapp_contacts (company_name)
  WHERE company_name IS NOT NULL;

-- 2. Add corporate receipt billing fields to pos_orders
ALTER TABLE public.pos_orders
  ADD COLUMN IF NOT EXISTS billing_type TEXT DEFAULT 'personal',
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS company_mof TEXT,
  ADD COLUMN IF NOT EXISTS company_address TEXT;

-- Ensure billing_type only accepts 'personal' or 'company' (if constraint not yet present)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'pos_orders_billing_type_check'
  ) THEN
    ALTER TABLE public.pos_orders
      ADD CONSTRAINT pos_orders_billing_type_check
      CHECK (billing_type IS NULL OR billing_type IN ('personal', 'company'));
  END IF;
END $$;

COMMIT;
