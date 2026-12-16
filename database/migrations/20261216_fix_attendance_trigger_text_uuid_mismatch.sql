-- ============================================================================
-- Hotfix: Fix "operator does not exist: text = uuid" on Punch In / Punch Out
--         and Monthly Earnings RPC
-- Date: 2026-12-16
-- Cause:
--   employee_schedules.employee_id & employee_schedules.restaurant_id are TEXT,
--   while employee_attendance.employee_id, employee_attendance.restaurant_id,
--   and employees.employee_id are UUID.
-- Fix:
--   Cast both sides to TEXT (`::TEXT`) for all employee_id and restaurant_id
--   comparisons in the attendance triggers and monthly earnings RPC.
-- ============================================================================

-- 1. Fix calculate_attendance_extra_hours()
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
      IF v_before_mins >= v_grace_mins THEN
        v_calc_before := ROUND((v_before_mins / 60.0)::NUMERIC, 2);
      ELSE
        v_calc_before := 0;
      END IF;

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

-- 2. Fix notify_managers_on_extra_hours()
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

  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') INTO v_has_pg_net;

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

  UPDATE public.employee_attendance
  SET extra_hours_notified_at = NOW()
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

-- 3. Fix calculate_attendance_missing_hours()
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

  IF COALESCE(NEW.missing_hours_status, 'none') <> 'approved' THEN
    NEW.approved_missing_hours := 0;
  ELSIF COALESCE(NEW.approved_missing_hours, 0) <= 0 THEN
    NEW.approved_missing_hours := COALESCE(NEW.missing_hours, 0);
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Fix get_employee_monthly_earnings_summary()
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
  v_extra_hours_pay NUMERIC := 0;
  v_missing_deduction NUMERIC := 0;
  v_expected_salary NUMERIC := 0;
  v_daily_records JSONB := '[]'::JSONB;
BEGIN
  SELECT *
  INTO v_emp
  FROM public.employees
  WHERE employee_id::TEXT = p_employee_id::TEXT
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Employee not found');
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

  v_extra_hours_pay := ROUND((v_approved_extra_hours * v_hourly_rate)::NUMERIC, 2);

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
