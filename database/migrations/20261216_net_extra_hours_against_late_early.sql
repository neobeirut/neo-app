-- ============================================================================
-- Migration: Net Extra Hours Against Late Arrival & Early Departure
-- Date: 2026-12-16
-- Purpose:
--   When an employee arrives late and stays past their scheduled end time
--   (e.g. scheduled 07:00-14:00, punched in 07:33, punched out 14:34),
--   deduct the late-arrival minutes from after-shift minutes before applying
--   the 15-minute grace threshold. Symmetrically, deduct early-departure
--   minutes from before-shift early arrival minutes.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.calculate_attendance_extra_hours()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tz TEXT := 'Asia/Beirut';
  v_grace_mins CONSTANT NUMERIC := 15;
  v_punch_in_local TIMESTAMP;
  v_shift_date DATE;
  v_sched RECORD;
  v_sched_start_ts TIMESTAMPTZ;
  v_sched_end_ts TIMESTAMPTZ;
  v_start_time TIME;
  v_end_time TIME;
  v_before_mins NUMERIC := 0;
  v_after_mins NUMERIC := 0;
  v_late_mins NUMERIC := 0;
  v_early_leave_mins NUMERIC := 0;
  v_net_before_mins NUMERIC := 0;
  v_net_after_mins NUMERIC := 0;
  v_worked_mins NUMERIC := 0;
  v_calc_before NUMERIC(6,2) := 0;
  v_calc_after NUMERIC(6,2) := 0;
  v_before_status TEXT;
  v_after_status TEXT;
  v_overall_status TEXT;
  v_punches_changed BOOLEAN := false;
BEGIN
  IF NEW.punch_in IS NULL THEN
    RETURN NEW;
  END IF;

  v_punches_changed := (TG_OP = 'INSERT')
    OR (NEW.punch_in IS DISTINCT FROM OLD.punch_in)
    OR (NEW.punch_out IS DISTINCT FROM OLD.punch_out);

  IF v_punches_changed THEN
    v_punch_in_local := NEW.punch_in AT TIME ZONE v_tz;
    v_shift_date := v_punch_in_local::DATE;

    SELECT start_time, end_time
    INTO v_sched
    FROM public.employee_schedules
    WHERE employee_id::TEXT = NEW.employee_id::TEXT
      AND date = v_shift_date
      AND assignment_type = 'shift'
      AND start_time IS NOT NULL
      AND end_time IS NOT NULL
      AND (NEW.restaurant_id IS NULL OR restaurant_id::TEXT = NEW.restaurant_id::TEXT)
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
      NEW.scheduled_start_time := v_sched.start_time;
      NEW.scheduled_end_time := v_sched.end_time;

      v_start_time := v_sched.start_time::TIME;
      v_end_time := v_sched.end_time::TIME;

      v_sched_start_ts := ((v_shift_date::TEXT || ' ' || v_sched.start_time)::TIMESTAMP AT TIME ZONE v_tz);
      IF v_end_time <= v_start_time THEN
        v_sched_end_ts := (((v_shift_date + INTERVAL '1 day')::DATE::TEXT || ' ' || v_sched.end_time)::TIMESTAMP AT TIME ZONE v_tz);
      ELSE
        v_sched_end_ts := ((v_shift_date::TEXT || ' ' || v_sched.end_time)::TIMESTAMP AT TIME ZONE v_tz);
      END IF;

      v_before_mins := EXTRACT(EPOCH FROM (v_sched_start_ts - NEW.punch_in)) / 60.0;
      v_late_mins := GREATEST(0, -v_before_mins);

      IF NEW.punch_out IS NOT NULL THEN
        v_after_mins := EXTRACT(EPOCH FROM (NEW.punch_out - v_sched_end_ts)) / 60.0;
        v_early_leave_mins := GREATEST(0, -v_after_mins);
      ELSE
        v_after_mins := 0;
        v_early_leave_mins := 0;
      END IF;

      v_net_before_mins := GREATEST(0, v_before_mins - v_early_leave_mins);
      IF v_net_before_mins >= v_grace_mins THEN
        v_calc_before := ROUND((v_net_before_mins / 60.0)::NUMERIC, 2);
      ELSE
        v_calc_before := 0;
      END IF;

      IF NEW.punch_out IS NOT NULL THEN
        v_net_after_mins := GREATEST(0, v_after_mins - v_late_mins);
        IF v_net_after_mins >= v_grace_mins THEN
          v_calc_after := ROUND((v_net_after_mins / 60.0)::NUMERIC, 2);
        ELSE
          v_calc_after := 0;
        END IF;
      ELSE
        v_calc_after := 0;
      END IF;
    ELSE
      NEW.scheduled_start_time := NULL;
      NEW.scheduled_end_time := NULL;
      v_calc_before := 0;
      IF NEW.punch_out IS NOT NULL AND NEW.punch_out > NEW.punch_in THEN
        v_worked_mins := EXTRACT(EPOCH FROM (NEW.punch_out - NEW.punch_in)) / 60.0;
        IF v_worked_mins >= v_grace_mins THEN
          v_calc_after := ROUND((v_worked_mins / 60.0)::NUMERIC, 2);
        END IF;
      END IF;
    END IF;

    NEW.extra_hours_before := v_calc_before;
    NEW.extra_hours_after := v_calc_after;
    NEW.extra_hours_total := ROUND((v_calc_before + v_calc_after)::NUMERIC, 2);

    IF v_calc_before > 0 THEN
      IF COALESCE(NEW.extra_hours_before_status, 'none') = 'none' THEN
        NEW.extra_hours_before_status := 'pending';
      END IF;
    ELSE
      NEW.extra_hours_before_status := 'none';
      NEW.approved_extra_hours_before := 0;
    END IF;

    IF v_calc_after > 0 THEN
      IF COALESCE(NEW.extra_hours_after_status, 'none') = 'none' THEN
        NEW.extra_hours_after_status := 'pending';
      END IF;
    ELSE
      NEW.extra_hours_after_status := 'none';
      NEW.approved_extra_hours_after := 0;
    END IF;
  END IF;

  v_before_status := COALESCE(NEW.extra_hours_before_status, 'none');
  v_after_status := COALESCE(NEW.extra_hours_after_status, 'none');

  IF v_before_status <> 'approved' THEN
    NEW.approved_extra_hours_before := 0;
  END IF;
  IF v_after_status <> 'approved' THEN
    NEW.approved_extra_hours_after := 0;
  END IF;

  NEW.approved_extra_hours := ROUND(
    (COALESCE(NEW.approved_extra_hours_before, 0) + COALESCE(NEW.approved_extra_hours_after, 0))::NUMERIC,
    2
  );

  IF COALESCE(NEW.extra_hours_total, 0) <= 0 THEN
    v_overall_status := 'none';
  ELSIF (v_before_status = 'pending' OR v_after_status = 'pending') THEN
    IF (v_before_status = 'approved' OR v_after_status = 'approved') THEN
      v_overall_status := 'partial';
    ELSE
      v_overall_status := 'pending';
    END IF;
  ELSIF (v_before_status IN ('approved', 'none') AND v_after_status IN ('approved', 'none')
         AND (v_before_status = 'approved' OR v_after_status = 'approved')) THEN
    v_overall_status := 'approved';
  ELSIF (v_before_status IN ('rejected', 'none') AND v_after_status IN ('rejected', 'none')
         AND (v_before_status = 'rejected' OR v_after_status = 'rejected')) THEN
    v_overall_status := 'rejected';
  ELSE
    v_overall_status := 'partial';
  END IF;

  NEW.extra_hours_status := v_overall_status;

  RETURN NEW;
