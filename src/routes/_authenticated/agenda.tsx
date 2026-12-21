import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { agendaBusy, agendaDay, agendaShops } from "@/lib/agenda-data";
import { availableSlots, bookingError, localDate, localTime } from "@/lib/agenda-rules";
import { formatBRL } from "@/lib/service-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

type Status = Database["public"]["Enums"]["appointment_status"];
const statusLabels: Record<Status, string> = {
  scheduled: "Agendado",
  confirmed: "Confirmado",
  completed: "Concluído",
  cancelled: "Cancelado",
  no_show: "Não compareceu",
};

function safeDate(value: string | undefined, timezone: string) {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T12:00:00Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value)
      return value;
  }
  return localDate(new Date(), timezone);
}

export const Route = createFileRoute("/_authenticated/agenda")({
  validateSearch: (search: Record<string, unknown>): { shop?: string; date?: string } => ({
    ...(typeof search["shop"] === "string" ? { shop: search["shop"] } : {}),
    ...(typeof search["date"] === "string" ? { date: search["date"] } : {}),
  }),
  loaderDeps: ({ search }) => ({ shop: search.shop, date: search.date }),
  loader: async ({ context, deps }) => {
    const shops = await context.queryClient.ensureQueryData(agendaShops(context.user.id));
    const membership = shops.find((m) => m.barbershop?.id === deps.shop) ?? shops[0];
    if (membership?.barbershop) {
      const shop = membership.barbershop;
      await context.queryClient.ensureQueryData(
        agendaDay(
          shop.id,
          safeDate(deps.date, shop.timezone),
          shop.timezone,
          context.user.id,
          membership.role,
        ),
      );
    }
  },
  pendingComponent: () => <p className="p-8 text-muted-foreground">Carregando agenda...</p>,
  errorComponent: () => <AgendaError />,
  notFoundComponent: () => (
    <p className="p-8">
      Agenda não encontrada. <Link to="/painel">Voltar ao painel</Link>
    </p>
  ),
  head: () => ({
    meta: [
      { title: "Agenda — BarberPro" },
      {
        name: "description",
        content: "Consulte horários disponíveis e organize os atendimentos do seu estabelecimento.",
      },
      { property: "og:title", content: "Agenda — BarberPro" },
      {
        property: "og:description",
        content: "Consulte horários disponíveis e organize os atendimentos do seu estabelecimento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Agenda,
});

function AgendaError() {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="font-display text-3xl font-bold">Agenda indisponível</h1>
      <p className="my-4 text-muted-foreground">
        Não foi possível carregar os dados do estabelecimento. Nenhum atendimento foi alterado.
      </p>
      <div className="flex gap-3">
        <Button onClick={() => router.invalidate()}>Tentar novamente</Button>
        <Button variant="outline" asChild>
          <Link to="/painel">Voltar ao painel</Link>
        </Button>
      </div>
    </main>
  );
}

function Agenda() {
  const { user } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: shops } = useSuspenseQuery(agendaShops(user.id));
  const membership = shops.find((m) => m.barbershop?.id === search.shop) ?? shops[0];
  const shop = membership?.barbershop;
  const date = safeDate(search.date, shop?.timezone ?? "America/Fortaleza");
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border px-6 py-4">
        <Link to="/painel" className="font-display text-xl font-bold">
          Barber<span className="text-accent">Pro</span>
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">
        <Link to="/painel" className="text-sm text-muted-foreground">
          ← Voltar ao painel
        </Link>
        <h1 className="mt-2 font-display text-4xl font-bold">Agenda</h1>
        <p className="mt-2 text-muted-foreground">
          Organize o dia e encontre o próximo horário livre.
        </p>
        {!shop || !membership ? (
          <div className="mt-8 rounded-lg border border-border p-6">
            Cadastre seu estabelecimento no{" "}
            <Link to="/painel" className="underline">
              painel
            </Link>{" "}
            para começar.
          </div>
        ) : (
          <>
            <div className="mt-8 grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="agenda-shop">Estabelecimento</Label>
                <select
                  id="agenda-shop"
                  className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3"
                  value={shop.id}
                  onChange={(e) =>
                    navigate({ search: (prev) => ({ ...prev, shop: e.target.value }) })
                  }
                >
                  {shops.map(
                    (m) =>
                      m.barbershop && (
                        <option key={m.barbershop.id} value={m.barbershop.id}>
                          {m.barbershop.name}
                        </option>
                      ),
                  )}
                </select>
              </div>
              <div>
                <Label htmlFor="agenda-date">Dia</Label>
                <Input
                  id="agenda-date"
                  className="mt-2"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value)
                      void navigate({ search: (prev) => ({ ...prev, date: e.target.value }) });
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Horários no fuso {shop.timezone}. Cada pessoa vê apenas os atendimentos que tem
                permissão para consultar.
              </p>
            </div>
            <AgendaDay
              key={`${shop.id}:${date}`}
              shopId={shop.id}
              date={date}
              timezone={shop.timezone}
              userId={user.id}
              role={membership.role}
            />
          </>
        )}
      </main>
    </div>
  );
}

