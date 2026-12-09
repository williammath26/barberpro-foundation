export type Interval = { starts_at: string; ends_at: string };
export type WorkingPeriod = { weekday: number; start_time: string; end_time: string };

export function localDate(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function localTime(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

// Resolve shop-local wall time without using the device's timezone or a fixed UTC offset.
export function shopInstant(date: string, time: string, timezone: string): string {
  const wall = Date.parse(`${date}T${time.slice(0, 5)}:00Z`);
  if (!Number.isFinite(wall)) throw new Error("Data inválida.");
  let candidate = wall;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let i = 0; i < 4; i++) {
    const parts = formatter.formatToParts(new Date(candidate));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const rendered = Date.parse(
      `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}Z`,
    );
    const delta = wall - rendered;
    if (delta === 0) return new Date(candidate).toISOString();
    candidate += delta;
  }
  throw new Error("Esse horário não existe no fuso da barbearia.");
}

export function dayRange(date: string, timezone: string): Interval {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return {
    starts_at: shopInstant(date, "00:00", timezone),
    ends_at: shopInstant(next.toISOString().slice(0, 10), "00:00", timezone),
  };
}

export function overlaps(a: Interval, b: Interval): boolean {
  return (
    Date.parse(a.starts_at) < Date.parse(b.ends_at) &&
    Date.parse(a.ends_at) > Date.parse(b.starts_at)
  );
}

export function availableSlots(
  date: string,
  timezone: string,
  duration: number,
  periods: WorkingPeriod[],
  busy: Interval[],
  now: number,
): Interval[] {
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) return [];
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const slots = new Map<string, Interval>();
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  for (const period of periods.filter((p) => p.weekday === weekday)) {
    for (
      let minute = minutes(period.start_time);
      minute + duration <= minutes(period.end_time);
      minute += 15
    ) {
      const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      let starts_at: string;
      try {
        starts_at = shopInstant(date, time, timezone);
      } catch {
        continue;
      }
      const slot = {
        starts_at,
        ends_at: new Date(Date.parse(starts_at) + duration * 60000).toISOString(),
      };
      const periodEnd = shopInstant(date, period.end_time, timezone);
      if (
        Date.parse(starts_at) > now &&
        Date.parse(slot.ends_at) <= Date.parse(periodEnd) &&
        !busy.some((b) => overlaps(slot, b))
      )
        slots.set(starts_at, slot);
    }
  }
  return [...slots.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export function bookingError(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "23P01")
    return "Esse horário acabou de ser ocupado. Atualize os horários e escolha outro.";
  if (code === "42501") return "Você não tem permissão para registrar ou alterar esse atendimento.";
  if (code === "P0001" || code === "23514")
    return "O atendimento não atende às regras da barbearia. Confira expediente, folgas e serviço do barbeiro.";
  return "Não foi possível salvar. Atualize a agenda e tente novamente.";
}
