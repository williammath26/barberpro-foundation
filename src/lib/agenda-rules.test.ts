import { describe, expect, it } from "vitest";
import { availableSlots, bookingError, dayRange, overlaps, shopInstant } from "./agenda-rules";
const date = "2026-12-09";
const tz = "America/Fortaleza";
const periods = [{ weekday: 3, start_time: "09:00", end_time: "12:00" }];
const now = Date.parse("2026-12-08T00:00:00Z");
const interval = (start: string, end: string) => ({
  starts_at: shopInstant(date, start, tz),
  ends_at: shopInstant(date, end, tz),
});
describe("disponibilidade da agenda", () => {
  it("orienta escolher outro horário quando há conflito simultâneo", () => {
    expect(bookingError({ code: "23P01" })).toBe(
      "Esse horário acabou de ser ocupado. Atualize os horários e escolha outro.",
    );
  });
  it("converte horário no fuso da barbearia, não do aparelho", () => {
    expect(shopInstant(date, "09:00", tz)).toBe("2026-12-09T12:00:00.000Z");
    expect(dayRange(date, tz)).toEqual({
      starts_at: "2026-12-09T03:00:00.000Z",
      ends_at: "2026-12-10T03:00:00.000Z",
    });
  });
  it("só oferece início e duração dentro do expediente", () => {
    const slots = availableSlots(date, tz, 60, periods, [], now);
    expect(slots[0]).toEqual(interval("09:00", "10:00"));
    expect(slots.at(-1)).toEqual(interval("11:00", "12:00"));
    expect(availableSlots("2026-12-10", tz, 60, periods, [], now)).toEqual([]);
  });
  it("exclui atendimentos ocupados e folgas, permitindo horários encostados", () => {
    const slots = availableSlots(
      date,
      tz,
      30,
      periods,
      [interval("09:30", "10:00"), interval("11:00", "12:00")],
      now,
    );
    expect(slots).toEqual([
      interval("09:00", "09:30"),
      interval("10:00", "10:30"),
      interval("10:15", "10:45"),
      interval("10:30", "11:00"),
    ]);
    expect(overlaps(interval("09:00", "09:30"), interval("09:30", "10:00"))).toBe(false);
  });
  it("não oferece horários passados nem o instante atual", () => {
    const slots = availableSlots(
      date,
      tz,
      30,
      periods,
      [],
      Date.parse(shopInstant(date, "10:00", tz)),
    );
    expect(slots[0]).toEqual(interval("10:15", "10:45"));
  });
  it("não atravessa intervalo de almoço", () => {
    expect(
      availableSlots(
        date,
        tz,
        90,
        [
          { weekday: 3, start_time: "09:00", end_time: "10:00" },
          { weekday: 3, start_time: "11:00", end_time: "12:00" },
        ],
        [],
        now,
      ),
    ).toEqual([]);
  });
  it("respeita offsets de verão e inverno do fuso configurado", () => {
    expect(shopInstant("2026-07-01", "09:00", "America/New_York")).toBe("2026-07-01T13:00:00.000Z");
    expect(shopInstant("2026-12-01", "09:00", "America/New_York")).toBe("2026-12-01T14:00:00.000Z");
  });
});
