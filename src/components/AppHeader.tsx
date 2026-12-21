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
    <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-border/80 bg-background/90 px-4 py-3 backdrop-blur-md sm:px-6">
      <Link to="/painel" search={activeShopId ? { shop: activeShopId } : {}} className="rounded-lg font-display text-xl font-bold tracking-tight transition-opacity hover:opacity-80">
        Agenda<span className="text-primary">aê</span>
      </Link>
      <div className="flex items-center gap-2 sm:gap-3">
        {activeShop && shops.length > 1 && (
          <Select value={activeShopId} onValueChange={onSelectShop}>
            <SelectTrigger className="w-36 rounded-xl bg-card sm:w-56" aria-label="Estabelecimento ativo" data-testid="active-shop-switcher">
              <SelectValue placeholder="Escolher estabelecimento" />
            </SelectTrigger>
            <SelectContent>{shops.map((m) => <SelectItem key={m.barbershop?.id} value={m.barbershop?.id ?? ""}>{m.barbershop?.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {activeShop && shops.length <= 1 && <span className="max-w-36 truncate rounded-full border border-border/70 bg-card px-3 py-1.5 text-xs font-semibold text-foreground sm:max-w-none sm:text-sm" data-testid="active-shop-indicator">{activeShop.name}</span>}
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"} title={theme === "dark" ? "Modo claro" : "Modo escuro"} data-testid="theme-toggle">
          {theme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </Button>
        <Button variant="outline" size="sm" onClick={signOut} data-testid="sign-out-button">Sair</Button>
      </div>
    </header>
  );
}
