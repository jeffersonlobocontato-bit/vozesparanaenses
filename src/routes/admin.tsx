import { createFileRoute, Outlet, Link, useNavigate, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Sun, Moon, Wallet, Home, Inbox, NotebookPen, Columns3, Radio, Map as MapIcon, Bot, BookOpen, Megaphone, UserRound, Newspaper, BarChart3, Info, ExternalLink, KeyRound, LogOut, LayoutDashboard, Instagram, Activity, MessageSquareText, MapPinned, Users, Eye } from "lucide-react";
import { getExternalBrowser } from "@/lib/external-supabase-browser";
import { Logo } from "@/components/Logo";
import { situacao, type Assinatura } from "@/lib/custos";
import { marcarNavegadorDaEquipe } from "@/lib/cookie-consent";
import { podeAbrir, type Papel } from "@/lib/papeis";
import { TemaAdminProvider, useTemaAdmin } from "@/lib/admin-tema";
import temaCss from "@/styles/admin-tema.css?raw";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({ meta: [{ title: "Painel Editorial — Vozes Paranaenses" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminLayout,
});

function AdminLayout() {
  const nav = useNavigate();
  const loc = useLocation();
  const [state, setState] = useState<"loading" | "anon" | "ok" | "forbidden">("loading");
  const [email, setEmail] = useState<string | null>(null);
  const [papel, setPapel] = useState<Papel | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = await getExternalBrowser();
      const { data: sess } = await sb.auth.getSession();
      if (!alive) return;
      if (!sess.session) {
        setState("anon");
        if (loc.pathname !== "/admin/login" && loc.pathname !== "/admin/reset-password") {
          nav({ to: "/admin/login", replace: true });
        }
        return;
      }
      setEmail(sess.session.user.email ?? null);
      const uid = sess.session.user.id;
      const [{ data: isAdmin }, { data: isEditor }, { data: isViewer }] = await Promise.all([
        sb.rpc("has_role", { _user_id: uid, _role: "admin" }),
        sb.rpc("has_role", { _user_id: uid, _role: "editor" }),
        sb.rpc("has_role", { _user_id: uid, _role: "viewer" }),
      ]);
      if (!alive) return;
      const p: Papel | null = isAdmin ? "admin" : isEditor ? "editor" : isViewer ? "viewer" : null;
      if (!p) {
        setState("forbidden");
        return;
      }
      setPapel(p);
      setState("ok");
      // Consulta só abre as páginas de informação; Usuários só para admin.
      if (!podeAbrir(p, loc.pathname) && loc.pathname !== "/admin/login") {
        nav({ to: "/admin/painel", replace: true });
        return;
      }
      marcarNavegadorDaEquipe();
      if (loc.pathname === "/admin/login") nav({ to: "/admin", replace: true });
    })();
    return () => { alive = false; };
  }, [loc.pathname, nav]);

  if (loc.pathname === "/admin/login" || loc.pathname === "/admin/reset-password") {
    return <Outlet />;
  }

  if (state === "loading") {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Carregando painel…</div>;
  }
  if (state === "forbidden") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-lg font-semibold">Acesso negado</p>
        <p className="text-sm text-muted-foreground">Sua conta ({email}) não tem permissão editorial.</p>
        <button
          onClick={async () => { const sb = await getExternalBrowser(); await sb.auth.signOut(); nav({ to: "/admin/login", replace: true }); }}
          className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
        >Sair</button>
      </div>
    );
  }
  if (state !== "ok" || !papel) return null;
  if (!podeAbrir(papel, loc.pathname)) return null;

  const sair = async () => { const sb = await getExternalBrowser(); await sb.auth.signOut(); nav({ to: "/admin/login", replace: true }); };
  return (
    <TemaAdminProvider>
      {(tema) => (
        <div className="vz-admin md:flex" data-tema={tema}>
          <style>{temaCss}</style>
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" />
          <AdminSidebar email={email} papel={papel} onSair={sair} />
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
            <div className="mx-auto max-w-[1680px]">
              {papel === "viewer" && (
                <p className="mb-4 flex items-center gap-2 rounded-lg px-3 py-2 text-xs" style={{ background: "var(--vz-bg3)", color: "var(--vz-t1)" }}>
                  <Eye className="h-3.5 w-3.5" /> Acesso de consulta: você vê os painéis e números, mas não altera nada.
                </p>
              )}
              <AvisoInstagramDesconectado />
              <Outlet />
            </div>
          </main>
        </div>
      )}
    </TemaAdminProvider>
  );
}

