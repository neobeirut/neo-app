-- ============================================================================
-- Migration: Extra Hours Tracking (Before & After Shift), Approval Workflow,
--            and Admin/Manager Mobile Push Notifications
-- Date: 2026-12-14
-- Rules:
--   - 15-minute grace period before shift start and after shift end
--   - Separate approval/rejection & editable approved hours for Before & After Shift
--   - Automatic PostgreSQL calculation on punch-in / punch-out (works for Mobile App & Web Admin)
--   - Automatic notification to Admin & Manager on Mobile App via Expo Push API (pg_net)
--     plus persistent notification log in attendance_extra_hours_notifications
-- ============================================================================

-- 1. Add Extra Hours & Approval columns to employee_attendance
ALTER TABLE public.employee_attendance
  ADD COLUMN IF NOT EXISTS scheduled_start_time TEXT,
  ADD COLUMN IF NOT EXISTS scheduled_end_time TEXT,
  ADD COLUMN IF NOT EXISTS extra_hours_before NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extra_hours_after NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extra_hours_total NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extra_hours_before_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS extra_hours_after_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS extra_hours_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS approved_extra_hours_before NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approved_extra_hours_after NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approved_extra_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extra_hours_reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS extra_hours_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS extra_hours_review_notes TEXT,
  ADD COLUMN IF NOT EXISTS extra_hours_notified_at TIMESTAMPTZ;