END;
$$;

-- Backfill pending scheduled attendance rows so late arrival / early departure are netted immediately
WITH calc AS (
  SELECT
    ea.id,
    CASE
      WHEN GREATEST(0,
        (EXTRACT(EPOCH FROM (sched_start_ts - ea.punch_in)) / 60.0)
        - GREATEST(0, -(EXTRACT(EPOCH FROM (ea.punch_out - sched_end_ts)) / 60.0))
      ) >= 15
      THEN ROUND((GREATEST(0,
        (EXTRACT(EPOCH FROM (sched_start_ts - ea.punch_in)) / 60.0)
        - GREATEST(0, -(EXTRACT(EPOCH FROM (ea.punch_out - sched_end_ts)) / 60.0))
      ) / 60.0)::NUMERIC, 2)
      ELSE 0::NUMERIC(6,2)
    END AS new_before,
    CASE
      WHEN GREATEST(0,
        (EXTRACT(EPOCH FROM (ea.punch_out - sched_end_ts)) / 60.0)
        - GREATEST(0, -(EXTRACT(EPOCH FROM (sched_start_ts - ea.punch_in)) / 60.0))
      ) >= 15
      THEN ROUND((GREATEST(0,
        (EXTRACT(EPOCH FROM (ea.punch_out - sched_end_ts)) / 60.0)
        - GREATEST(0, -(EXTRACT(EPOCH FROM (sched_start_ts - ea.punch_in)) / 60.0))
      ) / 60.0)::NUMERIC, 2)
      ELSE 0::NUMERIC(6,2)
    END AS new_after
  FROM public.employee_attendance ea
  CROSS JOIN LATERAL (
    SELECT
      ((ea.punch_in AT TIME ZONE 'Asia/Beirut')::DATE::TEXT || ' ' || ea.scheduled_start_time)::TIMESTAMP AT TIME ZONE 'Asia/Beirut' AS sched_start_ts,
      CASE
        WHEN ea.scheduled_end_time::TIME <= ea.scheduled_start_time::TIME
        THEN ((((ea.punch_in AT TIME ZONE 'Asia/Beirut')::DATE + INTERVAL '1 day')::DATE::TEXT || ' ' || ea.scheduled_end_time)::TIMESTAMP AT TIME ZONE 'Asia/Beirut')
        ELSE (((ea.punch_in AT TIME ZONE 'Asia/Beirut')::DATE::TEXT || ' ' || ea.scheduled_end_time)::TIMESTAMP AT TIME ZONE 'Asia/Beirut')
      END AS sched_end_ts
  ) ts
  WHERE ea.punch_in IS NOT NULL
    AND ea.punch_out IS NOT NULL
    AND ea.scheduled_start_time IS NOT NULL
    AND ea.scheduled_end_time IS NOT NULL
    AND COALESCE(ea.extra_hours_status, 'none') = 'pending'
)
UPDATE public.employee_attendance ea
SET
  extra_hours_before = c.new_before,
  extra_hours_after = c.new_after,
  extra_hours_total = ROUND((c.new_before + c.new_after)::NUMERIC, 2),
  extra_hours_before_status = CASE WHEN c.new_before > 0 THEN 'pending' ELSE 'none' END,
  extra_hours_after_status = CASE WHEN c.new_after > 0 THEN 'pending' ELSE 'none' END,
  approved_extra_hours_before = CASE WHEN c.new_before > 0 THEN ea.approved_extra_hours_before ELSE 0 END,
  approved_extra_hours_after = CASE WHEN c.new_after > 0 THEN ea.approved_extra_hours_after ELSE 0 END
FROM calc c
WHERE ea.id = c.id
  AND (
    COALESCE(ea.extra_hours_before, 0) IS DISTINCT FROM c.new_before
    OR COALESCE(ea.extra_hours_after, 0) IS DISTINCT FROM c.new_after
  );
