-- ============================================================================
-- Migration: Employee Daily/Monthly Hours, Approved Missing Days/Hours,
--            and Expected Salary Calculation (1.0x Straight-Time Extra Hours)
-- Date: 2026-12-16
-- Formula:
--   Expected Salary = Actual Salary + Approved Extra Hours (1.0x)
--                     - Approved Missing Days & Approved Missing Hours
-- ============================================================================

-- 1. Missing/Short Hours approval columns on employee_attendance
ALTER TABLE public.employee_attendance
  ADD COLUMN IF NOT EXISTS missing_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS missing_hours_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS approved_missing_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS missing_hours_reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS missing_hours_reviewed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_missing_hours_status'
  ) THEN
    ALTER TABLE public.employee_attendance
      ADD CONSTRAINT chk_missing_hours_status
      CHECK (missing_hours_status IN ('none', 'pending', 'approved', 'excused'));
  END IF;
END $$;

-- 2. Absence deduction approval columns on employee_schedules
ALTER TABLE public.employee_schedules
  ADD COLUMN IF NOT EXISTS absence_deduction_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS absence_reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS absence_reviewed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_absence_deduction_status'
  ) THEN
    ALTER TABLE public.employee_schedules
      ADD CONSTRAINT chk_absence_deduction_status
      CHECK (absence_deduction_status IN ('none', 'pending', 'approved', 'excused'));
  END IF;
END $$;

-- 3. Trigger: Auto-calculate missing/short hours (when actual < scheduled by >= 15 mins)
CREATE OR REPLACE FUNCTION public.calculate_attendance_missing_hours()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tz TEXT := 'Asia/Beirut';
  v_grace_mins CONSTANT NUMERIC := 15;
  v_shift_date DATE;
  v_sched RECORD;
  v_sched_start_ts TIMESTAMPTZ;
  v_sched_end_ts TIMESTAMPTZ;
  v_sched_mins NUMERIC := 0;
  v_actual_mins NUMERIC := 0;
  v_short_mins NUMERIC := 0;
BEGIN
  IF NEW.punch_in IS NULL OR NEW.punch_out IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT'
     OR (NEW.punch_in IS DISTINCT FROM OLD.punch_in)
     OR (NEW.punch_out IS DISTINCT FROM OLD.punch_out) THEN

    v_shift_date := (NEW.punch_in AT TIME ZONE v_tz)::DATE;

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
      v_sched_start_ts := ((v_shift_date::TEXT || ' ' || v_sched.start_time)::TIMESTAMP AT TIME ZONE v_tz);
      IF v_sched.end_time::TIME <= v_sched.start_time::TIME THEN
        v_sched_end_ts := (((v_shift_date + INTERVAL '1 day')::DATE::TEXT || ' ' || v_sched.end_time)::TIMESTAMP AT TIME ZONE v_tz);
      ELSE
        v_sched_end_ts := ((v_shift_date::TEXT || ' ' || v_sched.end_time)::TIMESTAMP AT TIME ZONE v_tz);
      END IF;

      v_sched_mins := GREATEST(0, EXTRACT(EPOCH FROM (v_sched_end_ts - v_sched_start_ts)) / 60.0);
      v_actual_mins := GREATEST(0, EXTRACT(EPOCH FROM (NEW.punch_out - NEW.punch_in)) / 60.0);
      v_short_mins := v_sched_mins - v_actual_mins;

      IF v_short_mins >= v_grace_mins THEN
        NEW.missing_hours := ROUND((v_short_mins / 60.0)::NUMERIC, 2);
        IF COALESCE(NEW.missing_hours_status, 'none') = 'none' THEN
          NEW.missing_hours_status := 'pending';
        END IF;
      ELSE
        NEW.missing_hours := 0;
        NEW.missing_hours_status := 'none';
        NEW.approved_missing_hours := 0;
      END IF;
    ELSE
      NEW.missing_hours := 0;
      NEW.missing_hours_status := 'none';
      NEW.approved_missing_hours := 0;
    END IF;
  END IF;

  -- Only approved missing hours count toward deduction
  IF COALESCE(NEW.missing_hours_status, 'none') <> 'approved' THEN
    NEW.approved_missing_hours := 0;
  ELSIF COALESCE(NEW.approved_missing_hours, 0) <= 0 THEN
    NEW.approved_missing_hours := COALESCE(NEW.missing_hours, 0);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_calculate_attendance_missing_hours ON public.employee_attendance;
