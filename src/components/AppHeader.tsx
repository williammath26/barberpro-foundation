import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Moon, Sun } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { MyMembership } from "@/hooks/use-my-barbershops";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme-provider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Cabeçalho compartilhado do painel com o indicador do estabelecimento ativo. */
export function AppHeader({ shops, activeShopId, onSelectShop }: { shops: MyMembership[]; activeShopId: string; onSelectShop: (shopId: string) => void; }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const activeShop = shops.find((m) => m.barbershop?.id === activeShopId)?.barbershop ?? null;

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-border/70 bg-background/85 px-4 py-3 backdrop-blur-2xl sm:px-6">
      <Link to="/painel" search={activeShopId ? { shop: activeShopId } : {}} className="group flex items-center gap-2.5 rounded-md font-display text-[1.15rem] font-extrabold tracking-[-0.055em] text-foreground transition-opacity hover:opacity-75">
        <span className="grid size-8 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"><span className="text-sm">A</span></span>
        Agendaaê<span className="-ml-2 text-primary">.</span>
      </Link>
      <div className="flex items-center gap-1.5 sm:gap-2">
        {activeShop && shops.length > 1 && (
          <Select value={activeShopId} onValueChange={onSelectShop}>
            <SelectTrigger className="h-9 w-36 rounded-xl border-border/70 bg-card/80 text-xs font-medium shadow-none sm:w-56 sm:text-sm" aria-label="Estabelecimento ativo" data-testid="active-shop-switcher">
              <SelectValue placeholder="Estabelecimento" />
            </SelectTrigger>
            <SelectContent>{shops.map((m) => <SelectItem key={m.barbershop?.id} value={m.barbershop?.id ?? ""}>{m.barbershop?.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {activeShop && shops.length <= 1 && (
          <span className="max-w-36 truncate rounded-xl border border-border/70 bg-card/80 px-3 py-2 text-xs font-medium text-muted-foreground sm:max-w-none sm:text-sm" data-testid="active-shop-indicator">
            {activeShop.name}
          </span>
        )}
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"} title={theme === "dark" ? "Modo claro" : "Modo escuro"} data-testid="theme-toggle">
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
        <Button variant="ghost" size="sm" onClick={signOut} className="rounded-xl px-3 text-muted-foreground hover:text-foreground" data-testid="sign-out-button">
          Sair
        </Button>
      </div>
    </header>
  );
}
