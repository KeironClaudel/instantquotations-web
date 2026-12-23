import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

type Props = {
  month: Date;
  today: Date;
  locale: string;
  label: string;
  onChange: (month: Date) => void;
};

export function DashboardMonthPicker({ month, today, locale, label, onChange }: Props) {
  const es = locale.startsWith("es");
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(month.getUTCFullYear());
  const currentYear = today.getUTCFullYear();
  const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function choose(date: Date) {
    onChange(date);
    close();
  }

  return (
    <div className="dashboard-period" ref={wrapper} onKeyDown={event => {
      if (open && event.key === "Escape") close();
    }}>
      <button type="button" className="dashboard-month-trigger" ref={trigger}
        aria-expanded={open} aria-controls={open ? "dashboard-calendar" : undefined}
        aria-label={(es ? "Mes del resumen, " : "Overview month, ") + label}
        onClick={() => { setYear(month.getUTCFullYear()); setOpen(!open); }}>
        <Icon name="calendar" />
        <span className="period-long">{label}</span>
        <span className="period-short">{short.format(month)} {month.getUTCFullYear()}</span>
        <Icon name="arrow" />
      </button>
      {open && <div id="dashboard-calendar" className="dashboard-calendar" role="group"
        aria-label={es ? "Elegir mes" : "Choose month"}>
        <div className="period-year">
          <button type="button" aria-label={es ? "Año anterior" : "Previous year"}
            disabled={year <= 1000} onClick={() => setYear(year - 1)}><Icon name="arrow" /></button>
          <strong aria-live="polite">{year}</strong>
          <button type="button" aria-label={es ? "Año siguiente" : "Next year"}
            disabled={year >= currentYear} onClick={() => setYear(year + 1)}><Icon name="arrow" /></button>
        </div>
        <div className="period-months">
          {Array.from({ length: 12 }, (_, index) => {
            const date = new Date(Date.UTC(year, index, 1));
            return <button type="button" key={index} aria-label={full.format(date)}
              aria-pressed={month.getTime() === date.getTime()} disabled={date > today}
              onClick={() => choose(date)}>{short.format(date).replace(/\.$/, "")}</button>;
          })}
        </div>
        <button type="button" className="period-today" onClick={() => choose(new Date(Date.UTC(currentYear, today.getUTCMonth(), 1)))}>
          {es ? "Mes actual" : "Current month"}
        </button>
      </div>}
    </div>
  );
}
