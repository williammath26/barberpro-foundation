import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, CalendarCheck2, Check, Clock3, Layers3, ShieldCheck, Sparkles, Users, WalletCards } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Agendaaê — Sua rotina, no ritmo certo" },
      { name: "description", content: "Organize serviços, profissionais e horários em um só lugar com o Agendaaê." },
      { property: "og:title", content: "Agendaaê — Sua rotina, no ritmo certo" },
      { property: "og:description", content: "Agendamentos simples para negócios que cuidam de pessoas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: CalendarCheck2, title: "Agenda sem confusão", text: "Visualize seus horários e acompanhe os compromissos do dia com clareza.", className: "feature-card--large" },
  { icon: Users, title: "Equipe organizada", text: "Cadastre profissionais e mantenha a rotina de todos no mesmo lugar.", className: "" },
  { icon: Layers3, title: "Serviços sob controle", text: "Defina serviços, duração e valores sem planilhas espalhadas.", className: "" },
  { icon: Clock3, title: "Mais tempo para atender", text: "Menos mensagens para organizar horários. Mais atenção ao seu cliente.", className: "feature-card--wide" },
];

function Index() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <Link to="/" className="brand-mark" aria-label="Agendaaê início">
          <span className="brand-symbol"><CalendarCheck2 className="size-5" /></span>
          <span>Agendaaê<span className="brand-period">.</span></span>
        </Link>
        <nav className="landing-nav" aria-label="Navegação principal">
          <a href="#recursos">Recursos</a>
          <a href="#como-funciona">Como funciona</a>
        </nav>
        <div className="landing-header-actions">
          <Link to="/auth" className="landing-login">Entrar</Link>
          <Button asChild className="landing-header-cta"><Link to="/auth">Começar agora <ArrowUpRight className="size-4" /></Link></Button>
        </div>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles className="size-3.5" /> ORGANIZAÇÃO QUE ACOMPANHA SEU RITMO</div>
          <h1>Seu negócio em dia.<br /><span>Sua cabeça tranquila.</span></h1>
          <p className="hero-description">Agendamentos, profissionais e serviços em um só lugar. Uma rotina mais leve para você cuidar do que realmente importa: seus clientes.</p>
          <div className="hero-actions">
            <Button asChild className="hero-primary"><Link to="/auth">Organizar minha agenda <ArrowRight className="size-4" /></Link></Button>
            <a href="#recursos" className="hero-secondary">Conhecer recursos <span>↓</span></a>
          </div>
          <div className="hero-proof"><span className="proof-check"><Check className="size-3.5" /></span><span>Simples de começar. Fácil de acompanhar.</span></div>
        </div>

        <div className="hero-visual" aria-label="Prévia ilustrativa do painel Agendaaê">
          <div className="hero-orbit hero-orbit--one" />
          <div className="hero-orbit hero-orbit--two" />
          <div className="floating-note floating-note--top"><span className="note-dot" /> Agenda organizada <strong>●</strong></div>
          <div className="dashboard-preview glass-panel">
            <div className="preview-topbar"><div className="preview-brand"><span className="preview-brand-icon"><CalendarCheck2 className="size-3.5" /></span> Agendaaê</div><span className="preview-avatar">MW</span></div>
            <div className="preview-heading"><div><span className="preview-kicker">QUARTA-FEIRA, 21 DE DEZEMBRO</span><h3>Bom dia! 👋</h3><p>Veja o que está acontecendo hoje.</p></div><span className="preview-date">21 <small>DEZ</small></span></div>
            <div className="preview-stats">
              <div><span>Agendamentos</span><strong>12</strong><small>para hoje</small></div>
              <div><span>Profissionais</span><strong>04</strong><small>na equipe</small></div>
              <div><span>Próximo horário</span><strong>09:30</strong><small>em instantes</small></div>
            </div>
            <div className="preview-agenda-head"><strong>Próximos horários</strong><span>Ver agenda ↗</span></div>
            <div className="preview-appointment"><span className="appointment-time">09:30</span><span className="appointment-line" /><span className="appointment-avatar avatar-a">LC</span><span className="appointment-info"><strong>Larissa Costa</strong><small>Design de sobrancelhas</small></span><span className="appointment-status">Confirmado</span></div>
            <div className="preview-appointment"><span className="appointment-time">10:15</span><span className="appointment-line appointment-line--muted" /><span className="appointment-avatar avatar-b">RM</span><span className="appointment-info"><strong>Rafael Mendes</strong><small>Corte + finalização</small></span><span className="appointment-status">Confirmado</span></div>
          </div>
          <div className="floating-note floating-note--bottom"><span className="floating-check"><Check className="size-3.5" /></span><span><strong>Tudo no lugar</strong><small>Um dia mais leve começa aqui.</small></span></div>
        </div>
      </section>

      <section className="trust-strip" id="como-funciona">
        <span>FEITO PARA NEGÓCIOS QUE CUIDAM DE PESSOAS</span>
        <div><span>Estética</span><i /> <span>Bem-estar</span><i /> <span>Barbearias</span><i /> <span>Atendimento</span></div>
      </section>

      <section className="features-section" id="recursos">
        <div className="section-intro">
          <span className="eyebrow">MENOS CORRERIA, MAIS CONTROLE</span>
          <h2>O essencial para sua rotina<br /><span>fluir melhor.</span></h2>
          <p>Ferramentas simples, conectadas em uma experiência feita para facilitar o seu dia.</p>
        </div>
        <div className="features-grid">
          {features.map(({ icon: Icon, title, text: description, className }, index) => (
            <article className={`feature-card ${className}`} key={title}>
              <div className="feature-card-top"><span className="feature-icon"><Icon className="size-5" /></span><span className="feature-index">0{index + 1}</span></div>
              <div><h3>{title}</h3><p>{description}</p></div>
              <ArrowUpRight className="feature-arrow size-5" />
            </article>
          ))}
          <article className="feature-card feature-card--dark">
            <div className="feature-card-top"><span className="feature-icon feature-icon--light"><ShieldCheck className="size-5" /></span><span className="feature-index">05</span></div>
            <div><h3>Seu espaço, suas regras.</h3><p>Informações organizadas por estabelecimento, com acesso para cada pessoa da equipe.</p></div>
            <span className="dark-card-decoration"><WalletCards className="size-20" /></span>
          </article>
        </div>
      </section>

      <section className="closing-cta">
        <div className="closing-glow" />
        <span className="eyebrow">UM PASSO DE CADA VEZ</span>
        <h2>Que tal deixar sua rotina<br />mais <span>leve a partir de hoje?</span></h2>
        <p>Comece a organizar seus horários e tenha tudo em um só lugar.</p>
        <Button asChild className="closing-button"><Link to="/auth">Começar com Agendaaê <ArrowUpRight className="size-4" /></Link></Button>
      </section>

      <footer className="landing-footer">
        <div className="footer-main">
          <div className="footer-brand-block"><Link to="/" className="brand-mark"><span className="brand-symbol"><CalendarCheck2 className="size-5" /></span><span>Agendaaê<span className="brand-period">.</span></span></Link><p>Seu tempo, sua agenda,<br />tudo organizado.</p></div>
          <div className="footer-links"><span>PRODUTO</span><a href="#recursos">Recursos</a><a href="#como-funciona">Como funciona</a></div>
          <div className="footer-links"><span>ACESSO</span><Link to="/auth">Entrar</Link><Link to="/auth">Criar conta</Link></div>
          <div className="footer-note"><span>UMA ROTINA MAIS LEVE</span><p>Feito para quem faz<br />acontecer todos os dias.</p></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Agendaaê. Todos os direitos reservados.</span><span>Organize. Atenda. Evolua.</span></div>
      </footer>
    </main>
  );
}
