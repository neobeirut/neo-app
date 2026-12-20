import React, { useState, useEffect, useMemo } from "react";
import { Calendar, Clock, ChevronLeft, ChevronRight, X, Check } from "lucide-react";

export interface ScheduleDateTimePickerProps {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm (24h) or ""
  onDateChange: (nextDate: string) => void;
  onTimeChange: (nextTime: string) => void;
  onScheduleComplete?: (nextDate: string, nextTime: string) => void;
  minDate?: string; // YYYY-MM-DD (defaults to today)
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_5 = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

const toIsoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const parseIsoDate = (iso: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || "").trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};

const parseTime24 = (timeStr: string): { hour12: number; minute: number; period: "AM" | "PM" } | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((timeStr || "").trim());
  if (!m) return null;
  const h24 = Number(m[1]);
  const min = Number(m[2]);
  if (h24 < 0 || h24 > 23 || min < 0 || min > 59) return null;
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute: min, period };
};

const formatTime24 = (hour12: number, minute: number, period: "AM" | "PM"): string => {
  let h24 = hour12 % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
};

export const ScheduleDateTimePicker: React.FC<ScheduleDateTimePickerProps> = ({
  date,
  time,
  onDateChange,
  onTimeChange,
  onScheduleComplete,
  minDate
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const tomorrowIso = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return toIsoDate(t);
  }, []);
  const effectiveMinDate = minDate || todayIso;

  const [openPanel, setOpenPanel] = useState<"date" | "time" | null>(null);
  const [pendingPeriod, setPendingPeriod] = useState<"AM" | "PM" | null>(null);

  const selectedDateObj = useMemo(() => parseIsoDate(date) || new Date(), [date]);
  const [viewYear, setViewYear] = useState<number>(() => selectedDateObj.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => selectedDateObj.getMonth());

  // Keep calendar month synced when date changes externally (e.g. Quick Presets)
  useEffect(() => {
    const parsed = parseIsoDate(date);
    if (parsed) {
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
  }, [date]);

  const parsedTime = useMemo(() => parseTime24(time), [time]);

  const formattedDateLabel = useMemo(() => {
    const parsed = parseIsoDate(date);
    if (!parsed) return "Select date";
    const shortStr = parsed.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric"
    });
    if (date === todayIso) return `Today · ${shortStr}`;
    if (date === tomorrowIso) return `Tomorrow · ${shortStr}`;
    return parsed.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }, [date, todayIso, tomorrowIso]);

  const formattedTimeLabel = useMemo(() => {
    if (!parsedTime) return "Pick time...";
    return `${String(parsedTime.hour12).padStart(2, "0")}:${String(parsedTime.minute).padStart(2, "0")} ${parsedTime.period}`;
  }, [parsedTime]);

  // Build calendar day cells for current viewYear / viewMonth
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({ iso, day });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDate = (iso: string) => {
    onDateChange(iso);
    // Smooth POS flow: if no time picked yet, jump straight to the time picker
    if (!time) {
      setOpenPanel("time");
    } else {
      setOpenPanel(null);
      if (iso > todayIso || Boolean(time.trim())) {
        onScheduleComplete?.(iso, time);
      }
    }
  };

  // Restaurant daytime hours: 7–11 default to AM (morning), 12 & 1–6 default to PM (afternoon/evening)
  // so entering a morning preorder at night never silently defaults 10 -> 10:00 PM.
  const defaultPeriodForHour = (hour12: number): "AM" | "PM" =>
    hour12 >= 7 && hour12 <= 11 ? "AM" : "PM";

  const handlePickHour = (hour12: number) => {
    const minute = parsedTime ? parsedTime.minute : 0;
    const period = parsedTime
      ? parsedTime.period
      : (pendingPeriod ?? defaultPeriodForHour(hour12));
    setPendingPeriod(null);
    onTimeChange(formatTime24(hour12, minute, period));
  };

  const handlePickMinute = (minute: number) => {
    const hour12 = parsedTime ? parsedTime.hour12 : 10;
    const period = parsedTime
      ? parsedTime.period
      : (pendingPeriod ?? defaultPeriodForHour(hour12));
    setPendingPeriod(null);
    onTimeChange(formatTime24(hour12, minute, period));
  };

  const handlePickPeriod = (period: "AM" | "PM") => {
    if (parsedTime) {
      onTimeChange(formatTime24(parsedTime.hour12, parsedTime.minute, period));
    } else {
      setPendingPeriod(period);
    }
  };

  return (
    <div className="space-y-2">
      {/* Trigger Buttons Row */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] font-bold text-slate-500 block mb-1">
            Target Ready Date:
          </label>
          <button
            type="button"
            aria-label="Target Ready Date"
            aria-expanded={openPanel === "date"}
            onClick={() => setOpenPanel(openPanel === "date" ? null : "date")}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shadow-xs ${
              openPanel === "date"
                ? "bg-emerald-50 border-[#1e5c4f] text-[#1e5c4f] ring-2 ring-[#1e5c4f]/20"
                : "bg-white border-slate-300 text-slate-900 hover:border-[#1e5c4f]"
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Calendar className="w-3.5 h-3.5 shrink-0 text-[#1e5c4f]" />
              <span className="truncate">{formattedDateLabel}</span>
            </span>
          </button>
        </div>

        <div>
          <label className="text-[10px] font-bold text-slate-500 block mb-1">
            Target Ready Time:
          </label>
          <button
            type="button"
            aria-label="Target Ready Time"
            aria-expanded={openPanel === "time"}
            onClick={() => setOpenPanel(openPanel === "time" ? null : "time")}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shadow-xs ${
              openPanel === "time"
                ? "bg-emerald-50 border-[#1e5c4f] text-[#1e5c4f] ring-2 ring-[#1e5c4f]/20"
                : parsedTime
                ? "bg-white border-slate-300 text-slate-900 hover:border-[#1e5c4f]"
                : "bg-white border-slate-300 text-slate-400 hover:border-[#1e5c4f]"
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Clock className="w-3.5 h-3.5 shrink-0 text-[#1e5c4f]" />
              <span className="truncate font-mono">{formattedTimeLabel}</span>
            </span>
            {parsedTime && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear time"
                onClick={(e) => {
                  e.stopPropagation();
                  onTimeChange("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    onTimeChange("");
                  }
                }}
                className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3 h-3" />
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Inline Calendar Panel */}
      {openPanel === "date" && (
        <div className="p-3 rounded-xl bg-white border border-[#1e5c4f]/40 shadow-md space-y-2.5">
          {/* Quick Date Shortcuts + Month Nav */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSelectDate(todayIso)}
                className={`px-2 py-1 rounded-lg text-[11px] font-black transition cursor-pointer border ${
                  date === todayIso
                    ? "bg-[#1e5c4f] text-white border-[#1e5c4f]"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleSelectDate(tomorrowIso)}
                className={`px-2 py-1 rounded-lg text-[11px] font-black transition cursor-pointer border ${
                  date === tomorrowIso
                    ? "bg-[#1e5c4f] text-white border-[#1e5c4f]"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Tomorrow
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-black text-slate-800 min-w-[112px] text-center">
                {MONTHS[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={handleNextMonth}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="text-[10px] font-black uppercase text-slate-400 py-0.5">
                {wd}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-8" />;
              }
              const isPast = cell.iso < effectiveMinDate;
              const isSelected = cell.iso === date;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={isPast}
                  onClick={() => handleSelectDate(cell.iso)}
                  className={`h-8 rounded-lg text-xs font-bold transition flex items-center justify-center ${
                    isPast
                      ? "text-slate-300 cursor-not-allowed"
                      : isSelected
                      ? "bg-[#1e5c4f] text-white font-black shadow-xs cursor-pointer"
                      : isToday
                      ? "bg-emerald-50 text-[#1e5c4f] border border-[#1e5c4f]/50 font-black hover:bg-emerald-100 cursor-pointer"
                      : "text-slate-700 hover:bg-slate-100 cursor-pointer"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Inline Time Picker Panel */}
      {openPanel === "time" && (
        <div className="p-3 rounded-xl bg-white border border-[#1e5c4f]/40 shadow-md space-y-3">
          {/* Header with Live Selected Time & AM/PM */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                Pick Time:
              </span>
              <span className="text-sm font-black font-mono text-[#1e5c4f]">
                {formattedTimeLabel}
              </span>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {(["AM", "PM"] as const).map((p) => {
                const active = parsedTime ? parsedTime.period === p : pendingPeriod === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePickPeriod(p)}
                    className={`px-2.5 py-1 rounded-md text-xs font-black transition cursor-pointer ${
                      active
                        ? "bg-[#1e5c4f] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hour Grid */}
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
              Hour
            </div>
            <div className="grid grid-cols-6 gap-1">
              {HOURS_12.map((h) => {
                const isSelected = parsedTime?.hour12 === h;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => handlePickHour(h)}
                    className={`h-8 rounded-lg text-xs font-black font-mono transition cursor-pointer border ${
                      isSelected
                        ? "bg-[#1e5c4f] text-white border-[#1e5c4f] shadow-xs"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200"
                    }`}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Minute Grid (5-minute increments) */}
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
              Minute
            </div>
            <div className="grid grid-cols-6 gap-1">
              {MINUTES_5.map((m) => {
                const isSelected = parsedTime?.minute === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handlePickMinute(m)}
                    className={`h-8 rounded-lg text-xs font-black font-mono transition cursor-pointer border ${
                      isSelected
                        ? "bg-[#1e5c4f] text-white border-[#1e5c4f] shadow-xs"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200"
                    }`}
                  >
                    :{String(m).padStart(2, "0")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onTimeChange("")}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            >
              Clear Time
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                if (Boolean(time.trim()) || (date && date > todayIso)) {
                  onScheduleComplete?.(date, time);
                }
              }}
              className="px-3 py-1 rounded-lg bg-[#1e5c4f] hover:bg-[#16473D] text-white text-[11px] font-black flex items-center gap-1 transition cursor-pointer shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