function AgendaDay({
  shopId,
  date,
  timezone,
  userId,
  role,
}: {
  shopId: string;
  date: string;
  timezone: string;
  userId: string;
  role: string;
}) {
  const queryClient = useQueryClient();
  const { data, isFetching } = useSuspenseQuery(agendaDay(shopId, date, timezone, userId, role));
  const canBook = ["owner", "admin", "receptionist"].includes(role);
  const canUpdate = canBook || role === "barber";
  const [barberId, setBarberId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [selected, setSelected] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const barber = data.barbers.find((b) => b.id === barberId);
  const offered = data.services.filter((s) =>
    data.links.some((l) => l.barber_id === barberId && l.service_id === s.id),
  );
  const service = offered.find((s) => s.id === serviceId);
  const busyOptions = agendaBusy(userId, shopId, barberId, date, timezone);
  const busy = useQuery({
    ...busyOptions,
    queryFn: async (context) => {
      if (!busyOptions.queryFn) throw new Error("Consulta de disponibilidade indisponível.");
      const intervals = await busyOptions.queryFn(context);
      try {
        window.__lovableEvents?.track?.("project.agenda_availability_consulted", {
          busy_interval_count: intervals.length,
        });
      } catch {
        // Optional analytics must never interrupt availability or appointments.
      }
      return intervals;
    },
    enabled: Boolean(barber && service),
    refetchOnWindowFocus: true,
  });
  const slots =
    barber && service && busy.isSuccess && !busy.isFetching && !isFetching
      ? availableSlots(
          date,
          timezone,
          service.duration_minutes,
          data.hours.filter((h) => h.barber_id === barber.id),
          busy.data,
          Date.now(),
        )
      : [];

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["agenda-day"] }),
      queryClient.invalidateQueries({ queryKey: ["agenda-busy"] }),
      queryClient.invalidateQueries({ queryKey: ["customer-history"] }),
    ]);
  }
  const save = useMutation({
    mutationFn: async () => {
      if (!canBook || !barber || !service || !data.customers.some((c) => c.id === customerId))
        throw new Error("Selecione cliente, profissional e serviço.");
      // Re-read occupancy before saving; the database EXCLUDE constraint is the final concurrency guard.
      const freshBusy = await queryClient.fetchQuery(busyOptions);
      const slot = availableSlots(
        date,
        timezone,
        service.duration_minutes,
        data.hours.filter((h) => h.barber_id === barber.id),
        freshBusy,
        Date.now(),
      ).find((s) => s.starts_at === selected);
      if (!slot) {
        try {
          window.__lovableEvents?.track?.("project.agenda_booking_conflict", {
            stage: "availability_recheck",
          });
        } catch {
          // Analytics is best-effort; preserve the booking error.
        }
        throw new Error("O horário não está mais disponível. Atualize e escolha outro.");
      }
      const { error } = await supabase
        .from("appointments")
        .insert({
          barbershop_id: shopId,
          barber_id: barber.id,
          customer_id: customerId,
          service_id: service.id,
          ...slot,
          price: service.price,
          duration_minutes: service.duration_minutes,
          status: "scheduled",
          notes: notes.trim() || null,
        });
      if (error) throw error;
    },
    onSuccess: async () => {
      try {
        window.__lovableEvents?.track?.("project.agenda_appointment_booked", {});
      } catch {
        // Analytics cannot turn a saved appointment into a failed operation.
      }
      setSelected("");
      setNotes("");
      setFormError("");
      toast.success("Atendimento registrado.");
      await refresh();
    },
    onError: async (error) => {
      if (error && typeof error === "object" && "code" in error && error.code === "23P01") {
        try {
          window.__lovableEvents?.track?.("project.agenda_booking_conflict", {
            stage: "database",
          });
        } catch {
          // Preserve the original conflict handling if analytics is unavailable.
        }
      }
      setFormError(error instanceof Error ? error.message : bookingError(error));
      setSelected("");
      await refresh();
    },
  });
  const update = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Status }) => {
      if (!canUpdate) throw new Error("Você não tem permissão para alterar esse atendimento.");
      const { data: changed, error } = await supabase
        .from("appointments")
        .update({ status })
        .eq("id", id)
        .eq("barbershop_id", shopId)
        .select("id");
      if (error) throw error;
      if (!changed.length) throw new Error("Atendimento não encontrado ou sem permissão.");
    },
    onSuccess: async (_result, variables) => {
      if (variables.status === "cancelled") {
        try {
          window.__lovableEvents?.track?.("project.agenda_appointment_cancelled", {});
        } catch {
          // A confirmed cancellation stays successful without analytics.
        }
      }
      toast.success("Status atualizado.");
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : bookingError(error)),
  });
  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section
        className="rounded-lg border border-border bg-card p-5 sm:p-6"
        aria-labelledby="availability-title"
      >
        <h2 id="availability-title" className="font-display text-2xl font-bold">
          Horários disponíveis
        </h2>
        {!canBook && (
          <p className="mt-3 text-sm text-muted-foreground">
            Você pode consultar disponibilidade. Proprietário, administrador e recepcionista
            registram atendimentos.
          </p>
        )}
        <div className="mt-5 grid gap-4">
          <div>
            <Label htmlFor="booking-barber">Profissional</Label>
            <select
              id="booking-barber"
              className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3"
              value={barberId}
              disabled={save.isPending}
              onChange={(e) => {
                setBarberId(e.target.value);
                setServiceId("");
                setSelected("");
                setFormError("");
              }}
            >
              <option value="">Escolha um profissional</option>
              {data.barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.display_name}
                </option>
              ))}
            </select>
            {!data.barbers.length && (
              <p className="mt-2 text-sm text-muted-foreground">
                Nenhum profissional ativo disponível para você.
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="booking-service">Serviço</Label>
            <select
              id="booking-service"
              className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3"
              value={serviceId}
              disabled={!barber || save.isPending}
              onChange={(e) => {
                setServiceId(e.target.value);
                setSelected("");
              }}
            >
              <option value="">Escolha um serviço</option>
              {offered.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.duration_minutes} min · {formatBRL(s.price)}
                </option>
              ))}
            </select>
            {barber && !offered.length && (
              <p className="mt-2 text-sm text-muted-foreground">
                Este profissional não tem serviços ativos vinculados.
              </p>
            )}
          </div>
          {service && (
            <div>
              <p className="mb-3 text-sm text-muted-foreground">
                Inícios a cada 15 minutos, com tempo suficiente para o serviço. Folgas e
                atendimentos ocupados não aparecem.
              </p>
              {busy.isPending || busy.isFetching || isFetching ? (
                <p role="status">Consultando horários...</p>
              ) : busy.isError ? (
                <div role="alert">
                  <p className="text-destructive">
                    Não foi possível consultar a disponibilidade. Não é seguro agendar agora.
                  </p>
                  <Button variant="outline" className="mt-3" onClick={() => busy.refetch()}>
                    Consultar novamente
                  </Button>
                </div>
              ) : !slots.length ? (
                <p className="rounded-md bg-secondary p-4 text-sm">
                  Não há horários livres neste dia para esse serviço.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {slots.map((slot) => (
                    <Button
                      key={slot.starts_at}
                      type="button"
                      variant={selected === slot.starts_at ? "default" : "outline"}
                      aria-pressed={selected === slot.starts_at}
                      disabled={save.isPending}
                      onClick={() => {
                        setSelected(slot.starts_at);
                        setFormError("");
                      }}
                    >
                      {localTime(slot.starts_at, timezone)}
                    </Button>
                  ))}
                </div>
              )}
              <Button
                className="mt-3"
                size="sm"
                variant="ghost"
                disabled={save.isPending || busy.isFetching}
                onClick={() => {
                  setSelected("");
                  void refresh();
                }}
              >
                Atualizar horários
              </Button>
            </div>
          )}
          {canBook && (
            <form
              className="grid gap-4 border-t border-border pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <div>
                <Label htmlFor="booking-customer">Cliente</Label>
                <select
                  id="booking-customer"
                  required
                  className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3"
                  value={customerId}
                  disabled={save.isPending}
                  onChange={(e) => setCustomerId(e.target.value)}
                >
                  <option value="">Escolha um cliente</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
                {!data.customers.length && (
                  <p className="mt-2 text-sm">
                    Cadastre um cliente em{" "}
                    <Link to="/clientes" className="underline">
                      Clientes
                    </Link>{" "}
                    antes de agendar.
                  </p>
                )}
                {data.customers.length === 1000 && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Exibindo os primeiros 1.000 clientes por nome.
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="booking-notes">Observações (opcional)</Label>
                <Textarea
                  id="booking-notes"
                  className="mt-2"
                  maxLength={1000}
                  value={notes}
                  disabled={save.isPending}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              {selected && service && (
                <p className="text-sm">
                  Selecionado: <strong>{localTime(selected, timezone)}</strong> ·{" "}
                  {service.duration_minutes} min · {formatBRL(service.price)}
                </p>
              )}
              {formError && (
                <p role="alert" className="text-sm text-destructive">
                  {formError}
                </p>
              )}
              <Button
                type="submit"
                disabled={
                  !selected ||
                  !slots.some((s) => s.starts_at === selected) ||
                  !customerId ||
                  save.isPending
                }
              >
                {save.isPending ? "Registrando..." : "Registrar atendimento"}
              </Button>
              <p className="text-xs text-muted-foreground">
                O horário só fica reservado depois da confirmação. Se outra pessoa reservar antes,
                escolha outro horário.
              </p>
            </form>
          )}
        </div>
      </section>
      <section aria-labelledby="appointments-title">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="appointments-title" className="font-display text-2xl font-bold">
            Atendimentos do dia
          </h2>
          <Button size="sm" variant="outline" disabled={isFetching} onClick={() => refresh()}>
            Atualizar agenda
          </Button>
        </div>
        {update.isError && (
          <p role="alert" className="mb-4 text-sm text-destructive">
            {update.error instanceof Error ? update.error.message : bookingError(update.error)}
          </p>
        )}
        {!data.appointments.length ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-muted-foreground">
            Nenhum atendimento visível neste dia.
          </p>
        ) : (
          <ul className="grid gap-3">
            {data.appointments.map((a) => (
              <li key={a.id} className="rounded-lg border border-border bg-card p-5">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-semibold">
                    {localTime(a.starts_at, timezone)} – {localTime(a.ends_at, timezone)}
                  </p>
                  <Badge variant={a.status === "cancelled" ? "secondary" : "outline"}>
                    {statusLabels[a.status]}
                  </Badge>
                </div>
                <h3 className="mt-3 font-semibold">{a.customer?.full_name ?? "Cliente"}</h3>
                <p className="text-sm text-muted-foreground">
                  {a.barber?.display_name ?? "Profissional"} · {a.service?.name ?? "Serviço"}
                </p>
                <p className="mt-1 text-sm">
                  {formatBRL(a.price)} · {a.duration_minutes} min
                </p>
                {a.notes && (
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {a.notes}
                  </p>
                )}
                {canUpdate && ["scheduled", "confirmed"].includes(a.status) && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {a.status === "scheduled" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ id: a.id, status: "confirmed" })}
                      >
                        Confirmar
                      </Button>
                    )}
                    {Date.parse(a.starts_at) <= Date.now() && (
                      <>
                        <Button
                          size="sm"
                          disabled={update.isPending}
                          onClick={() => update.mutate({ id: a.id, status: "completed" })}
                        >
                          Concluir
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={update.isPending}
                          onClick={() => update.mutate({ id: a.id, status: "no_show" })}
                        >
                          Não compareceu
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={update.isPending}
                      onClick={() => {
                        if (window.confirm("Cancelar este atendimento e liberar o horário?"))
                          update.mutate({ id: a.id, status: "cancelled" });
                      }}
                    >
                      Cancelar atendimento
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.appointments.length === 500 && (
          <p className="mt-4 text-sm text-muted-foreground">
            Exibindo os primeiros 500 atendimentos do dia.
          </p>
        )}
      </section>
    </div>
  );
}
