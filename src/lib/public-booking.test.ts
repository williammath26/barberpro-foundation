import { describe, expect, it } from "vitest";
import { appointmentSchema, contactSchema, daySchema, publicBookingError, serviceProfessionals, slugSchema } from "./public-booking";

describe("Agendamento público", () => {
  it("exige nome e telefone com DDD", () => {
    expect(contactSchema.safeParse({ fullName: "A", phone: "9999" }).success).toBe(false);
    expect(contactSchema.parse({ fullName: "  Ana Silva  ", phone: "(11) 99999-9999" }).fullName).toBe("Ana Silva");
  });
  it("recusa controles, telefone malformado e entradas longas", () => {
    for (const fullName of ["Ana\nSilva", "a".repeat(151)]) expect(contactSchema.safeParse({ fullName, phone: "11999999999" }).success).toBe(false);
    for (const phone of ["abc11999999999", "1".repeat(14), "1".repeat(33)]) expect(contactSchema.safeParse({ fullName: "Ana", phone }).success).toBe(false);
  });
  it("valida o link e datas reais", () => {
    expect(slugSchema.safeParse("../outro").success).toBe(false);
    expect(daySchema.safeParse("2027-02-30").success).toBe(false);
    expect(daySchema.safeParse("2028-02-29").success).toBe(true);
  });
  it("recusa agendamento no passado e não aceita preço do visitante", () => {
    const input = { slug: "minha-loja", serviceId: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa", professionalId: "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb", fullName: "Ana", phone: "11999999999", startsAt: "2000-01-01T10:00:00Z" };
    expect(appointmentSchema.safeParse(input).success).toBe(false);
    const parsed = appointmentSchema.parse({ ...input, startsAt: new Date(Date.now() + 86400000).toISOString(), price: 1 });
    expect(parsed).not.toHaveProperty("price");
  });
  it("mostra somente profissionais que fazem o serviço", () => {
    const page = { establishment: { name: "Loja", slug: "loja", timezone: "America/Fortaleza" }, services: [], professionals: [{ id: "a", display_name: "Ana" }, { id: "b", display_name: "Bia" }], professional_services: [{ barber_id: "b", service_id: "s" }] };
    expect(serviceProfessionals(page, "s").map((p) => p.id)).toEqual(["b"]);
    expect(serviceProfessionals(page, "outro")).toEqual([]);
  });
  it("identifica conflito pelo código e não pelo status HTTP", () => {
    expect(publicBookingError("23P01")).toContain("Escolha outro horário");
    expect(publicBookingError("unexpected")).not.toContain("23P01");
  });
});
