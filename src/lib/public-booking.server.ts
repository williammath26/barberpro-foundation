import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { pageSchema, receiptSchema, publicBookingError, type appointmentSchema, type slotsSchema } from "./public-booking";
import { z } from "zod";

// Fresh, sessionless publishable client: never forward the caller's bearer token.
function publicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Agendamento temporariamente indisponível.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}
export async function readPublicPage(slug: string) {
  const { data, error } = await publicClient().rpc("get_public_booking_page", { _slug: slug });
  if (error?.code === "22023") return null;
  if (error) throw new Error("Não foi possível carregar o agendamento. Tente novamente.");
  return pageSchema.parse(data);
}
export async function readPublicSlots(input: z.infer<typeof slotsSchema>) {
  const { data, error } = await publicClient().rpc("get_public_available_slots", { _slug: input.slug, _service_id: input.serviceId, _barber_id: input.professionalId, _date: input.date });
  if (error) throw new Error("Não foi possível consultar os horários. Confira o serviço, profissional e a data.");
  return data ?? [];
}
export async function bookPublicAppointment(input: z.infer<typeof appointmentSchema>) {
  const { data, error } = await publicClient().rpc("create_public_appointment", { _slug: input.slug, _service_id: input.serviceId, _barber_id: input.professionalId, _starts_at: input.startsAt, _full_name: input.fullName, _phone: input.phone });
  if (error) return { ok: false as const, code: error.code, message: publicBookingError(error.code) };
  return { ok: true as const, receipt: receiptSchema.parse(data) };
}