/** Faixa vermelha em todas as páginas quando a conta do Instagram cai no Zernio
 * (o robô marca os posts da fila com CONTA_DESCONECTADA e para de tentar). */
function AvisoInstagramDesconectado() {
  const [motivo, setMotivo] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const ver = async () => {
      try {
        const sb = await getExternalBrowser();
        const { data } = await sb.from("instagram_posts").select("erro").eq("status", "agendado")
          .like("erro", "CONTA_DESCONECTADA%").limit(1).maybeSingle();
        if (alive) setMotivo((data as { erro?: string } | null)?.erro ?? null);
      } catch { /* sem acesso à tabela (papel Consulta): não mostra */ }
    };
    ver();
    const t = setInterval(ver, 120_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  if (!motivo) return null;
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 text-sm"
      style={{ background: "color-mix(in srgb, var(--vz-bad) 14%, transparent)", color: "var(--vz-bad)" }}>
      <Instagram className="h-4 w-4 shrink-0" />
      <strong>O Instagram @vozesparanaenses está desconectado no Zernio — nada está sendo publicado.</strong>
      <span style={{ color: "var(--vz-t1)" }}>Reconecte a conta no Zernio (Conexões › Instagram › Reconectar) com o login da @vozesparanaenses. Os posts da fila saem sozinhos depois.</span>
    </div>
  );
}

type ItemNav = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; exact?: boolean; badge?: "materias" | "notas" | "custos" };

