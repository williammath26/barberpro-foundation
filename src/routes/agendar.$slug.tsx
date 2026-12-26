import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient, useQueryErrorResetBoundary, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CalendarCheck2, CheckCircle2, Clock3, ShieldCheck } from "lucide-react";
import { getPublicPage, getPublicSlots, createPublicAppointment } from "@/lib/public-booking.functions";
import { appointmentSchema, daySchema, serviceProfessionals, slugSchema, type BookingReceipt, type PublicBookingPage } from "@/lib/public-booking";
import { localDate, localTime } from "@/lib/agenda-rules";
import { formatBRL, formatDuration } from "@/lib/service-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const pageOptions = (slug: string) => queryOptions({
  queryKey: ["public-booking-page", slug],
  queryFn: async () => {
    const page = await getPublicPage({ data: slug });
    if (!page) throw notFound();
    return page;
  },
  retry: false,
});
export const Route = createFileRoute("/agendar/$slug")({
  loader: async ({ params, context }) => {
    if (!slugSchema.safeParse(params.slug).success) throw notFound();
    await context.queryClient.ensureQueryData(pageOptions(params.slug));
  },
  pendingComponent: () => <main className="mx-auto max-w-2xl p-8" role="status">Carregando agendamento...</main>,
  notFoundComponent: () => <main className="mx-auto max-w-2xl p-8"><h1 className="text-2xl font-bold">Link de agendamento indisponível</h1><p className="my-4 text-muted-foreground">Confira o link com o estabelecimento. Ele pode estar incorreto ou desativado.</p><Link to="/">Conhecer o Agendaaê</Link></main>,
  errorComponent: () => <PublicPageError />,
  head: () => ({ meta: [
    { title: "Agende seu atendimento — Agendaaê" },
    { name: "description", content: "Escolha serviço, profissional e horário e agende sem criar conta." },
    { property: "og:title", content: "Agende seu atendimento — Agendaaê" },
    { property: "og:description", content: "Seu próximo atendimento, de um jeito simples." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: PublicBooking,
});
function PublicPageError() {
  const router = useRouter();
  const boundary = useQueryErrorResetBoundary();
  return <main className="mx-auto max-w-2xl p-8"><h1 className="text-2xl font-bold">Agendamento temporariamente indisponível</h1><p className="my-4">Não foi possível carregar os serviços. Confira sua conexão e tente novamente.</p><Button onClick={() => { boundary.reset(); router.invalidate(); }}>Tentar novamente</Button></main>;
}
function PublicBooking() {
  const { slug } = Route.useParams();
  const { data: page } = useSuspenseQuery(pageOptions(slug));
  return <BookingForm key={slug} page={page} />;
}
function BookingForm({ page }: { page: PublicBookingPage }) {
  const { establishment } = page;
  const queryClient = useQueryClient();
  const fetchSlots = useServerFn(getPublicSlots);
  const book = useServerFn(createPublicAppointment);
  const [serviceId, setServiceId] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [date, setDate] = useState(() => localDate(new Date(), establishment.timezone));
  const [startsAt, setStartsAt] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const service = page.services.find((item) => item.id === serviceId);
  const professionals = serviceProfessionals(page, serviceId);
  const professional = professionals.find((item) => item.id === professionalId);
  const slots = useQuery({
    queryKey: ["public-booking-slots", establishment.slug, serviceId, professionalId, date],
    queryFn: () => fetchSlots({ data: { slug: establishment.slug, serviceId, professionalId, date } }),
    enabled: !!service && !!professional && daySchema.safeParse(date).success && !receipt,
    staleTime: 0,
    retry: false,
  });
  const selectedSlot = slots.data?.find((slot) => slot.starts_at === startsAt);
  const booking = useMutation({
    mutationFn: (input: Parameters<typeof book>[0]) => book(input),
    retry: false,
    onSuccess: async (result) => {
      if (result.ok) {
        setReceipt(result.receipt);
        setFullName(""); setPhone(""); setMessage("");
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["public-booking-slots", establishment.slug] }),
          queryClient.invalidateQueries({ queryKey: ["agenda"] }),
        ]);
      } else {
        setMessage(result.message);
        setStartsAt("");
        await slots.refetch();
      }
    },
    onError: () => setMessage("Não recebemos a confirmação. Antes de tentar novamente, confira com o estabelecimento se sua reserva foi registrada."),
  });
  function resetChoice() { setStartsAt(""); setMessage(""); }
  const dateLabel = (instant: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: establishment.timezone, day: "numeric", month: "long", year: "numeric" }).format(new Date(instant));
  return <main className="min-h-screen bg-background px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex items-center gap-2 text-primary"><CalendarCheck2 className="size-6" /><span className="font-display text-lg font-bold">Agendaaê.</span><span className="ml-auto text-xs text-muted-foreground">AGENDAMENTO ONLINE</span></div>
      <header className="mb-8"><p className="mb-2 text-sm font-medium text-primary">SEU PRÓXIMO MOMENTO DE CUIDADO</p><h1 className="text-3xl font-bold sm:text-4xl">{establishment.name}</h1><p className="mt-3 text-muted-foreground">Escolha seu atendimento. A gente simplifica o resto.</p></header>
      {receipt ? <section className="rounded-2xl border bg-card p-6 sm:p-8" aria-live="polite">
        <CheckCircle2 className="mb-4 size-12 text-primary" /><h2 className="text-2xl font-bold">Agendamento realizado!</h2><p className="mt-2 text-muted-foreground">Sua reserva foi registrada no estabelecimento.</p>
        <dl className="my-6 grid gap-4 sm:grid-cols-2"><div><dt className="text-sm text-muted-foreground">Serviço</dt><dd className="font-semibold">{service?.name}</dd></div><div><dt className="text-sm text-muted-foreground">Profissional</dt><dd className="font-semibold">{professional?.display_name}</dd></div><div><dt className="text-sm text-muted-foreground">Data e horário</dt><dd className="font-semibold">{dateLabel(receipt.starts_at)} às {localTime(receipt.starts_at, establishment.timezone)}</dd></div><div><dt className="text-sm text-muted-foreground">Valor e duração</dt><dd className="font-semibold">{formatBRL(receipt.price)} · {formatDuration(receipt.duration_minutes)}</dd></div></dl>
        <p className="break-all text-xs text-muted-foreground">Código da reserva: {receipt.id}</p><p className="mt-4 text-sm text-muted-foreground">Guarde os detalhes. Para alterar ou cancelar, fale diretamente com o estabelecimento. Não enviamos confirmação por mensagem.</p>
      </section> : <form className="space-y-6" onSubmit={(event) => {
        event.preventDefault();
        if (booking.isPending) return;
        const parsed = appointmentSchema.safeParse({ slug: establishment.slug, serviceId, professionalId, startsAt, fullName, phone });
        if (!parsed.success) { setMessage(parsed.error.issues[0]?.message ?? "Confira os dados."); return; }
        if (!selectedSlot || slots.isFetching) { setMessage("Escolha um horário disponível."); return; }
        setMessage(""); booking.mutate({ data: parsed.data });
      }}>
        <fieldset disabled={booking.isPending} className="space-y-6">
          <section className="rounded-2xl border bg-card p-6 sm:p-8"><h2 className="mb-5 text-lg font-bold">1. Escolha seu atendimento</h2>
            <Label htmlFor="public-service">Serviço</Label><Select value={serviceId} onValueChange={(value) => { setServiceId(value); setProfessionalId(""); resetChoice(); }}><SelectTrigger id="public-service" className="mt-2"><SelectValue placeholder="Selecione um serviço" /></SelectTrigger><SelectContent>{page.services.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} · {formatBRL(item.price)} · {formatDuration(item.duration_minutes)}</SelectItem>)}</SelectContent></Select>
            {!page.services.length && <p className="mt-3 text-sm text-muted-foreground">Este estabelecimento ainda não tem serviços disponíveis para agendamento.</p>}
            {service?.description && <p className="mt-3 text-sm text-muted-foreground">{service.description}</p>}
            <div className="mt-5"><Label htmlFor="public-professional">Profissional</Label><Select value={professionalId} disabled={!service} onValueChange={(value) => { setProfessionalId(value); resetChoice(); }}><SelectTrigger id="public-professional" className="mt-2"><SelectValue placeholder="Selecione um profissional" /></SelectTrigger><SelectContent>{professionals.map((item) => <SelectItem key={item.id} value={item.id}>{item.display_name}</SelectItem>)}</SelectContent></Select></div>
            {service && !professionals.length && <p className="mt-3 text-sm text-muted-foreground">Nenhum profissional disponível para este serviço. Escolha outro serviço.</p>}
          </section>
          <section className="rounded-2xl border bg-card p-6 sm:p-8"><h2 className="mb-5 text-lg font-bold">2. Encontre seu horário</h2><Label htmlFor="public-date">Data</Label><Input id="public-date" type="date" className="mt-2 max-w-xs" value={date} min={localDate(new Date(), establishment.timezone)} required onChange={(event) => { setDate(event.target.value); resetChoice(); }} /><p className="mt-2 text-xs text-muted-foreground">Horários no fuso do estabelecimento: {establishment.timezone}.</p>
            {!professional && <p className="mt-5 text-sm text-muted-foreground">Escolha o serviço e o profissional para consultar horários.</p>}
            {professional && slots.isFetching && <p className="mt-5 text-sm" role="status">Consultando horários...</p>}
            {professional && slots.isError && <div role="alert" className="mt-5"><p>Não foi possível carregar os horários.</p><Button type="button" variant="outline" className="mt-3" onClick={() => slots.refetch()}>Tentar consultar novamente</Button></div>}
            {professional && !slots.isFetching && !slots.isError && slots.data?.length === 0 && <p className="mt-5 text-sm text-muted-foreground">Nenhum horário disponível nesta data. Escolha outro dia.</p>}
            {professional && !slots.isFetching && !slots.isError && <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-5" role="group" aria-label="Horários disponíveis">{slots.data?.map((slot) => <Button key={slot.starts_at} type="button" variant={startsAt === slot.starts_at ? "default" : "outline"} aria-pressed={startsAt === slot.starts_at} onClick={() => { setStartsAt(slot.starts_at); setMessage(""); }}>{localTime(slot.starts_at, establishment.timezone)}</Button>)}</div>}
          </section>
          <section className="rounded-2xl border bg-card p-6 sm:p-8"><h2 className="mb-5 text-lg font-bold">3. Seus dados e confirmação</h2><div className="grid gap-5 sm:grid-cols-2"><div><Label htmlFor="public-name">Nome</Label><Input id="public-name" className="mt-2" autoComplete="name" required minLength={2} maxLength={150} value={fullName} onChange={(event) => setFullName(event.target.value)} /></div><div><Label htmlFor="public-phone">Telefone com DDD</Label><Input id="public-phone" className="mt-2" type="tel" autoComplete="tel" required maxLength={32} placeholder="(11) 99999-9999" value={phone} onChange={(event) => setPhone(event.target.value)} /></div></div>
            {selectedSlot && service && professional && <div className="mt-6 rounded-xl bg-muted p-4 text-sm"><p className="font-semibold">{service.name} com {professional.display_name}</p><p className="mt-1">{dateLabel(selectedSlot.starts_at)} às {localTime(selectedSlot.starts_at, establishment.timezone)}</p><p className="mt-2 flex items-center gap-2"><Clock3 className="size-4" />{formatDuration(service.duration_minutes)} · {formatBRL(service.price)}</p></div>}
            <p className="mt-5 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Seu nome e telefone serão compartilhados apenas com o estabelecimento para organizar este atendimento. Você não precisa criar uma conta.</p>
            {message && <p className="mt-4 text-sm text-destructive" role="alert">{message}</p>}
            <Button type="submit" className="mt-6 w-full" disabled={!selectedSlot || slots.isFetching || booking.isPending}>{booking.isPending ? "Confirmando agendamento..." : "Confirmar agendamento"}</Button>
          </section>
        </fieldset>
      </form>}
      <footer className="mt-8 text-center text-xs text-muted-foreground">Agendamentos simples, com Agendaaê.</footer>
    </div>
  </main>;
}