-- Add check constraints safely (drop first if re-running)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_extra_hours_before_status'
  ) THEN
    ALTER TABLE public.employee_attendance
      ADD CONSTRAINT chk_extra_hours_before_status
      CHECK (extra_hours_before_status IN ('none', 'pending', 'approved', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_extra_hours_after_status'
  ) THEN
    ALTER TABLE public.employee_attendance
      ADD CONSTRAINT chk_extra_hours_after_status
      CHECK (extra_hours_after_status IN ('none', 'pending', 'approved', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_extra_hours_status'
  ) THEN
    ALTER TABLE public.employee_attendance
      ADD CONSTRAINT chk_extra_hours_status
      CHECK (extra_hours_status IN ('none', 'pending', 'approved', 'partial', 'rejected'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_employee_attendance_extra_hours_status
  ON public.employee_attendance (restaurant_id, extra_hours_status)
  WHERE extra_hours_total > 0;

-- 2. Create Extra Hours Notification Log table (for Mobile App & Web Admin inbox + push tracking)
CREATE TABLE IF NOT EXISTS public.attendance_extra_hours_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id TEXT,
  attendance_id UUID REFERENCES public.employee_attendance(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL,
  employee_name TEXT,
  branch TEXT,
  shift_date DATE,
  extra_hours_before NUMERIC(6,2) NOT NULL DEFAULT 0,
  extra_hours_after NUMERIC(6,2) NOT NULL DEFAULT 0,
  extra_hours_total NUMERIC(6,2) NOT NULL DEFAULT 0,
  target_user_id UUID,
  target_user_name TEXT,
  recipient_role TEXT, -- 'Admin', 'Manager', or 'Employee'
  notification_type TEXT NOT NULL DEFAULT 'extra_hours_alert', -- 'extra_hours_alert' | 'extra_hours_reviewed'
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  push_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'sent' | 'no_token' | 'failed'
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extra_hours_notif_target
  ON public.attendance_extra_hours_notifications (target_user_name, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_extra_hours_notif_attendance
  ON public.attendance_extra_hours_notifications (attendance_id, created_at DESC);

-- 3. Trigger Function: Calculate Before & After Shift Extra Hours (15-min grace period)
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

  -- Only recalculate detected extra hours when inserting or punch timestamps changed
  IF v_punches_changed THEN
    v_punch_in_local := NEW.punch_in AT TIME ZONE v_tz;
    v_shift_date := v_punch_in_local::DATE;

    -- Find scheduled work shift for this employee on that date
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
        -- Overnight shift ends next calendar day
        v_sched_end_ts := (((v_shift_date + INTERVAL '1 day')::DATE::TEXT || ' ' || v_sched.end_time)::TIMESTAMP AT TIME ZONE v_tz);
      ELSE
        v_sched_end_ts := ((v_shift_date::TEXT || ' ' || v_sched.end_time)::TIMESTAMP AT TIME ZONE v_tz);
      END IF;

      -- Extra time BEFORE shift start (>= 15 mins grace period)
      v_before_mins := EXTRACT(EPOCH FROM (v_sched_start_ts - NEW.punch_in)) / 60.0;
      IF v_before_mins >= v_grace_mins THEN
        v_calc_before := ROUND((v_before_mins / 60.0)::NUMERIC, 2);
      ELSE
        v_calc_before := 0;
      END IF;

      -- Extra time AFTER shift end (>= 15 mins grace period)
      IF NEW.punch_out IS NOT NULL THEN
        v_after_mins := EXTRACT(EPOCH FROM (NEW.punch_out - v_sched_end_ts)) / 60.0;
        IF v_after_mins >= v_grace_mins THEN
          v_calc_after := ROUND((v_after_mins / 60.0)::NUMERIC, 2);
        ELSE
          v_calc_after := 0;
        END IF;
      ELSE
        v_calc_after := 0;
      END IF;
    ELSE
      -- Unscheduled work: if punched out and worked >= 15 mins, treat as extra_hours_after for review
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

    -- Transition statuses for newly detected extra hours (preserve existing manager decisions if unchanged)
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

  -- Normalize approved hours based on per-segment approval status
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

  -- Compute overall extra_hours_status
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

DROP TRIGGER IF EXISTS trg_calculate_attendance_extra_hours ON public.employee_attendance;
CREATE TRIGGER trg_calculate_attendance_extra_hours
  BEFORE INSERT OR UPDATE OF punch_in, punch_out, extra_hours_before_status, extra_hours_after_status, approved_extra_hours_before, approved_extra_hours_after
  ON public.employee_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.calculate_attendance_extra_hours();

-- 4. Trigger Function: Notify Admins & Managers on Mobile App when Extra Hours are detected
CREATE OR REPLACE FUNCTION public.notify_managers_on_extra_hours()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_should_notify BOOLEAN := false;
  v_emp_name TEXT := 'Employee';
  v_shift_date DATE;
  v_title TEXT;
  v_body TEXT;
  v_parts TEXT[] := ARRAY[]::TEXT[];
  v_mgr RECORD;
  v_token RECORD;
  v_has_pg_net BOOLEAN := false;
  v_push_status TEXT;
BEGIN
  IF COALESCE(NEW.extra_hours_total, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  -- Notify on first detection OR when a new segment (e.g. after-shift after earlier before-shift) increases extra hours
  IF TG_OP = 'INSERT' THEN
    v_should_notify := true;
  ELSIF NEW.extra_hours_notified_at IS NULL THEN
    v_should_notify := true;
  ELSIF (COALESCE(NEW.extra_hours_before, 0) > COALESCE(OLD.extra_hours_before, 0))
     OR (COALESCE(NEW.extra_hours_after, 0) > COALESCE(OLD.extra_hours_after, 0)) THEN
    v_should_notify := true;
  END IF;

  IF NOT v_should_notify THEN
    RETURN NEW;
  END IF;

  -- Lookup employee name
  SELECT NULLIF(TRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '')
  INTO v_emp_name
  FROM public.employees
  WHERE employee_id::TEXT = NEW.employee_id::TEXT
  LIMIT 1;
  v_emp_name := COALESCE(v_emp_name, 'Employee');

  v_shift_date := (NEW.punch_in AT TIME ZONE 'Asia/Beirut')::DATE;

  IF COALESCE(NEW.extra_hours_before, 0) > 0 THEN
    v_parts := array_append(v_parts, NEW.extra_hours_before::TEXT || 'h before shift');
  END IF;
  IF COALESCE(NEW.extra_hours_after, 0) > 0 THEN
    v_parts := array_append(v_parts, NEW.extra_hours_after::TEXT || 'h after shift');
  END IF;

  v_title := '⏱ Extra Hours Alert: ' || v_emp_name;
  v_body := v_emp_name || ' logged ' || NEW.extra_hours_total::TEXT || 'h extra ('
    || array_to_string(v_parts, ' + ') || ') at ' || COALESCE(NEW.branch, 'Branch')
    || '. Tap to review & approve.';

  -- Check if pg_net extension is available for direct Expo Push dispatch
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') INTO v_has_pg_net;

  -- Loop through Admin & Manager users for this restaurant and branch
  FOR v_mgr IN
    SELECT id, name, role, branch
    FROM public.users
    WHERE (NEW.restaurant_id IS NULL OR restaurant_id::TEXT = NEW.restaurant_id::TEXT)
      AND LOWER(COALESCE(role, '')) IN ('admin', 'manager', 'superadmin', 'general manager', 'branch manager', 'owner')
      AND (
        LOWER(COALESCE(role, '')) IN ('admin', 'superadmin', 'owner')
        OR branch IS NULL
        OR LOWER(TRIM(branch)) = 'all'
        OR LOWER(branch) LIKE '%' || LOWER(COALESCE(NEW.branch, '')) || '%'
      )
  LOOP
    v_push_status := 'no_token';

    -- Send Expo Push notification to all registered devices for this Admin/Manager
    FOR v_token IN
      SELECT DISTINCT push_token
      FROM public.user_push_tokens
      WHERE LOWER(TRIM(user_name)) = LOWER(TRIM(v_mgr.name))
        AND (NEW.restaurant_id IS NULL OR restaurant_id::TEXT = NEW.restaurant_id::TEXT)
        AND (push_token LIKE 'ExponentPushToken[%' OR push_token LIKE 'ExpoPushToken[%')
    LOOP
      IF v_has_pg_net THEN
        PERFORM net.http_post(
          url := 'https://exp.host/--/api/v2/push/send',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Accept', 'application/json'
          ),
          body := jsonb_build_object(
            'to', v_token.push_token,
            'sound', 'default',
            'priority', 'high',
            'title', v_title,
            'body', v_body,
            'data', jsonb_build_object(
              'type', 'extra_hours_alert',
              'attendance_id', NEW.id,
              'employee_id', NEW.employee_id,
              'employee_name', v_emp_name,
              'branch', NEW.branch,
              'shift_date', v_shift_date,
              'extra_hours_before', NEW.extra_hours_before,
              'extra_hours_after', NEW.extra_hours_after,
              'extra_hours_total', NEW.extra_hours_total
            )
          )
        );
        v_push_status := 'sent';
      ELSE
        v_push_status := 'pending';
      END IF;
    END LOOP;

    -- Record persistent notification for Mobile App & Web Admin inbox
    INSERT INTO public.attendance_extra_hours_notifications (
      restaurant_id,
      attendance_id,
      employee_id,
      employee_name,
      branch,
      shift_date,
      extra_hours_before,
      extra_hours_after,
      extra_hours_total,
      target_user_id,
      target_user_name,
      recipient_role,
      notification_type,
      title,
      body,
      push_status
    ) VALUES (
      NEW.restaurant_id::TEXT,
      NEW.id,
      NEW.employee_id::TEXT,
      v_emp_name,
      NEW.branch,
      v_shift_date,
      NEW.extra_hours_before,
      NEW.extra_hours_after,
      NEW.extra_hours_total,
      v_mgr.id,
      v_mgr.name,
      v_mgr.role,
      'extra_hours_alert',
      v_title,
      v_body,
      v_push_status
    );
  END LOOP;

  -- Mark attendance record as notified without re-triggering punch calculations
  UPDATE public.employee_attendance
  SET extra_hours_notified_at = NOW()
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_managers_on_extra_hours ON public.employee_attendance;
CREATE TRIGGER trg_notify_managers_on_extra_hours
  AFTER INSERT OR UPDATE OF punch_in, punch_out, extra_hours_before, extra_hours_after
  ON public.employee_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_managers_on_extra_hours();

-- 5. Helper View: Employee Approved Extra Hours Summary (for Mobile App & Web Admin)
CREATE OR REPLACE VIEW public.employee_approved_extra_hours_summary AS
SELECT
  ea.restaurant_id,
  ea.employee_id,
  DATE_TRUNC('month', ea.punch_in AT TIME ZONE 'Asia/Beirut')::DATE AS month_start,
  COUNT(*) FILTER (WHERE ea.extra_hours_total > 0) AS extra_hour_shifts_count,
  COALESCE(SUM(ea.extra_hours_before), 0)::NUMERIC(10,2) AS total_detected_before,
  COALESCE(SUM(ea.extra_hours_after), 0)::NUMERIC(10,2) AS total_detected_after,
  COALESCE(SUM(ea.extra_hours_total), 0)::NUMERIC(10,2) AS total_detected_extra_hours,
  COALESCE(SUM(ea.approved_extra_hours_before), 0)::NUMERIC(10,2) AS total_approved_before,
  COALESCE(SUM(ea.approved_extra_hours_after), 0)::NUMERIC(10,2) AS total_approved_after,
  COALESCE(SUM(ea.approved_extra_hours), 0)::NUMERIC(10,2) AS total_approved_extra_hours,
  COALESCE(SUM(
    CASE WHEN ea.extra_hours_before_status = 'pending' THEN ea.extra_hours_before ELSE 0 END +
    CASE WHEN ea.extra_hours_after_status = 'pending' THEN ea.extra_hours_after ELSE 0 END
  ), 0)::NUMERIC(10,2) AS total_pending_extra_hours
FROM public.employee_attendance ea
GROUP BY ea.restaurant_id, ea.employee_id, DATE_TRUNC('month', ea.punch_in AT TIME ZONE 'Asia/Beirut')::DATE;