// Menu agrupado pelo trabalho do dia: primeiro o que pede decisão (revisão),
// depois a configuração do pipeline, os produtos pagos e o site.
const GRUPOS: { titulo: string; itens: ItemNav[] }[] = [
  {
    titulo: "Redação",
    itens: [
      { to: "/admin/painel", label: "Painel", icon: LayoutDashboard },
      { to: "/admin", label: "Matérias", icon: Inbox, exact: true, badge: "materias" },
      { to: "/admin/notas-cidades", label: "Notas das cidades", icon: NotebookPen, badge: "notas" },
      { to: "/admin/colunas", label: "Colunas", icon: Columns3 },
    ],
  },
  {
    titulo: "Pipeline",
    itens: [
      { to: "/admin/pipeline", label: "Pipeline ao vivo", icon: Activity },
      { to: "/admin/fontes", label: "Fontes", icon: Radio },
      { to: "/admin/regioes", label: "Regiões e cotas", icon: MapIcon },
      { to: "/admin/agentes", label: "Agentes IA", icon: Bot },
      { to: "/admin/memoria-editorial", label: "Memória editorial", icon: BookOpen },
    ],
  },
  {
    titulo: "Negócios",
    itens: [
      { to: "/admin/anuncios", label: "Anúncios", icon: Megaphone },
      { to: "/admin/vitrine-pessoal", label: "Vitrine Pessoal", icon: UserRound },
      { to: "/admin/cobertura", label: "Cobertura", icon: MapPinned },
      { to: "/admin/imprensa-clientes", label: "Portal Imprensa", icon: Newspaper },
    ],
  },
  {
    titulo: "Operação",
    itens: [
      { to: "/admin/instagram", label: "Instagram", icon: Instagram },
      { to: "/admin/resumo-regional", label: "Resumo por região", icon: MessageSquareText },
      { to: "/admin/custos", label: "Custos", icon: Wallet, badge: "custos" },
    ],
  },
  {
    titulo: "Site",
    itens: [
      { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
      { to: "/admin/sobre", label: "Página Sobre", icon: Info },
    ],
  },
  {
    titulo: "Conta",
    itens: [
      { to: "/admin/usuarios", label: "Usuários", icon: Users },
    ],
  },
];

function AdminSidebar({ email, papel, onSair }: { email: string | null; papel: Papel; onSair: () => void }) {
  const grupos = GRUPOS.map((g) => ({ ...g, itens: g.itens.filter((it) => podeAbrir(papel, it.to)) })).filter((g) => g.itens.length);
  const loc = useLocation();
  const [badges, setBadges] = useState<{ materias: number; notas: number; custos: number }>({ materias: 0, notas: 0, custos: 0 });

  // Contadores da revisão: atualiza ao trocar de página e a cada 2 min.
  useEffect(() => {
    let alive = true;
    const carregar = async () => {
      const sb = await getExternalBrowser();
      const [m, n, a] = await Promise.all([
        sb.from("generated_articles").select("*", { count: "exact", head: true }).eq("status", "rascunho"),
        sb.from("coluna_cidade_notas").select("*", { count: "exact", head: true }).eq("status", "revisao"),
        sb.from("assinaturas").select("*"),
      ]);
      // Custos: assinaturas vencidas, com saldo baixo ou vencendo em até 7 dias.
      const custos = a.error ? 0 : ((a.data ?? []) as Assinatura[]).filter((x) => situacao(x).nivel <= 2).length;
      if (alive) setBadges({ materias: m.count ?? 0, notas: n.count ?? 0, custos });
    };
    carregar();
    const t = setInterval(carregar, 120_000);
    return () => { alive = false; clearInterval(t); };
  }, [loc.pathname]);

  const { tema, alternar } = useTemaAdmin();
  const inicial = (email ?? "?").slice(0, 2).toUpperCase();
  return (
    <aside className="sticky top-0 z-30 md:h-screen md:w-[248px] md:shrink-0" style={{ background: "var(--vz-bg1)", borderRight: "1px solid var(--vz-line)", borderBottom: "1px solid var(--vz-line)" }}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 px-4 py-3 md:py-5">
          <Logo size="sm" variant={tema === "escuro" ? "white" : "blue"} withLink={false} />
          <a href="/" target="_blank" rel="noreferrer" title="Abrir o site (modo editor)"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs" style={{ color: "var(--vz-t1)" }}>
            <Home className="h-3.5 w-3.5" /> Site <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <nav className="flex gap-4 overflow-x-auto px-3 pb-3 text-sm md:flex-1 md:flex-col md:gap-4 md:overflow-y-auto md:pb-6">
          {grupos.map((g) => (
            <div key={g.titulo} className="flex shrink-0 gap-1 md:flex-col md:gap-0.5">
              <p className="hidden px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] md:block" style={{ color: "var(--vz-t2)" }}>{g.titulo}</p>
              {g.itens.map((it) => {
                const n = it.badge ? badges[it.badge] : 0;
                const Icon = it.icon;
                return (
                  <Link
                    key={it.to}
                    to={it.to}
                    activeOptions={it.exact ? { exact: true } : undefined}
                    className="vz-nav flex items-center gap-3 whitespace-nowrap rounded-[9px] px-2.5 py-2 font-semibold transition"
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1">{it.label}</span>
                    {n > 0 && (
                      <span className="rounded-full px-[7px] py-px text-[11px] font-bold tabular-nums" style={{ background: "color-mix(in srgb, var(--vz-warn) 15%, transparent)", color: "var(--vz-warn)" }}>{n}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
          <button type="button" onClick={alternar} className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold md:hidden" style={{ color: "var(--vz-t1)" }}>
            {tema === "escuro" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {tema === "escuro" ? "Fundo claro" : "Fundo escuro"}
          </button>
          <button onClick={onSair} className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 md:hidden" style={{ color: "var(--vz-t1)" }}>
            <LogOut className="h-4 w-4" /> Sair
          </button>
        </nav>

        <div className="hidden flex-col gap-2 p-3 text-xs md:flex" style={{ borderTop: "1px solid var(--vz-line)" }}>
          <button type="button" onClick={alternar} aria-pressed={tema === "claro"}
            className="inline-flex min-h-[36px] items-center justify-center gap-2 rounded-[9px] px-2 text-[13px] font-semibold"
            style={{ background: "var(--vz-bg2)", border: "1px solid var(--vz-line)", color: "var(--vz-t0)" }}>
            {tema === "escuro" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{tema === "escuro" ? "Fundo claro" : "Fundo escuro"}
          </button>
          <div className="flex items-center gap-2.5 rounded-xl p-2.5" style={{ background: "var(--vz-bg2)", border: "1px solid var(--vz-line)" }}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-extrabold" style={{ background: "var(--vz-acc)", color: "var(--vz-on-acc)" }}>{inicial}</span>
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-bold" style={{ color: "var(--vz-t0)" }}>{email}</span>
              <span style={{ color: "var(--vz-t1)" }}>{papel === "admin" ? "Administrador" : papel === "editor" ? "Editor" : "Consulta"}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <Link to="/admin/senha" className="inline-flex flex-1 items-center justify-center gap-1 rounded-[9px] px-2 py-1.5 font-semibold" style={{ border: "1px solid var(--vz-line2)", color: "var(--vz-t0)" }}>
              <KeyRound className="h-3.5 w-3.5" /> Senha
            </Link>
            <button onClick={onSair} className="inline-flex flex-1 items-center justify-center gap-1 rounded-[9px] px-2 py-1.5 font-semibold" style={{ border: "1px solid var(--vz-line2)", color: "var(--vz-t0)" }}>
              <LogOut className="h-3.5 w-3.5" /> Sair
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
