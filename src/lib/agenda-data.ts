import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { dayRange } from "./agenda-rules";

export function agendaShops(userId: string) {
  return queryOptions({
    queryKey: ["agenda-shops", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_memberships")
        .select("role, barbershop:barbershops(id, name, timezone)")
        .eq("user_id", userId)
        .eq("is_active", true);
      if (error) throw error;
      return data.filter((m) => m.barbershop);
    },
  });
}

export function agendaDay(
  shopId: string,
  date: string,
  timezone: string,
  userId: string,
  role: string,
) {
  return queryOptions({
    queryKey: ["agenda-day", userId, shopId, date, timezone, role],
    queryFn: async () => {
      const range = dayRange(date, timezone);
      let barbersQuery = supabase
        .from("barbers")
        .select("*")
        .eq("barbershop_id", shopId)
        .eq("is_active", true)
        .order("display_name");
      if (role === "barber") barbersQuery = barbersQuery.eq("profile_id", userId);
      const [appointments, barbers, services, links, hours, customers] = await Promise.all([
        supabase
          .from("appointments")
          .select(
            "*, customer:customers(full_name), barber:barbers(display_name), service:services(name)",
          )
          .eq("barbershop_id", shopId)
          .lt("starts_at", range.ends_at)
          .gt("ends_at", range.starts_at)
          .order("starts_at")
          .limit(500),
        barbersQuery,
        supabase
          .from("services")
          .select("*")
          .eq("barbershop_id", shopId)
          .eq("is_active", true)
          .order("name"),
        supabase
          .from("barber_services")
          .select("barber_id, service_id")
          .eq("barbershop_id", shopId),
        supabase
          .from("working_hours")
          .select("barber_id, weekday, start_time, end_time")
          .eq("barbershop_id", shopId),
        supabase
          .from("customers")
          .select("id, full_name")
          .eq("barbershop_id", shopId)
          .order("full_name")
          .limit(1000),
      ]);
      for (const result of [appointments, barbers, services, links, hours, customers])
        if (result.error) throw result.error;
      return {
        appointments: appointments.data ?? [],
        barbers: barbers.data ?? [],
        services: services.data ?? [],
        links: links.data ?? [],
        hours: hours.data ?? [],
        customers: customers.data ?? [],
      };
    },
  });
}

export function agendaBusy(
  userId: string,
  shopId: string,
  barberId: string,
  date: string,
  timezone: string,
) {
  return queryOptions({
    queryKey: ["agenda-busy", userId, shopId, barberId, date, timezone],
    staleTime: 0,
    queryFn: async () => {
      const range = dayRange(date, timezone);
      const { data, error } = await supabase.rpc("get_barber_busy_slots", {
        _barber_id: barberId,
        _from: range.starts_at,
        _to: range.ends_at,
      });
      if (error) throw error;
      return data;
    },
  });
}
