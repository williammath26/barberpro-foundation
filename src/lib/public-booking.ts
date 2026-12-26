import { z } from "zod";

export const slugSchema = z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Link de agendamento inválido.");
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Data inválida.");
export const contactSchema = z.object({
  fullName: z.string().max(150, "Use até 150 caracteres.").regex(/^[^\x00-\x1f\x7f]*$/, "Nome inválido.").trim().min(2, "Informe seu nome com pelo menos 2 caracteres."),
  phone: z.string().max(32).regex(/^[+0-9 ().-]+$/, "Informe um telefone válido.").refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 13;
  }, "Informe um telefone com DDD (10 a 13 dígitos)."),
});
export const slotsSchema = z.object({ slug: slugSchema, serviceId: z.string().uuid(), professionalId: z.string().uuid(), date: daySchema });
export const appointmentSchema = slotsSchema.omit({ date: true }).extend({
  startsAt: z.string().datetime({ offset: true }).refine((value) => Date.parse(value) > Date.now(), "Escolha um horário futuro."),
  ...contactSchema.shape,
});
export const pageSchema = z.object({
  establishment: z.object({ name: z.string(), slug: slugSchema, timezone: z.string() }),
  services: z.array(z.object({ id: z.string().uuid(), name: z.string(), description: z.string().nullable(), price: z.coerce.number(), duration_minutes: z.number() })),
  professionals: z.array(z.object({ id: z.string().uuid(), display_name: z.string() })),
  professional_services: z.array(z.object({ barber_id: z.string().uuid(), service_id: z.string().uuid() })),
});
export const receiptSchema = z.object({ id: z.string().uuid(), starts_at: z.string(), ends_at: z.string(), price: z.coerce.number(), duration_minutes: z.number(), status: z.string() });
export type PublicBookingPage = z.infer<typeof pageSchema>;
export type BookingReceipt = z.infer<typeof receiptSchema>;
export function publicBookingError(code: string): string {
  if (code === "23P01") return "Esse horário acabou de ser ocupado. Escolha outro horário.";
  if (code === "22023") return "Confira os dados e escolha novamente o serviço e o horário.";
  return "Não foi possível confirmar. Confira sua conexão antes de tentar novamente.";
}
export function serviceProfessionals(page: PublicBookingPage, serviceId: string) {
  return page.professionals.filter((professional) => page.professional_services.some((link) => link.barber_id === professional.id && link.service_id === serviceId));
}