CREATE TRIGGER trg_calculate_attendance_missing_hours
  BEFORE INSERT OR UPDATE OF punch_in, punch_out, missing_hours_status, approved_missing_hours
  ON public.employee_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.calculate_attendance_missing_hours();

-- 4. RPC: Employee Daily Hours, Monthly Hours, Extra Hours & Expected Salary
--    Called directly by the Staff Mobile App & Web Admin
CREATE OR REPLACE FUNCTION public.get_employee_monthly_earnings_summary(
  p_employee_id TEXT,
  p_year INT DEFAULT EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Beirut'))::INT,
  p_month INT DEFAULT EXTRACT(MONTH FROM (NOW() AT TIME ZONE 'Asia/Beirut'))::INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tz TEXT := 'Asia/Beirut';
  v_month_start DATE := make_date(p_year, p_month, 1);
  v_month_end DATE := (make_date(p_year, p_month, 1) + INTERVAL '1 month - 1 day')::DATE;
  v_today DATE := (NOW() AT TIME ZONE v_tz)::DATE;
  v_emp RECORD;
  v_salary_type TEXT;
  v_monthly_salary NUMERIC := 0;
  v_default_daily_hours NUMERIC := 9;
  v_working_days_per_week NUMERIC := 6;
  v_hourly_rate NUMERIC := 0;
  v_daily_rate NUMERIC := 0;
  v_worked_hours_month NUMERIC := 0;
  v_regular_hours_month NUMERIC := 0;
  v_scheduled_hours_month NUMERIC := 0;
  v_approved_extra_hours NUMERIC := 0;
  v_pending_extra_hours NUMERIC := 0;
  v_approved_missing_hours NUMERIC := 0;
  v_pending_missing_hours NUMERIC := 0;
  v_approved_absent_days INT := 0;
  v_pending_absent_days INT := 0;
  v_actual_salary_base NUMERIC := 0;
  v_extra_rate_multiplier NUMERIC := 1.0;
  v_extra_hours_pay NUMERIC := 0;
  v_missing_deduction NUMERIC := 0;
  v_expected_salary NUMERIC := 0;
  v_daily_records JSONB := '[]'::JSONB;
  v_setting_text TEXT;
BEGIN
  SELECT *
  INTO v_emp
  FROM public.employees
  WHERE employee_id::TEXT = p_employee_id::TEXT
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Employee not found');
  END IF;

  -- Load dynamic Extra Hours Rate Multiplier from Company Settings (restaurants.settings -> app_settings -> default 1.0)
  IF v_emp.restaurant_id IS NOT NULL THEN
    SELECT NULLIF(TRIM(settings->>'extra_hours_rate_multiplier'), '')
    INTO v_setting_text
    FROM public.restaurants
    WHERE id::TEXT = v_emp.restaurant_id::TEXT
    LIMIT 1;
  END IF;
  IF v_setting_text IS NULL THEN
    SELECT NULLIF(TRIM(setting_value), '')
    INTO v_setting_text
    FROM public.app_settings
    WHERE setting_key = 'extra_hours_rate_multiplier'
    LIMIT 1;
  END IF;
  IF v_setting_text IS NOT NULL AND v_setting_text ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_extra_rate_multiplier := GREATEST(0.1, v_setting_text::NUMERIC);
  END IF;

  v_salary_type := COALESCE(NULLIF(TRIM(v_emp.salary_type), ''), 'Monthly');
  v_default_daily_hours := GREATEST(1, COALESCE(NULLIF(v_emp.default_daily_hours::NUMERIC, 0), 9));
  v_working_days_per_week := GREATEST(1, COALESCE(NULLIF(v_emp.working_days_per_week::NUMERIC, 0), 6));

  IF LOWER(v_salary_type) = 'hourly' THEN
    v_hourly_rate := COALESCE(v_emp.hourly_rate::NUMERIC, 0);
    v_daily_rate := ROUND((v_hourly_rate * v_default_daily_hours)::NUMERIC, 2);
  ELSE
    v_monthly_salary := COALESCE(v_emp.salary::NUMERIC, 0);
    v_daily_rate := ROUND((v_monthly_salary / 26.0)::NUMERIC, 2);
    v_hourly_rate := ROUND((v_daily_rate / v_default_daily_hours)::NUMERIC, 4);
  END IF;

  WITH month_punches AS (
    SELECT
      ea.id AS attendance_id,
      (ea.punch_in AT TIME ZONE v_tz)::DATE AS shift_date,
      ea.punch_in,
      ea.punch_out,
      CASE
        WHEN ea.punch_out IS NOT NULL THEN
          ROUND(GREATEST(0, EXTRACT(EPOCH FROM (ea.punch_out - ea.punch_in)) / 3600.0)::NUMERIC, 2)
        ELSE
          ROUND(GREATEST(0, EXTRACT(EPOCH FROM (NOW() - ea.punch_in)) / 3600.0)::NUMERIC, 2)
      END AS worked_hours,
      COALESCE(ea.extra_hours_before, 0) AS extra_hours_before,
      COALESCE(ea.extra_hours_after, 0) AS extra_hours_after,
      COALESCE(ea.extra_hours_total, 0) AS extra_hours_total,
      COALESCE(ea.approved_extra_hours, 0) AS approved_extra_hours,
      COALESCE(ea.extra_hours_status, 'none') AS extra_hours_status,
      CASE WHEN ea.extra_hours_before_status = 'pending' THEN COALESCE(ea.extra_hours_before, 0) ELSE 0 END +
      CASE WHEN ea.extra_hours_after_status = 'pending' THEN COALESCE(ea.extra_hours_after, 0) ELSE 0 END AS pending_extra_hours,
      COALESCE(ea.missing_hours, 0) AS missing_hours,
      COALESCE(ea.approved_missing_hours, 0) AS approved_missing_hours,
      COALESCE(ea.missing_hours_status, 'none') AS missing_hours_status
    FROM public.employee_attendance ea
    WHERE ea.employee_id::TEXT = p_employee_id::TEXT
      AND (ea.punch_in AT TIME ZONE v_tz)::DATE BETWEEN v_month_start AND v_month_end
  ),
  month_scheds AS (
    SELECT
      es.id AS schedule_id,
      es.date AS shift_date,
      es.assignment_type,
      es.shift_name,
      es.start_time,
      es.end_time,
      COALESCE(es.absence_deduction_status, 'none') AS absence_deduction_status,
      CASE
        WHEN es.assignment_type = 'shift' AND es.start_time IS NOT NULL AND es.end_time IS NOT NULL THEN
          ROUND((
            CASE
              WHEN es.end_time::TIME <= es.start_time::TIME THEN
                EXTRACT(EPOCH FROM ((es.end_time::TIME - es.start_time::TIME) + INTERVAL '24 hours')) / 3600.0
              ELSE
                EXTRACT(EPOCH FROM (es.end_time::TIME - es.start_time::TIME)) / 3600.0
            END
          )::NUMERIC, 2)
        ELSE 0
      END AS scheduled_hours
    FROM public.employee_schedules es
    WHERE es.employee_id::TEXT = p_employee_id::TEXT
      AND es.date BETWEEN v_month_start AND v_month_end
  ),
  combined AS (
    SELECT
      COALESCE(p.shift_date, s.shift_date) AS shift_date,
      p.attendance_id,
      s.schedule_id,
      s.assignment_type,
      s.shift_name,
      s.start_time AS scheduled_start,
      s.end_time AS scheduled_end,
      COALESCE(s.scheduled_hours, 0) AS scheduled_hours,
      p.punch_in,
      p.punch_out,
      COALESCE(p.worked_hours, 0) AS worked_hours,
      COALESCE(p.extra_hours_before, 0) AS extra_hours_before,
      COALESCE(p.extra_hours_after, 0) AS extra_hours_after,
      COALESCE(p.extra_hours_total, 0) AS extra_hours_total,
      COALESCE(p.approved_extra_hours, 0) AS approved_extra_hours,
      COALESCE(p.pending_extra_hours, 0) AS pending_extra_hours,
      COALESCE(p.extra_hours_status, 'none') AS extra_hours_status,
      COALESCE(p.missing_hours, 0) AS missing_hours,
      COALESCE(p.approved_missing_hours, 0) AS approved_missing_hours,
      COALESCE(p.missing_hours_status, 'none') AS missing_hours_status,
      (
        s.assignment_type = 'shift'
        AND p.attendance_id IS NULL
        AND s.shift_date < v_today
        AND COALESCE(v_emp.track_attendance, true) = true
      ) AS is_absent,
      COALESCE(s.absence_deduction_status, 'none') AS absence_deduction_status
    FROM month_scheds s
    FULL OUTER JOIN month_punches p ON p.shift_date = s.shift_date
  )
  SELECT
    COALESCE(SUM(worked_hours), 0),
    COALESCE(SUM(LEAST(worked_hours, CASE WHEN scheduled_hours > 0 THEN scheduled_hours ELSE worked_hours END)), 0),
    COALESCE(SUM(scheduled_hours), 0),
    COALESCE(SUM(approved_extra_hours), 0),
    COALESCE(SUM(pending_extra_hours), 0),
    COALESCE(SUM(CASE WHEN missing_hours_status = 'approved' THEN approved_missing_hours ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN missing_hours_status = 'pending' THEN missing_hours ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE is_absent AND absence_deduction_status = 'approved'),
    COUNT(*) FILTER (WHERE is_absent AND absence_deduction_status IN ('none', 'pending')),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'date', shift_date,
          'attendance_id', attendance_id,
          'shift_name', shift_name,
          'scheduled_start', scheduled_start,
          'scheduled_end', scheduled_end,
          'scheduled_hours', scheduled_hours,
          'punch_in', punch_in,
          'punch_out', punch_out,
          'worked_hours', worked_hours,
          'extra_hours_before', extra_hours_before,
          'extra_hours_after', extra_hours_after,
          'approved_extra_hours', approved_extra_hours,
          'pending_extra_hours', pending_extra_hours,
          'extra_hours_status', extra_hours_status,
          'missing_hours', missing_hours,
          'approved_missing_hours', approved_missing_hours,
          'missing_hours_status', missing_hours_status,
          'is_absent', is_absent,
          'absence_deduction_status', absence_deduction_status
        )
        ORDER BY shift_date DESC
      ),
      '[]'::JSONB
    )
  INTO
    v_worked_hours_month,
    v_regular_hours_month,
    v_scheduled_hours_month,
    v_approved_extra_hours,
    v_pending_extra_hours,
    v_approved_missing_hours,
    v_pending_missing_hours,
    v_approved_absent_days,
    v_pending_absent_days,
    v_daily_records
  FROM combined;

  -- Dynamic company Extra Hours Rate Multiplier (configured in Company Settings, default 1.0x)
  v_extra_hours_pay := ROUND((v_approved_extra_hours * v_hourly_rate * v_extra_rate_multiplier)::NUMERIC, 2);

  -- Deductions apply ONLY for Admin/Manager-approved missing days & approved missing hours
  v_missing_deduction := ROUND(
    ((v_approved_absent_days * v_daily_rate) + (v_approved_missing_hours * v_hourly_rate))::NUMERIC,
    2
  );

  IF LOWER(v_salary_type) = 'hourly' THEN
    v_actual_salary_base := ROUND((v_regular_hours_month * v_hourly_rate)::NUMERIC, 2);
  ELSE
    v_actual_salary_base := ROUND(v_monthly_salary::NUMERIC, 2);
  END IF;

  v_expected_salary := GREATEST(0, ROUND((v_actual_salary_base + v_extra_hours_pay - v_missing_deduction)::NUMERIC, 2));

  RETURN jsonb_build_object(
    'employee_id', p_employee_id,
    'employee_name', TRIM(COALESCE(v_emp.first_name, '') || ' ' || COALESCE(v_emp.last_name, '')),
    'year', p_year,
    'month', p_month,
    'salary_type', v_salary_type,
    'hourly_rate', ROUND(v_hourly_rate::NUMERIC, 2),
    'daily_rate', v_daily_rate,
    'extra_hours_rate_multiplier', v_extra_rate_multiplier,
    'monthly_summary', jsonb_build_object(
      'worked_hours_month', ROUND(v_worked_hours_month::NUMERIC, 2),
      'scheduled_hours_month', ROUND(v_scheduled_hours_month::NUMERIC, 2),
      'approved_extra_hours', ROUND(v_approved_extra_hours::NUMERIC, 2),
      'pending_extra_hours', ROUND(v_pending_extra_hours::NUMERIC, 2),
      'approved_missing_hours', ROUND(v_approved_missing_hours::NUMERIC, 2),
      'pending_missing_hours', ROUND(v_pending_missing_hours::NUMERIC, 2),
      'approved_absent_days', v_approved_absent_days,
      'pending_absent_days', v_pending_absent_days,
      'actual_salary_base', v_actual_salary_base,
      'extra_hours_pay', v_extra_hours_pay,
      'missing_deduction', v_missing_deduction,
      'expected_salary', v_expected_salary
    ),
    'daily_records', v_daily_records
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_employee_monthly_earnings_summary(TEXT, INT, INT) TO anon, authenticated;
