import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowUpRight, CalendarDays, Plus, Sparkles, Users, BriefcaseBusiness } from "lucide-react";
import { CreateBarbershopForm } from "@/components/CreateBarbershopForm";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({
    meta: [
      { title: "Painel — Agendaaê" },
      { name: "description", content: "Painel do seu estabelecimento no Agendaaê." },
      { property: "og:title", content: "Painel — Agendaaê" },
      { property: "og:description", content: "Painel do seu estabelecimento no Agendaaê." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Painel,
});

const ROLE_LABEL: Record<string, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  barber: "Profissional",
  receptionist: "Recepcionista",
};

function Painel() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const name = (user.user_metadata?.["full_name"] as string | undefined) || user.email;

  const [creating, setCreating] = useState(false);
  const shops = useQuery({
    queryKey: ["my-barbershops", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_memberships")
        .select("role, barbershop:barbershops(id, name, phone, address)")
        .eq("user_id", user.id)
        .eq("is_active", true);
      if (error) throw error;
      return data;
    },
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border/70 bg-background/85 px-5 py-4 backdrop-blur-2xl sm:px-8">
        <Link to="/" className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-foreground"><span className="grid size-8 place-items-center rounded-xl bg-primary text-primary-foreground">A</span>Agendaaê<span className="-ml-2 text-primary">.</span></Link>
        <Button variant="ghost" size="sm" className="rounded-xl" onClick={signOut}>Sair</Button>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <span className="inline-flex items-center gap-2 text-[10px] font-bold tracking-[.16em] text-primary"><Sparkles className="size-3.5" /> SEU ESPAÇO DE TRABALHO</span>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Olá, {name}!</h1>
            <p className="mt-2 text-sm text-muted-foreground">Tudo pronto para organizar sua rotina?</p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card/70 px-4 py-3 text-xs text-muted-foreground shadow-sm backdrop-blur-xl"><CalendarDays className="size-4 text-primary" /> Sua agenda começa aqui</div>
        </div>
        {shops.isLoading ? (
          <div className="rounded-3xl border border-border/70 bg-card/70 p-8 text-sm text-muted-foreground shadow-sm">Carregando seus estabelecimentos...</div>
        ) : shops.isError ? (
          <div className="rounded-3xl border border-destructive/30 bg-card p-8 text-sm text-destructive">Não foi possível carregar seus estabelecimentos.</div>
        ) : !shops.data?.length || creating ? (
          <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card p-6 shadow-[0_20px_60px_-35px_rgba(36,91,96,.25)] sm:p-9">
            <div className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-primary/5 blur-3xl" />
            <div className="relative max-w-2xl">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-secondary text-primary"><BriefcaseBusiness className="size-5" /></span>
              <h2 className="mt-5 font-display text-2xl font-bold tracking-tight">{shops.data?.length ? "Novo estabelecimento" : "Vamos configurar seu espaço?"}</h2>
              <p className="mb-7 mt-2 text-sm leading-6 text-muted-foreground">Cadastre seu estabelecimento para começar a organizar serviços, profissionais e horários. Quem cria se torna o proprietário.</p>
              <CreateBarbershopForm onDone={() => setCreating(false)} />
              {creating && <Button variant="ghost" className="mt-3 rounded-xl" onClick={() => setCreating(false)}>Cancelar</Button>}
            </div>
          </section>
        ) : (
          <section>
            <div className="mb-5 flex items-center justify-between gap-4">
              <div><h2 className="font-display text-xl font-bold tracking-tight">Seus estabelecimentos</h2><p className="mt-1 text-xs text-muted-foreground">Acesse o espaço que deseja gerenciar.</p></div>
              <Button onClick={() => setCreating(true)} className="rounded-xl"><Plus className="mr-1 size-4" /> Novo</Button>
            </div>
            <ul className="grid gap-4 md:grid-cols-2">
              {shops.data.map((m) => m.barbershop && (
                <li key={m.barbershop.id} className="group relative overflow-hidden rounded-3xl border border-border/70 bg-card p-6 shadow-[0_14px_40px_-32px_rgba(36,91,96,.35)] transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_22px_45px_-30px_rgba(36,91,96,.35)]">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-11 place-items-center rounded-2xl bg-secondary text-primary"><BriefcaseBusiness className="size-5" /></span>
                    <span className="rounded-full bg-secondary px-3 py-1.5 text-[10px] font-bold text-secondary-foreground">{ROLE_LABEL[m.role]}</span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold tracking-tight">{m.barbershop.name}</h3>
                  <p className="mt-1 min-h-5 text-xs text-muted-foreground">{m.barbershop.address || m.barbershop.phone || "Sem endereço cadastrado"}</p>
                  <div className="mt-6 grid grid-cols-3 gap-2 border-t border-border/70 pt-5">
                    <Button asChild size="sm" variant="outline" className="rounded-xl px-2 text-xs"><Link to="/servicos">Serviços</Link></Button>
                    <Button asChild size="sm" variant="outline" className="rounded-xl px-2 text-xs"><Link to="/barbeiros"><Users className="mr-1 size-3.5" />Equipe</Link></Button>
                    <Button asChild size="sm" className="rounded-xl px-2 text-xs"><Link to="/agenda" search={{ shop: m.barbershop.id }}>Agenda <ArrowUpRight className="ml-1 size-3.5" /></Link></Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
