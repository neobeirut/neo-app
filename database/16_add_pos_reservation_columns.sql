-- 16_add_pos_reservation_columns.sql
-- Non-breaking POS integration columns for the shared `reservations` table.
-- Keeps full backward compatibility with the Admin Web App and Mobile App.

ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS branch_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS assigned_table_id UUID NULL REFERENCES public.pos_tables(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_table_code TEXT NULL,
  ADD COLUMN IF NOT EXISTS session_id UUID NULL REFERENCES public.pos_table_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'admin',
  ADD COLUMN IF NOT EXISTS created_by_staff_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS seated_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS seated_by TEXT NULL;

-- Ensure branch_id is TEXT (matching public.branches.id) in case it already existed as UUID
ALTER TABLE public.reservations
  ALTER COLUMN branch_id TYPE TEXT USING branch_id::text;

-- Backfill branch_id where branches.name matches reservations.branch (case-insensitive)
UPDATE public.reservations r
SET branch_id = b.id::text
FROM public.branches b
WHERE r.branch_id IS NULL
  AND r.branch IS NOT NULL
  AND LOWER(TRIM(r.branch)) = LOWER(TRIM(b.name))
  AND (
    r.restaurant_id IS NULL
    OR b.restaurant_id IS NULL
    OR r.restaurant_id::text = b.restaurant_id::text
  );

-- Performance indexes for POS floor-plan & date queries
CREATE INDEX IF NOT EXISTS idx_reservations_date_branch
  ON public.reservations (reservation_date, branch);

CREATE INDEX IF NOT EXISTS idx_reservations_branch_id_date
  ON public.reservations (branch_id, reservation_date);

CREATE INDEX IF NOT EXISTS idx_reservations_assigned_table_date
  ON public.reservations (assigned_table_id, reservation_date)
  WHERE assigned_table_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reservations_session_id
  ON public.reservations (session_id)
  WHERE session_id IS NOT NULL;
