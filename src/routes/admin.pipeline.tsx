import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Volume2, VolumeX, Maximize2, Minimize2, Play, Radio, FileBarChart2, X, Sun, Moon, Download, CheckCheck, Clock3, CircleDollarSign, Activity, Users,
} from "lucide-react";
import { getExternalBrowser } from "@/lib/external-supabase-browser";
import { AGENDA_076, horaBrtAgora, type JobCron } from "@/lib/pipeline-agenda";
import { situacao, type Assinatura } from "@/lib/custos";
import {
  CIDADES_MAPA, ETAPAS, PARANA_VIEWBOX, POLO_DA_REGIAO, ciclosDoDia, cicloAtual, estadoDasEtapas, horaHoje, horasPoupadas,
  relatorioDoCiclo, rotuloHora, tocarPlim, type Ciclo, type EstadoEtapa, type EtapaId, type Evento, type Relatorio,
} from "@/lib/pipeline-ao-vivo";

export const Route = createFileRoute("/admin/pipeline")({
  component: PipelineAoVivo,
});

// Identidade visual da sala de controle (dez/2026): estrutura do template Vela
// (superfícies em camadas, linhas finas translúcidas, três tons de texto, cor de
// estado com versão suave) com o laranja da Vozes como acento. Tema escuro
// (padrão, TV) e claro, por variáveis CSS — as cores abaixo são só referências.
const C = {
  fundo: "var(--vz-bg0)", menu: "var(--vz-bg1)", painel: "var(--vz-bg2)", ativo: "var(--vz-bg3)",
  linha: "var(--vz-line)", linha2: "var(--vz-line2)",
  txt: "var(--vz-t0)", mut: "var(--vz-t1)", fraco: "var(--vz-t2)", apaga: "var(--vz-mute)",
  laranja: "var(--vz-acc)", laranja2: "var(--vz-acc2)", sobreLaranja: "var(--vz-on-acc)",
  verde: "var(--vz-ok)", ambar: "var(--vz-warn)", vermelho: "var(--vz-bad)", azul: "var(--vz-info)",
  sombra: "var(--vz-shadow)",
};
/** Versão suave de uma cor (fundo de selo, quadro de ícone). */
const suave = (cor: string, pct: number) => `color-mix(in srgb, ${cor} ${pct}%, transparent)`;

const PARANA_D = "m 397.01257,499.66114 -5.24,-0.03 -0.33,0.44 -1.74,0.24 -0.76,-0.07 -0.11,-0.39 -1.57,0.57 -1.35,1.43 -3.35,2.13 -1.44,-0.16 -1.23,-0.62 -3.13,-2.6 -1.03,-0.39 -0.76,-0.01 -2.84,0.73 -2.33,0.17 -0.81,-0.03 -1.42,-0.76 -1.11,0.14 -1.53,0.65 -0.59,1.47 -0.73,0.87 -1.87,0.98 -3.57,-0.41 -2,1.15 -0.72,0.77 -0.69,1.59 0.85,2.99 -0.87,0.86 -0.92,0.02 -0.75,0.38 -0.17,0.49 -1.33,-1.89 -4.25,0.13 -3.76,-0.43 -1.58,-1.18 -0.16,-0.41 -1.03,-0.63 -4.26,-0.36 -5.29,-1.68 -2.34,0.57 -2.69,-0.03 -2.02,-1.41 -0.32,-0.51 -1.06,-0.24 -0.53,-0.01 -0.71,0.37 -3.63,-0.02 0,0 -0.22,-1.21 -2.53,-4.18 0.02,-2.59 -0.99,-2.88 -3.42,-2.37 -1.09,1.13 -2.12,-0.11 -1.1,0.43 -1.07,0.9 -1.46,-1.08 -0.82,0.06 -0.28,-2.2 0.66,-1.57 1.07,-1.27 1.22,-2.18 0.06,-0.34 -0.49,-0.75 0.02,-1.24 0.9,-3.64 1.26,-3.02 -0.25,-2.3 1.28,-2.38 -0.21,-1.02 -0.84,-0.88 -0.31,-1.6 0.66,-1.06 0.79,-0.54 0,0 2.38,-1.56 0.36,-0.82 1.57,-7.92 0.33,-0.35 1.11,-0.32 1.66,-1.01 0.67,-0.68 1.45,-3.56 -0.02,-1.15 0.93,-2.33 1.11,-0.82 5.41,-2.27 0,0 3.26,-2.29 3.83,0.65 4.01,-0.11 3.27,0.29 1.21,-0.62 0.35,-0.6 0.73,-0.37 1.17,0.29 1.48,0.78 2.52,0.46 2.64,1.09 1.31,0.13 1.07,-0.54 2.58,-0.01 0.78,1 1.75,0.84 3.51,0.8 0.63,0.51 0.71,1.32 1.73,0.07 0.42,-0.34 1.65,0.15 0.66,0.54 5.31,0.13 2.97,-0.85 1.13,1.55 3.59,2.83 0.89,1.76 0.01,2.74 -0.39,0.58 -0.16,0.81 0.38,1.84 1.3,1.51 -0.08,1.76 -0.36,0.56 1.49,3 1.21,1.15 0.67,0.28 0.5,0.68 -0.05,0.89 0.92,1.97 0.6,0.29 0.25,0.44 -0.25,1.05 -1.27,2.13 0.32,2.04 0.6,0.38 1.01,0.21 2.38,-0.12 3.42,-0.53 0.5,0.39 1.58,-0.19 1.59,0.13 1.61,1.26 -0.14,0.41 -0.89,0.65 -0.69,3.3 0.35,0.78 1.07,0.53 0.65,-0.85 1.1,-2.76 0.76,-0.17 2.14,0.58 -0.4,1.95 0.73,3.3 1.42,0.58 0.16,1.32 0,0 -1.35,1.02 -0.61,1.48 -0.55,-0.12 0.27,-1.94 1.44,-0.95 -1.41,0.28 -0.89,0.49 -0.87,-0.02 -0.34,-0.39 -0.57,-0.17 -0.54,0.37 -0.28,0.93 0.52,0.8 -0.73,0.96 -0.3,0.1 -2.48,-0.53 -0.79,-0.54 -0.45,0.12 -0.18,0.9 0.34,0.37 1.61,0.56 1.4,-0.25 2.13,0.6 0.27,0.48 -0.97,0.68 -1.54,2.78 -1.24,0.77 -2.42,0.57 -0.2,0.45 2.95,-0.2 0.15,1.19 z";

const ESTILOS = `
.vzp[data-tema="escuro"]{--vz-bg0:#0A0B0F;--vz-bg1:#0D0F15;--vz-bg2:#12141C;--vz-bg3:#1A1D27;--vz-line:rgba(255,255,255,.07);--vz-line2:rgba(255,255,255,.13);--vz-t0:#F3F4F8;--vz-t1:#9AA1B2;--vz-t2:#7C8396;--vz-mute:#3A3F4E;--vz-acc:#E29F65;--vz-acc2:#F2B98A;--vz-on-acc:#0A0B0F;--vz-ok:#33D493;--vz-warn:#EBCB5A;--vz-bad:#F76D7D;--vz-info:#56A8FF;--vz-shadow:0 18px 40px -22px rgba(0,0,0,.7);--vz-mapa:#1A1D27}
.vzp[data-tema="claro"]{--vz-bg0:#EEF0F4;--vz-bg1:#F6F7FA;--vz-bg2:#FFFFFF;--vz-bg3:#E9ECF2;--vz-line:rgba(17,20,32,.09);--vz-line2:rgba(17,20,32,.16);--vz-t0:#171A23;--vz-t1:#5A6173;--vz-t2:#646B7E;--vz-mute:#D3D7E0;--vz-acc:#B5642A;--vz-acc2:#9A5A26;--vz-on-acc:#FFFFFF;--vz-ok:#18795A;--vz-warn:#8A5F10;--vz-bad:#B23E36;--vz-info:#2F6FC0;--vz-shadow:0 14px 34px -18px rgba(20,24,40,.22);--vz-mapa:#E9ECF2}
.vzp{font-family:"Plus Jakarta Sans",system-ui,sans-serif;font-size:14px;background:var(--vz-bg0);color:var(--vz-t0);transition:background .25s,color .25s}
.vzp h1,.vzp h2,.vzp h3{font-family:"Plus Jakarta Sans",system-ui,sans-serif;margin:0}
.vz-mono{font-family:"JetBrains Mono",ui-monospace,monospace}
.vz-num{font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;line-height:1}
.vz-card{border-radius:14px;background:var(--vz-bg2);border:1px solid var(--vz-line);box-shadow:var(--vz-shadow)}
.vz-inset{border-radius:11px;background:var(--vz-bg1);border:1px solid var(--vz-line)}
.vz-grade4{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(max(260px,calc((100% - 54px)/4)),1fr))}
.vz-etapas{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(max(320px,calc((100% - 54px)/4)),1fr));grid-auto-rows:minmax(372px,auto)}
@keyframes vzPulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--vz-acc) 55%,transparent)}70%{box-shadow:0 0 0 8px transparent}100%{box-shadow:0 0 0 0 transparent}}
@keyframes vzBlink{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes vzScan{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@keyframes vzEntra{0%{opacity:0;transform:translateY(18px) scale(.98)}100%{opacity:1;transform:none}}
@keyframes vzVinheta{0%{opacity:0}8%{opacity:1}88%{opacity:1}100%{opacity:0}}
@keyframes vzNumero{0%{opacity:0;transform:scale(1.8)}25%{opacity:1;transform:scale(1)}85%{opacity:1}100%{opacity:0;transform:scale(.9)}}
@keyframes vzNovo{0%{background:color-mix(in srgb,var(--vz-acc) 24%,transparent)}100%{background:var(--vz-bg1)}}
.vz-pulse{animation:vzPulse 1.6s infinite}
.vz-blink{animation:vzBlink 1.1s infinite}
.vz-scan{animation:vzScan 1.8s linear infinite}
.vz-entra{animation:vzEntra .6s cubic-bezier(.16,1,.3,1) both}
.vz-novo{animation:vzNovo 2.4s ease-out both}
.vz-tv-oculto{cursor:none}
@media (prefers-reduced-motion: reduce){.vz-pulse,.vz-blink,.vz-scan,.vz-entra,.vz-novo{animation:none}}
`;

type Painel = {
  hoje: { coletadas: number; fatos: number; descartados: number; apuradas: number; redigidas: number; publicadas: number; automaticas: number; posts: number };
  revisao: number;
  fontes_ativas: number;
  instagram: { ativo: boolean | null; proximo: string | null; na_fila: number; grade: { tipo: string; classe: string | null; fundo: string | null; formato: string | null }[] };
  leitores: { agora: number; cidades_hoje: number; top: string[] };
  alertas: {
    http_falhas_1h: number; http_ultima_falha: string | null; http_total_1h?: number; http_ultima_jobs?: string | null; http_ultima_dns?: boolean;
    cron_falhas_24h: { job: string; n: number }[];
    fontes_paradas: { nome: string; ultimo: string | null }[]; fontes_paradas_total: number;
  };
};

type Editoria = { nome: string; total: number; ciclo: number };
type Replay = { ciclo: Ciclo; eventos: Evento[]; inicio: number; fim: number; comecouEm: number };
const REPLAY_SEG = 120;

const fmtHms = (d: Date) => d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour12: false });
const fmtHm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60;
  return (h ? String(h).padStart(2, "0") + ":" : "") + String(m).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
};
const txt = (v: unknown) => (typeof v === "string" ? v : "");
const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

function lerPref(chave: string): string | null {
  try { return localStorage.getItem(chave); } catch { return null; }
}
function gravarPref(chave: string, valor: string) {
  try { localStorage.setItem(chave, valor); } catch { /* sem storage */ }
}

/** Começo do dia de hoje em Brasília (ISO). */
function inicioDoDia(base = new Date()): string {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(base);
  return new Date(`${dia}T00:00:00-03:00`).toISOString();
}

function PipelineAoVivo() {
  const [jobs, setJobs] = useState<Pick<JobCron, "jobname" | "schedule">[]>(AGENDA_076);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [custoHoje, setCustoHoje] = useState<number | null>(null);
  const [params, setParams] = useState<Record<string, number>>({});
  const [assinaturas, setAssinaturas] = useState<Assinatura[]>([]);
  const [editoriasHoje, setEditoriasHoje] = useState<{ nome: string; publicado_em: string }[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const [replay, setReplay] = useState<Replay | null>(null);
  const [som, setSom] = useState(false);
  const [tema, setTema] = useState<"escuro" | "claro">("escuro");
  const [tv, setTv] = useState(false);
  const [cursorOculto, setCursorOculto] = useState(false);
  const [vinheta, setVinheta] = useState<{ nome: string; desde: number } | null>(null);
  const [cascata, setCascata] = useState(0);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const vistos = useRef<Set<string> | null>(null);
  const primeiraVista = useRef(new Map<string, number>());
  const cicloAnterior = useRef<{ inicio: number; ativo: boolean } | null>(null);

  useEffect(() => {
    setSom(lerPref("vz-pipeline-som") === "1");
    if (lerPref("vz-pipeline-tema") === "claro") setTema("claro");
  }, []);
  useEffect(() => { const i = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(i); }, []);

  // Grade de ciclos (cron) e janela do ciclo atual
  const ciclos = useMemo(() => ciclosDoDia(jobs), [jobs]);
  const agoraH = horaBrtAgora(new Date(agora));
  const situ = cicloAtual(ciclos, agoraH);
  const inicioCicloVivo = situ.atual ? horaHoje(situ.atual.inicio, new Date(agora)) : new Date(agora - 30 * 60_000);

  // ---------------------------------------------------------- carga
  const carregarEventos = useCallback(async (desde: Date) => {
    const sb = await getExternalBrowser();
    const { data, error } = await sb.rpc("pipeline_eventos", { p_desde: desde.toISOString() });
    if (error) throw new Error(/pipeline_eventos|does not exist|schema cache/i.test(error.message) ? "A migração 087 (pipeline ao vivo) ainda não foi aplicada no banco." : error.message);
    return (data ?? []) as Evento[];
  }, []);

  const carregarPainel = useCallback(async () => {
    try {
      const sb = await getExternalBrowser();
      const [p, c, pr, a, ed] = await Promise.all([
        sb.rpc("pipeline_painel"),
        sb.rpc("custos_resumo"),
        sb.from("custos_parametros").select("chave, valor"),
        sb.from("assinaturas").select("*"),
        sb.from("generated_articles").select("publicado_em, categoria:editorial_categories(nome)")
          .eq("status", "publicado").gte("publicado_em", inicioDoDia()).limit(1000),
      ]);
      if (p.error) throw new Error(p.error.message);
      setPainel(p.data as Painel);
      if (!c.error) setCustoHoje(Number((c.data as { hoje?: { total_brl?: number } })?.hoje?.total_brl ?? 0));
      if (!pr.error) setParams(Object.fromEntries(((pr.data ?? []) as { chave: string; valor: number }[]).map((x) => [x.chave, Number(x.valor)])));
      if (!a.error) setAssinaturas((a.data ?? []) as Assinatura[]);
      if (!ed.error) {
        type Linha = { publicado_em: string; categoria: { nome: string } | { nome: string }[] | null };
        setEditoriasHoje(((ed.data ?? []) as Linha[]).map((x) => {
          const cat = Array.isArray(x.categoria) ? x.categoria[0] : x.categoria;
          return { nome: cat?.nome ?? "Sem editoria", publicado_em: x.publicado_em };
        }));
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar o painel.");
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const sb = await getExternalBrowser();
        const { data, error } = await sb.rpc("pipeline_agenda");
        if (!error && data?.length) setJobs(data as JobCron[]);
      } catch { /* fica a grade de referência */ }
    })();
    carregarPainel();
    const i = setInterval(carregarPainel, 30_000);
    return () => clearInterval(i);
  }, [carregarPainel]);

  const inicioMs = inicioCicloVivo.getTime();
  useEffect(() => {
    if (replay) return;
    let vivo = true;
    const busca = async () => {
      try {
        const evs = await carregarEventos(new Date(inicioMs));
        if (vivo) { setEventos(evs); setErro(null); }
      } catch (e) { if (vivo) setErro(e instanceof Error ? e.message : "Erro ao carregar os eventos."); }
    };
    busca();
    const i = setInterval(busca, 5000);
    return () => { vivo = false; clearInterval(i); };
  }, [carregarEventos, inicioMs, replay]);

  // ---------------------------------------------------------- relógio da tela (ao vivo ou replay)
  const relogioReplay = replay
    ? replay.inicio + Math.max(0, Math.min(1, (agora - replay.comecouEm) / (REPLAY_SEG * 1000))) * (replay.fim - replay.inicio)
    : null;
  const agoraTela = new Date(relogioReplay ?? agora);
  const evsTela = replay ? replay.eventos.filter((e) => new Date(e.t).getTime() <= agoraTela.getTime()) : eventos;
  const inicioTela = replay ? new Date(replay.inicio) : inicioCicloVivo;
  const estados = estadoDasEtapas(evsTela, agoraTela, inicioTela);

  for (const e of evsTela) if (!primeiraVista.current.has(e.etapa + e.id)) primeiraVista.current.set(e.etapa + e.id, agora);

  // Som a cada matéria publicada
  useEffect(() => {
    const pubs = evsTela.filter((e) => e.etapa === "publicacao");
    if (vistos.current === null) { vistos.current = new Set(pubs.map((e) => e.id)); return; }
    const novas = pubs.filter((e) => !vistos.current!.has(e.id));
    novas.forEach((e) => vistos.current!.add(e.id));
    if (novas.length && som) {
      try {
        audio.current ??= new AudioContext();
        tocarPlim(audio.current);
      } catch { /* sem áudio */ }
    }
  }, [evsTela, som]);

  // Vinheta quando um ciclo começa; relatório quando ele termina (ao vivo)
  useEffect(() => {
    if (replay) return;
    const atual = situ.atual ? { inicio: situ.atual.inicio, ativo: situ.ativo } : null;
    const ant = cicloAnterior.current;
    cicloAnterior.current = atual;
    if (!ant || !atual) return;
    if (atual.ativo && (!ant.ativo || ant.inicio !== atual.inicio)) {
      setVinheta({ nome: `Ciclo ${situ.atual!.nome} · ${rotuloHora(situ.atual!.inicio)}`, desde: Date.now() });
    }
    if (ant.ativo && !atual.ativo && ant.inicio === atual.inicio) {
      setRelatorio(relatorioDoCiclo(`${situ.atual!.nome} · ${rotuloHora(situ.atual!.inicio)}`, eventos, params));
    }
  }, [situ.atual, situ.ativo, replay, eventos, params]);

  useEffect(() => {
    if (!vinheta) return;
    const t = setTimeout(() => { setVinheta(null); setCascata((c) => c + 1); }, 4200);
    return () => clearTimeout(t);
  }, [vinheta]);

  useEffect(() => {
    if (!replay) return;
    if (agora - replay.comecouEm >= REPLAY_SEG * 1000 + 1500 && !relatorio) {
      setRelatorio(relatorioDoCiclo(`${replay.ciclo.nome} · ${rotuloHora(replay.ciclo.inicio)} (replay)`, replay.eventos, params));
    }
  }, [agora, replay, relatorio, params]);

  useEffect(() => {
    if (!relatorio || !tv) return;
    const t = setTimeout(() => setRelatorio(null), 25_000);
    return () => clearTimeout(t);
  }, [relatorio, tv]);

  // ---------------------------------------------------------- ações
  const iniciarReplay = async () => {
    const alvo = situ.ultimoConcluido ?? situ.atual;
    if (!alvo) { setErro("Ainda não houve ciclo hoje para reproduzir."); return; }
    try {
      const ini = horaHoje(alvo.inicio, new Date(agora)).getTime();
      const fim = Math.min(Date.now(), horaHoje(alvo.fim, new Date(agora)).getTime() + 2 * 3600_000);
      const sb = await getExternalBrowser();
      const { data, error } = await sb.rpc("pipeline_eventos", { p_desde: new Date(ini).toISOString(), p_ate: new Date(fim).toISOString() });
      if (error) throw new Error(error.message);
      const evs = (data ?? []) as Evento[];
      if (!evs.length) { setErro(`O ciclo das ${rotuloHora(alvo.inicio)} não teve atividade para reproduzir.`); return; }
      vistos.current = new Set();
      primeiraVista.current = new Map();
      setRelatorio(null);
      setReplay({ ciclo: alvo, eventos: evs, inicio: ini, fim: Math.max(fim, new Date(evs[evs.length - 1].t).getTime()), comecouEm: Date.now() + 4200 });
      setVinheta({ nome: `Replay · ${alvo.nome} · ${rotuloHora(alvo.inicio)}`, desde: Date.now() });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível montar o replay.");
    }
  };
  const voltarAoVivo = () => { setReplay(null); vistos.current = null; setRelatorio(null); };

  const alternarSom = () => {
    const novo = !som;
    setSom(novo);
    gravarPref("vz-pipeline-som", novo ? "1" : "0");
    if (novo) { try { audio.current ??= new AudioContext(); tocarPlim(audio.current); } catch { /* sem áudio */ } }
  };
  const alternarTema = () => {
    const novo = tema === "escuro" ? "claro" : "escuro";
    setTema(novo);
    gravarPref("vz-pipeline-tema", novo);
  };

  const alternarTv = async () => {
    if (!tv) {
      setTv(true);
      try { await raiz.current?.requestFullscreen?.(); } catch { /* segue na tela fixa */ }
    } else {
      setTv(false);
      try { if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* ok */ }
    }
  };
  useEffect(() => {
    const sair = () => { if (!document.fullscreenElement) setTv(false); };
    document.addEventListener("fullscreenchange", sair);
    return () => document.removeEventListener("fullscreenchange", sair);
  }, []);
  useEffect(() => {
    if (!tv) { setCursorOculto(false); return; }
    let t = setTimeout(() => setCursorOculto(true), 3000);
    const mexeu = () => { setCursorOculto(false); clearTimeout(t); t = setTimeout(() => setCursorOculto(true), 3000); };
    window.addEventListener("mousemove", mexeu);
    return () => { clearTimeout(t); window.removeEventListener("mousemove", mexeu); };
  }, [tv]);

  // ---------------------------------------------------------- números
  const hoje = painel?.hoje;
  const horas = hoje ? horasPoupadas(hoje) : 0;
  const alertas = montarAlertas(painel, assinaturas);

  const editorias: Editoria[] = useMemo(() => {
    const ini = inicioTela.getTime();
    const m = new Map<string, Editoria>();
    for (const x of editoriasHoje) {
      const e = m.get(x.nome) ?? { nome: x.nome, total: 0, ciclo: 0 };
      e.total += 1;
      if (new Date(x.publicado_em).getTime() >= ini) e.ciclo += 1;
      m.set(x.nome, e);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [editoriasHoje, inicioTela]);

  const tituloCiclo = replay ? `Replay · ${replay.ciclo.nome} ${rotuloHora(replay.ciclo.inicio)}`
    : situ.ativo && situ.atual ? `Ciclo ${situ.atual.nome} ${rotuloHora(situ.atual.inicio)}`
    : situ.proximo ? `Próximo: ${situ.proximo.nome} ${rotuloHora(situ.proximo.inicio)}` : "Ciclos de hoje concluídos";
  const subCiclo = replay ? `Ciclo real em velocidade acelerada · ${fmtHms(agoraTela).slice(0, 5)}`
    : situ.ativo ? `Rodando há ${dur(agora - inicioCicloVivo.getTime())} · atualiza a cada 5 s`
    : situ.proximo ? `Começa em ${dur(horaHoje(situ.proximo.inicio, new Date(agora)).getTime() - agora)}${situ.ultimoConcluido ? ` · último ciclo: ${situ.ultimoConcluido.nome} ${rotuloHora(situ.ultimoConcluido.inicio)}` : ""}`
    : "O próximo ciclo começa amanhã cedo.";

  const conteudo = (
    <div
      ref={raiz}
      data-tema={tema}
      className={`vzp ${cursorOculto ? "vz-tv-oculto" : ""} ${tv ? "fixed inset-0 z-[200] overflow-auto" : "w-full overflow-hidden rounded-2xl"}`}
    >
      <style>{ESTILOS}</style>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" />

      {/* Barra superior */}
      <header className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-4 py-3 md:px-6" style={{ borderBottom: `1px solid ${C.linha}`, minHeight: 60 }}>
        <span className="inline-flex items-center gap-2 rounded-full px-3 py-1.5" style={{ background: suave(replay ? C.laranja : C.vermelho, 14), color: replay ? C.laranja : C.vermelho, fontSize: 12, fontWeight: 700, letterSpacing: ".06em" }}>
          <span className="vz-blink h-[7px] w-[7px] rounded-full" style={{ background: "currentColor" }} />{replay ? "REPLAY" : "AO VIVO"}
        </span>
        <span className="vz-mono" style={{ fontSize: 18, fontVariantNumeric: "tabular-nums" }}>{fmtHms(agoraTela)}</span>
        <span className="hidden sm:inline" style={{ fontSize: 13, color: C.mut }}>{agoraTela.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" })} · Brasília</span>
        <div className="flex-grow" />
        <span className="inline-flex items-center gap-2" style={{ fontSize: 13, color: C.mut }}>
          <Users className="h-4 w-4" aria-hidden="true" />
          <strong style={{ color: C.txt }}>{painel?.leitores.agora ?? "—"}</strong> leituras em 5 min · {painel?.leitores.cidades_hoje ?? 0} cidades hoje
        </span>
        <BotaoIcone onClick={alternarTema} rotulo={tema === "escuro" ? "Mudar para fundo claro" : "Mudar para fundo escuro"} pressionado={tema === "claro"}>
          {tema === "escuro" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}<span>{tema === "escuro" ? "Fundo claro" : "Fundo escuro"}</span>
        </BotaoIcone>
        <BotaoIcone onClick={alternarSom} rotulo={som ? "Desligar o som" : "Ligar o som"} pressionado={som}>
          {som ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}<span className="hidden lg:inline">{som ? "Som ligado" : "Som desligado"}</span>
        </BotaoIcone>
        <BotaoIcone onClick={alternarTv} rotulo={tv ? "Sair da tela cheia" : "Tela cheia"} pressionado={tv}>
          {tv ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}<span className="hidden lg:inline">{tv ? "Sair da tela cheia" : "Tela cheia"}</span>
        </BotaoIcone>
      </header>

      <main className="flex flex-col gap-[18px] px-4 pb-6 pt-5 md:px-6">
        {/* Cabeçalho da página */}
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <span style={{ fontSize: 13, color: C.mut }}>Pipeline <span style={{ color: C.fraco }}>/</span> <span style={{ color: C.txt, fontWeight: 600 }}>Ao vivo</span></span>
            <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.1 }}>{tituloCiclo}</h1>
            <span style={{ fontSize: 13, color: C.mut }}>{subCiclo}</span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            <div role="group" aria-label="Modo" className="flex gap-1 rounded-[11px] p-1" style={{ background: C.menu, border: `1px solid ${C.linha}` }}>
              <Segmento ativo={!replay} onClick={voltarAoVivo} icone={<Radio className="h-4 w-4" />}>Ao vivo</Segmento>
              <Segmento ativo={!!replay} onClick={iniciarReplay} icone={<Play className="h-4 w-4" />}>Replay do último ciclo</Segmento>
            </div>
            <button type="button"
              onClick={() => {
                const nome = replay ? `${replay.ciclo.nome} · ${rotuloHora(replay.ciclo.inicio)}` : situ.atual ? `${situ.atual.nome} · ${rotuloHora(situ.atual.inicio)}` : "Últimos 30 min";
                setRelatorio(relatorioDoCiclo(nome, evsTela, params));
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-4 text-[13px] font-bold"
              style={{ background: C.laranja, color: C.sobreLaranja }}>
              <FileBarChart2 className="h-4 w-4" />Relatório do ciclo
            </button>
          </div>
        </div>

        {erro && (
          <div className="rounded-xl px-4 py-2.5 text-sm font-semibold" style={{ background: suave(C.vermelho, 12), color: C.vermelho }}>{erro}</div>
        )}

        {/* Indicadores de hoje */}
        <section aria-label="Indicadores de hoje" className="vz-grade4">
          <Kpi icone={<Download className="h-[18px] w-[18px]" />} cor={C.azul} rotulo="Notícias coletadas hoje" valor={hoje?.coletadas ?? "—"}
            nota={hoje ? `${hoje.fatos} fatos · ${hoje.descartados} descartados no crivo` : "carregando…"} />
          <Kpi icone={<CheckCheck className="h-[18px] w-[18px]" />} cor={C.verde} rotulo="Matérias no ar hoje" valor={hoje?.publicadas ?? "—"}
            nota={hoje ? `${hoje.automaticas} automáticas · ${painel?.revisao ?? 0} esperam o editor` : "carregando…"} />
          <Kpi icone={<Clock3 className="h-[18px] w-[18px]" />} cor={C.laranja} rotulo="Horas humanas poupadas" valor={<ContadorAnimado valor={horas} sufixo=" h" />}
            nota={`≈ ${Math.round(horas / 7)} profissionais em turno de 7 h`} />
          <Kpi icone={<CircleDollarSign className="h-[18px] w-[18px]" />} cor={C.ambar} rotulo="Custo de IA e licenças hoje" valor={custoHoje == null ? "—" : brl(custoHoje)}
            nota={hoje?.publicadas && custoHoje != null ? `${brl(custoHoje / hoje.publicadas)} por matéria no ar` : "estimativa do painel de custos"} />
        </section>

        {/* Linha do dia */}
        <LinhaDoDia ciclos={ciclos} agoraH={horaBrtAgora(agoraTela)} situ={situ} replay={!!replay} contagem={subCiclo} />

        {/* Etapas */}
        <section key={cascata} aria-label="Etapas do ciclo" className="vz-etapas">
          <CardColeta n={0} e={estados.coleta} crivo={estados.crivo} fontes={painel?.fontes_ativas ?? 0} vistos={primeiraVista.current} agora={agora} />
          <CardCrivo n={1} e={estados.crivo} />
          <CardApuracao n={2} e={estados.apuracao} />
          <CardRedacao n={3} e={estados.redacao} apuracao={estados.apuracao} vistos={primeiraVista.current} agora={agora} />
          <CardCriticidade n={4} e={estados.criticidade} />
          <CardImagem n={5} e={estados.imagem} />
          <CardPublicacao n={6} e={estados.publicacao} criticidade={estados.criticidade} redacao={estados.redacao} />
          <CardRedes n={7} e={estados.redes} publicacao={estados.publicacao} painel={painel} agora={agora} />
        </section>

        {/* Destino, editorias e alertas */}
        <div className="flex flex-wrap gap-[18px]">
          <Destino estados={estados} />
          <Editorias lista={editorias} />
          <section aria-label="Alertas" className="vz-card flex min-h-[300px] min-w-0 flex-col gap-2.5 overflow-hidden px-5 py-4" style={{ flex: "1 1 380px" }}>
            <div className="flex items-center">
              <h2 style={{ fontSize: 16, fontWeight: 700 }}>Alertas e orientação</h2>
              {alertas.some((a) => a.tom !== "ok") && (
                <span className="ml-auto rounded-full px-2 py-0.5" style={{ background: suave(C.vermelho, 14), color: C.vermelho, fontSize: 12, fontWeight: 700 }}>
                  {alertas.filter((a) => a.tom !== "ok").length} abertos
                </span>
              )}
            </div>
            {alertas.map((a, i) => {
              const cor = a.tom === "erro" ? C.vermelho : a.tom === "aviso" ? C.ambar : C.verde;
              return (
                <div key={i} className="vz-inset flex gap-3 px-3 py-2.5">
                  <span className="grid h-[30px] w-[30px] flex-none place-items-center rounded-[9px]" style={{ background: suave(cor, 14) }}>
                    <span className={`h-2 w-2 rounded-full ${a.tom === "erro" ? "vz-blink" : ""}`} style={{ background: cor }} />
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{a.titulo}</span>
                    <span style={{ fontSize: 12, color: C.mut, lineHeight: 1.35 }}>{a.nota}</span>
                    {a.link && !tv && <Link to={a.link} className="text-xs font-bold" style={{ color: C.laranja }}>Abrir</Link>}
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        {/* Registro */}
        <footer className="vz-inset vz-mono flex h-11 flex-none items-center gap-6 overflow-hidden whitespace-nowrap px-4" style={{ fontSize: 12 }}>
          <span className="flex-none font-medium" style={{ color: C.laranja }}>REGISTRO</span>
          {[...evsTela].slice(-6).reverse().map((e) => (
            <span key={e.etapa + e.id} className="flex-none" style={{ color: e.etapa === "publicacao" ? C.verde : C.mut }}>
              {fmtHms(new Date(e.t))} {ETAPAS.find((x) => x.id === e.etapa)?.nome.toLowerCase()} · {(txt(e.d.titulo) || txt(e.d.motivo) || txt(e.d.acao)).slice(0, 60)}
            </span>
          ))}
          {!evsTela.length && <span style={{ color: C.mut }}>sem atividade no ciclo até agora</span>}
        </footer>
      </main>

      {vinheta && <Vinheta nome={vinheta.nome} desde={vinheta.desde} agora={agora} />}
      {relatorio && <ModalRelatorio r={relatorio} onFechar={() => setRelatorio(null)} />}
    </div>
  );

  return tv ? conteudo : <div className="p-2 md:p-4">{conteudo}</div>;
}

// ================================================================ alertas

type Alerta = { tom: "erro" | "aviso" | "ok"; titulo: string; nota: string; link?: string };

function montarAlertas(p: Painel | null, assinaturas: Assinatura[]): Alerta[] {
  if (!p) return [];
  const out: Alerta[] = [];
  const a = p.alertas;
  if (a.http_falhas_1h > 0) {
    // Uma ou duas por hora é instabilidade normal de rede (o cron chama de novo
    // minutos depois); vermelho só quando a taxa sobe.
    const n = a.http_falhas_1h;
    const total = a.http_total_1h ?? 0;
    const grave = n >= 3 || (total > 0 && n / total > 0.1);
    const suspeitos = a.http_ultima_jobs ? ` Na hora rodavam: ${a.http_ultima_jobs.replace(/vozes-/g, "")}.` : "";
    const causa = a.http_ultima_dns
      ? "O banco não achou o endereço da função em 10 s (instabilidade de rede do Supabase, não erro do código)."
      : "A função demorou mais de 10 s para responder; ela costuma terminar o trabalho mesmo assim.";
    out.push({
      tom: grave ? "erro" : "aviso",
      titulo: `${n} de ${total || "?"} chamada${total === 1 ? "" : "s"} sem resposta na última hora`,
      nota: `${causa}${suspeitos} ${grave ? "Se continuar, veja os logs da função no Supabase." : "A próxima rodada do agendador tenta de novo."}`,
    });
  }
  for (const j of a.cron_falhas_24h) {
    out.push({ tom: "erro", titulo: `Agendamento ${j.job} falhou ${j.n}× em 24 h`, nota: "Confira o job no cron do banco externo (migrações 076 e 083).", link: "/admin/painel" });
  }
  if (a.fontes_paradas_total > 0) {
    out.push({ tom: a.fontes_paradas_total > 20 ? "erro" : "aviso",
      titulo: `${a.fontes_paradas_total} fonte${a.fontes_paradas_total === 1 ? "" : "s"} sem leitura há mais de 30 h`,
      nota: `Ex.: ${a.fontes_paradas.map((f) => f.nome).join(", ")}. Confira o endereço em Fontes ou desative quem não publica mais.`, link: "/admin/fontes" });
  }
  if (p.revisao > 0) {
    out.push({ tom: "aviso", titulo: `${p.revisao} matéria${p.revisao === 1 ? "" : "s"} esperando o editor`, nota: "Seguradas pela criticidade. Abra Matérias e decida: publicar, editar ou rejeitar.", link: "/admin" });
  }
  if (p.instagram.ativo === false) {
    out.push({ tom: "aviso", titulo: "Robô do Instagram desligado", nota: "Nada vai para as redes até ligar em Instagram › Configuração.", link: "/admin/instagram" });
  }
  for (const s of assinaturas.map((x) => ({ x, s: situacao(x) })).filter((y) => y.s.nivel <= 2).slice(0, 2)) {
    out.push({ tom: s.s.nivel === 0 ? "erro" : "aviso", titulo: `${s.x.nome}: ${s.s.rotulo.toLowerCase()}`, nota: "Atualize saldo ou vencimento em Custos para o alerta sair.", link: "/admin/custos" });
  }
  if (!out.length) out.push({ tom: "ok", titulo: "Tudo rodando", nota: "Nenhuma falha de função, fonte parada ou fila acumulada." });
  return out;
}

// ================================================================ peças

function BotaoIcone({ children, onClick, rotulo, pressionado }: { children: ReactNode; onClick: () => void; rotulo: string; pressionado?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={rotulo} aria-pressed={pressionado} title={rotulo}
      className="inline-flex min-h-[40px] items-center gap-2 rounded-[9px] px-3 text-[13px] font-semibold"
      style={{ border: `1px solid ${C.linha}`, background: pressionado ? C.ativo : C.painel, color: C.txt }}>
      {children}
    </button>
  );
}

function Segmento({ children, onClick, ativo, icone }: { children: ReactNode; onClick: () => void; ativo: boolean; icone: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={ativo}
      className="inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold"
      style={{ background: ativo ? C.ativo : "transparent", color: ativo ? C.txt : C.mut }}>
      {icone}{children}
    </button>
  );
}

function Kpi({ icone, cor, rotulo, valor, nota }: { icone: ReactNode; cor: string; rotulo: string; valor: ReactNode; nota: string }) {
  return (
    <div className="vz-card flex flex-col gap-1.5 px-[18px] py-4">
      <span className="grid h-[38px] w-[38px] place-items-center rounded-[10px]" style={{ background: suave(cor, 14), color: cor }}>{icone}</span>
      <span className="mt-1" style={{ fontSize: 13, color: C.mut }}>{rotulo}</span>
      <span className="vz-num" style={{ fontSize: 30 }}>{valor}</span>
      <span style={{ fontSize: 12, color: C.fraco }}>{nota}</span>
    </div>
  );
}

function ContadorAnimado({ valor, sufixo = "", style }: { valor: number; sufixo?: string; style?: CSSProperties }) {
  const [mostrado, setMostrado] = useState(0);
  const de = useRef(0);
  useEffect(() => {
    const inicio = performance.now();
    const origem = de.current;
    let raf = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / 1600);
      setMostrado(origem + (valor - origem) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(passo); else de.current = valor;
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return <span style={style}>{mostrado.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}{sufixo}</span>;
}

function LinhaDoDia({ ciclos, agoraH, situ, replay, contagem }: { ciclos: Ciclo[]; agoraH: number; situ: ReturnType<typeof cicloAtual>; replay: boolean; contagem: string }) {
  const X = (h: number) => `${(Math.max(0, Math.min(18, h - 6)) / 18) * 100}%`;
  const rodando = situ.ativo && situ.atual;
  const destaque = rodando ? situ.atual : situ.proximo;
  const corBloco = rodando ? C.laranja : C.verde;
  return (
    <section aria-label="Ciclos do dia" className="vz-card flex flex-wrap overflow-hidden" style={{ minHeight: 84 }}>
      <div className="flex max-w-full items-center gap-3 px-5 py-3.5" style={{ flex: "1 1 280px", background: rodando ? suave(C.laranja, 6) : "transparent", borderRight: `1px solid ${C.linha}` }}>
        <span className={`grid h-[38px] w-[38px] flex-none place-items-center rounded-[10px] ${rodando ? "vz-pulse" : ""}`} style={{ background: suave(corBloco, 15), color: corBloco }}>
          <Activity className="h-[18px] w-[18px]" />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span style={{ fontSize: 12, fontWeight: 700, color: corBloco }}>{replay ? "Replay" : rodando ? "Rodando agora" : destaque ? "Próximo ciclo" : "Fim do dia"}</span>
          <span className="truncate" style={{ fontSize: 15, fontWeight: 700 }}>{destaque ? `${destaque.nome} ${rotuloHora(destaque.inicio)}` : "Ciclos concluídos"}</span>
          <span className="vz-mono truncate" style={{ fontSize: 12, color: C.mut }}>{contagem}</span>
        </div>
      </div>
      <div className="min-w-0 overflow-x-auto px-5 pb-2 pt-3" style={{ flex: "999 1 640px" }}>
        <div style={{ minWidth: 720 }}>
          <div className="relative h-10">
            {ciclos.map((c) => {
              const feito = c.fim <= agoraH, atual = c.inicio <= agoraH && agoraH < c.fim;
              const proximo = !atual && situ.proximo?.inicio === c.inicio;
              const tag = atual ? "RODANDO" : proximo ? "PRÓXIMO" : feito ? "CONCLUÍDO" : null;
              const corTag = atual ? C.laranja : proximo ? C.azul : C.verde;
              return (
                <div key={c.inicio} className="absolute top-0.5 overflow-hidden rounded-lg px-2 py-[3px]"
                  style={{ left: X(c.inicio), width: `calc(${(Math.max(0.9, c.fim - c.inicio) / 18) * 100}% - 4px)`, height: 36, boxSizing: "border-box",
                    background: atual ? suave(C.laranja, 18) : feito ? suave(C.verde, 8) : C.menu,
                    border: `1px solid ${atual ? C.laranja : feito ? suave(C.verde, 35) : C.linha}` }}>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span style={{ fontSize: 12, fontWeight: 700, color: atual ? C.laranja : feito ? C.verde : C.mut }}>{rotuloHora(c.inicio)}</span>
                    {tag && (
                      <span className="ml-auto inline-flex h-[15px] items-center gap-1 rounded-full px-1.5" style={{ background: suave(corTag, atual ? 22 : 15), color: corTag, fontSize: 9.5, fontWeight: 800, letterSpacing: ".06em" }}>
                        <span className={`h-[5px] w-[5px] rounded-full ${atual ? "vz-blink" : ""}`} style={{ background: corTag }} />{tag}
                      </span>
                    )}
                  </div>
                  <div className="truncate" style={{ fontSize: 11, color: atual ? C.laranja2 : C.mut }}>{c.nome}</div>
                </div>
              );
            })}
            <div className="absolute -bottom-1 -top-1.5" style={{ left: X(agoraH), width: 2, background: C.vermelho }} />
          </div>
          <div className="relative mt-1 h-4">
            {[6, 8, 10, 12, 14, 16, 18, 20, 22, 24].map((h) => (
              <span key={h} className="vz-mono absolute -translate-x-1/2" style={{ left: X(h), fontSize: 11, color: C.fraco }}>{String(h % 24).padStart(2, "0")}h</span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- cartões das etapas

const ROTULO_STATUS = { aguardando: "aguardando", rodando: "rodando", concluido: "concluído" } as const;
const COR_STATUS = { aguardando: C.mut, rodando: C.laranja, concluido: C.verde } as const;

function Card({ n, e, id, children, alerta }: { n: number; e: EstadoEtapa; id: EtapaId; children: ReactNode; alerta?: boolean }) {
  const etapa = ETAPAS.find((x) => x.id === id)!;
  const cor = COR_STATUS[e.status];
  return (
    <article className="vz-card vz-entra relative flex min-h-0 flex-col gap-3 overflow-hidden px-[18px] py-4"
      style={{ animationDelay: `${n * 110}ms`, borderColor: alerta ? suave(C.vermelho, 60) : e.status === "rodando" ? suave(C.laranja, 45) : undefined }}>
      <div className="absolute left-0 top-0 h-[3px] transition-all duration-1000" style={{ width: `${Math.round(e.progresso * 100)}%`, background: cor }} />
      <div className="flex items-center gap-2.5">
        <span className="vz-mono grid h-8 w-8 flex-none place-items-center rounded-[9px]" style={{ background: C.ativo, fontSize: 12, color: C.mut }}>{String(n + 1).padStart(2, "0")}</span>
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate" style={{ fontSize: 16, fontWeight: 700 }}>{etapa.nome}</h2>
          <span className="vz-mono truncate" style={{ fontSize: 11, color: C.fraco }}>{etapa.funcao}{e.ultimo ? ` · último ${fmtHm(e.ultimo.t)}` : ""}</span>
        </div>
        <span className="ml-auto inline-flex flex-none items-center gap-1.5 rounded-full px-2.5 py-[3px]" style={{ background: suave(cor, 15), color: cor, fontSize: 12, fontWeight: 700 }}>
          <span className={`h-1.5 w-1.5 rounded-full ${e.status === "rodando" ? "vz-pulse" : ""}`} style={{ background: cor }} />{ROTULO_STATUS[e.status]}
        </span>
      </div>
      {children}
    </article>
  );
}

/** Entrou → seguiu → ficou: os três números que abrem cada cartão. */
function Funil({ itens }: { itens: { rotulo: string; valor: ReactNode; cor?: string }[] }) {
  return (
    <div className="vz-inset grid grid-cols-3">
      {itens.map((it, i) => (
        <div key={it.rotulo} className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5" style={{ borderLeft: i ? `1px solid ${C.linha}` : undefined }}>
          <span className="truncate" style={{ fontSize: 11, color: C.mut }}>{it.rotulo}</span>
          <span className="vz-num" style={{ fontSize: 24, color: it.cor ?? C.txt }}>{it.valor}</span>
        </div>
      ))}
    </div>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <div className="vz-inset mt-auto px-3 py-2" style={{ fontSize: 13, color: C.mut }}>{children}</div>;
}

function CardColeta({ n, e, crivo, fontes, vistos, agora }: { n: number; e: EstadoEtapa; crivo: EstadoEtapa; fontes: number; vistos: Map<string, number>; agora: number }) {
  const ultimos = e.eventos.slice(-3).reverse();
  const fontesLidas = new Set(e.eventos.map((x) => txt(x.d.fonte))).size;
  const lidas = e.eventos.length;
  const fatos = crivo.eventos.length;
  return (
    <Card n={n} e={e} id="coleta">
      <Funil itens={[
        { rotulo: "Notícias lidas", valor: lidas },
        { rotulo: "Viraram fatos", valor: Math.min(fatos, lidas), cor: C.verde },
        { rotulo: "Agrupadas (repetidas)", valor: Math.max(0, lidas - fatos), cor: C.fraco },
      ]} />
      <div style={{ fontSize: 12, color: C.mut }}><strong style={{ color: C.txt }}>{fontesLidas}</strong> de {fontes || "—"} fontes leram algo neste ciclo</div>
      <div className="mt-auto flex flex-col gap-1.5">
        {ultimos.map((x) => {
          const novo = agora - (vistos.get("coleta" + x.id) ?? 0) < 2500;
          return (
            <div key={x.id} className={`vz-inset flex flex-col px-2.5 py-1.5 ${novo ? "vz-novo" : ""}`}>
              <span style={{ fontSize: 11, fontWeight: 600, color: C.laranja }}>{txt(x.d.fonte)}</span>
              <span className="truncate" style={{ fontSize: 12 }}>{txt(x.d.titulo)}</span>
            </div>
          );
        })}
        {!ultimos.length && <Vazio>Aguardando a próxima janela de coleta.</Vazio>}
      </div>
    </Card>
  );
}

function CardCrivo({ n, e }: { n: number; e: EstadoEtapa }) {
  const ok = e.eventos.filter((x) => x.d.ok).length;
  const desc = e.eventos.length - ok;
  const motivos = new Map<string, number>();
  for (const x of e.eventos) if (!x.d.ok && x.d.motivo) motivos.set(txt(x.d.motivo), (motivos.get(txt(x.d.motivo)) ?? 0) + 1);
  const top = [...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const max = top[0]?.[1] ?? 1;
  const ultimoOk = [...e.eventos].reverse().find((x) => x.d.ok);
  return (
    <Card n={n} e={e} id="crivo">
      <Funil itens={[
        { rotulo: "Entraram", valor: e.eventos.length },
        { rotulo: "Fatos únicos", valor: ok, cor: C.verde },
        { rotulo: "Descartadas", valor: desc, cor: C.vermelho },
      ]} />
      {ultimoOk && (
        <div className="vz-inset flex items-center gap-2 px-3 py-2" style={{ fontSize: 12 }}>
          <span className="h-2 w-2 flex-none rounded-full" style={{ background: C.verde }} />
          <span className="truncate">Novo fato · {txt(ultimoOk.d.tema) || "geral"}{ultimoOk.d.cidade ? ` · ${txt(ultimoOk.d.cidade).replace(/-/g, " ")}` : ""}</span>
        </div>
      )}
      <div className="mt-auto flex flex-col gap-1.5">
        <span style={{ fontSize: 12, fontWeight: 600, color: C.mut }}>Motivos de descarte</span>
        {top.map(([m, k]) => (
          <div key={m} className="flex items-center gap-2">
            <div className="relative h-6 flex-grow overflow-hidden rounded-[7px]" style={{ background: C.menu }}>
              <div className="absolute inset-y-0 left-0 transition-all duration-1000" style={{ width: `${(k / max) * 100}%`, background: suave(C.vermelho, 20) }} />
              <span className="relative block truncate pl-2.5" style={{ fontSize: 12, lineHeight: "24px" }}>{m}</span>
            </div>
            <span className="vz-num w-7 text-right" style={{ fontSize: 13 }}>{k}</span>
          </div>
        ))}
        {!top.length && <Vazio>Nenhum descarte neste ciclo.</Vazio>}
      </div>
    </Card>
  );
}

const CHAVES_5W: [string, string][] = [["quem", "Quem"], ["oque", "O quê"], ["quando", "Quando"], ["onde", "Onde"], ["como", "Como"], ["porque", "Por quê"]];
const completa5w = (d: Record<string, unknown>) => !!(d.quem && d.oque && d.quando && d.onde && d.porque);

function CardApuracao({ n, e }: { n: number; e: EstadoEtapa }) {
  const u = e.ultimo;
  const total = e.eventos.length;
  const completas = e.eventos.filter((x) => completa5w(x.d)).length;
  return (
    <Card n={n} e={e} id="apuracao">
      <Funil itens={[
        { rotulo: "Pautas", valor: total },
        { rotulo: "Completas", valor: completas, cor: C.verde },
        { rotulo: "Voltam sem 5W1H", valor: total - completas, cor: C.ambar },
      ]} />
      <div className="truncate" style={{ fontSize: 12, color: C.mut }}>
        {u ? <>Apurando agora: <span style={{ color: C.txt, fontWeight: 600 }}>{txt(u.d.titulo) || "pauta sem título"}</span></> : "Aguardando pautas do crivo…"}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {CHAVES_5W.map(([k, nome]) => {
          const ok = !!u?.d[k];
          const tem = e.eventos.filter((x) => x.d[k]).length;
          return (
            <div key={k} className="flex items-center gap-2 rounded-[10px] px-2.5 py-2" style={{ background: ok ? suave(C.verde, 8) : C.menu, border: `1px solid ${ok ? suave(C.verde, 35) : C.linha}` }}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="flex-none">
                <circle cx="8" cy="8" r="7" fill="none" style={{ stroke: ok ? C.verde : C.mut }} strokeWidth="1.5" />
                {ok && <path d="M4.5 8.2l2.3 2.3 4.7-4.8" fill="none" style={{ stroke: C.verde }} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
              </svg>
              <span style={{ fontSize: 13, fontWeight: 700, color: ok ? C.verde : C.mut }}>{nome}</span>
              <span className="ml-auto whitespace-nowrap" style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }} title={`${tem} pautas têm, ${total - tem} não têm`}>
                <strong style={{ color: C.verde }}>{tem}</strong> <span style={{ color: C.fraco }}>·</span> <strong style={{ color: C.ambar }}>{total - tem}</strong>
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-auto flex flex-wrap gap-x-3.5 gap-y-1" style={{ fontSize: 11, color: C.mut }}>
        <span><strong style={{ color: C.verde }}>verde</strong>: pautas que têm o elemento</span>
        <span><strong style={{ color: C.ambar }}>amarelo</strong>: pautas sem ele</span>
      </div>
    </Card>
  );
}

function CardRedacao({ n, e, apuracao, vistos, agora }: { n: number; e: EstadoEtapa; apuracao: EstadoEtapa; vistos: Map<string, number>; agora: number }) {
  const u = e.ultimo;
  const titulo = u ? txt(u.d.titulo) : "";
  const desde = u ? vistos.get("redacao" + u.id) ?? 0 : 0;
  const chars = Math.min(titulo.length, Math.floor((agora - desde) / 1000 * 22) + 6);
  const pecasProntas = chars >= titulo.length ? Math.min(5, Math.floor((agora - desde) / 1000 - titulo.length / 22) + 1) : 0;
  const prontas = apuracao.eventos.filter((x) => completa5w(x.d)).length;
  return (
    <Card n={n} e={e} id="redacao">
      <Funil itens={[
        { rotulo: "Pautas completas", valor: prontas },
        { rotulo: "Redigidas", valor: e.eventos.length, cor: C.verde },
        { rotulo: "Na fila", valor: Math.max(0, prontas - e.eventos.length), cor: C.laranja },
      ]} />
      <div className="vz-inset flex items-center gap-2.5 px-2.5 py-2">
        <span className="grid h-8 w-8 flex-none place-items-center rounded-[9px]" style={{ background: suave(C.laranja, 15) }}>
          <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15l2.5-.6L14 6l-2-2-8.5 8.5L3 15z" fill="none" style={{ stroke: C.laranja }} strokeWidth="1.6" strokeLinejoin="round" /></svg>
        </span>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate" style={{ fontSize: 13, fontWeight: 700 }}>{u ? txt(u.d.agente) || `Redator ${txt(u.d.editoria) || "da editoria"}` : "Redatores em espera"}</span>
          <span className="truncate" style={{ fontSize: 12, color: C.mut }}>{u ? [txt(u.d.editoria), txt(u.d.cidade)].filter(Boolean).join(" · ") : "um redator por editoria"}</span>
        </div>
      </div>
      <div className="line-clamp-3 min-h-[66px] flex-none" style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.3, letterSpacing: "-.01em" }}>
        {titulo.slice(0, chars)}{u && chars < titulo.length && <span className="vz-blink" style={{ color: C.laranja }}>▍</span>}
      </div>
      <div className="mt-auto flex flex-wrap gap-1.5">
        {["Resumo", "TL;DR", "5W1H", "FAQ", "SEO"].map((p, i) => {
          const ok = !!u && i < pecasProntas;
          return <span key={p} className="rounded-full px-2.5 py-1" style={{ fontSize: 12, fontWeight: 600, background: ok ? suave(C.verde, 14) : C.menu, color: ok ? C.verde : C.mut }}>{p}</span>;
        })}
      </div>
    </Card>
  );
}

function CardCriticidade({ n, e }: { n: number; e: EstadoEtapa }) {
  const u = e.ultimo;
  const score = u ? Math.max(0, Math.min(100, Number(u.d.score ?? (u.d.nivel === "alto" ? 75 : u.d.nivel === "medio" ? 45 : 15)))) : 0;
  const auto = !!u?.d.auto;
  const cor = !u ? C.mut : auto ? C.verde : C.ambar;
  const autos = e.eventos.filter((x) => x.d.auto).length;
  return (
    <Card n={n} e={e} id="criticidade">
      <Funil itens={[
        { rotulo: "Avaliadas", valor: e.eventos.length },
        { rotulo: "Publicam direto", valor: autos, cor: C.verde },
        { rotulo: "Vão ao editor", valor: e.eventos.length - autos, cor: C.ambar },
      ]} />
      <div className="line-clamp-2 min-h-[36px] flex-none" style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{u ? txt(u.d.titulo) : "Aguardando matérias…"}</div>
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between" style={{ fontSize: 12, color: C.mut }}><span>Risco</span><span className="vz-mono" style={{ color: cor }}>{score}/100</span></div>
        <div className="relative h-2.5 rounded-full" style={{ background: `linear-gradient(90deg, ${C.verde} 0%, ${C.ambar} 50%, ${C.vermelho} 100%)` }}>
          <div className="absolute -top-1 h-[18px] w-1 -translate-x-0.5 rounded-sm transition-all duration-700" style={{ left: `${score}%`, background: C.txt }} />
        </div>
      </div>
      <div className="mt-auto flex flex-col gap-0.5 rounded-[11px] px-3 py-2.5" style={{ background: !u ? C.menu : suave(cor, 10) }}>
        <span style={{ fontSize: 15, fontWeight: 800, color: cor }}>{!u ? "—" : auto ? "Publica direto" : "Vai para o editor"}</span>
        <span style={{ fontSize: 12, color: C.mut }}>{u ? txt(u.d.motivo) || `nível ${txt(u.d.nivel) || "baixo"}` : "sem matéria em análise"}</span>
      </div>
    </Card>
  );
}

const ORIGENS: { chave: string[]; nome: string }[] = [
  { chave: ["fonte_autorizada"], nome: "Foto da fonte · crédito institucional" },
  { chave: ["cidade_geral", "commons"], nome: "Foto livre da cidade ou do tema" },
  { chave: ["ilustracao_ia"], nome: "Ilustração do tema" },
  { chave: ["nenhuma"], nome: "Só texto · sem foto liberada" },
];

function CardImagem({ n, e }: { n: number; e: EstadoEtapa }) {
  const u = e.ultimo;
  const origem = u ? txt(u.d.origem) || "nenhuma" : "";
  const comFoto = e.eventos.filter((x) => x.d.tem).length;
  return (
    <Card n={n} e={e} id="imagem">
      <Funil itens={[
        { rotulo: "Analisadas", valor: e.eventos.length },
        { rotulo: "Com imagem", valor: comFoto, cor: C.verde },
        { rotulo: "Só texto", valor: e.eventos.length - comFoto, cor: C.mut },
      ]} />
      <div className="vz-inset relative grid h-24 flex-none place-items-center overflow-hidden">
        <svg width="56" height="42" viewBox="0 0 64 48" aria-hidden="true" style={{ translate: u ? "0px -10px" : undefined }}>
          <rect x="1" y="1" width="62" height="46" rx="6" fill="none" style={{ stroke: C.apaga }} strokeWidth="2" />
          <circle cx="20" cy="16" r="5" style={{ fill: C.apaga }} />
          <path d="M4 42l18-16 12 10 10-8 16 14" fill="none" style={{ stroke: C.apaga }} strokeWidth="2" />
        </svg>
        {e.status === "rodando" && <div className="vz-scan absolute inset-y-0 left-0 w-2/5" style={{ background: `linear-gradient(90deg, transparent, ${suave(C.laranja, 22)}, transparent)` }} />}
        {u && <span className="vz-mono absolute inset-x-0 bottom-0 truncate px-2.5 py-1.5" style={{ fontSize: 11, color: C.mut, background: C.menu, borderTop: `1px solid ${C.linha}` }}>{txt(u.d.credito) || (origem === "nenhuma" ? "sem foto: vai como texto" : "")}</span>}
      </div>
      <div className="mt-auto flex flex-col gap-1.5">
        {ORIGENS.map((o) => {
          const sel = !!u && o.chave.includes(origem);
          return (
            <div key={o.nome} className="flex items-center gap-2 rounded-[9px] px-2.5 py-1.5" style={{ fontSize: 12, fontWeight: 600, background: sel ? suave(C.laranja, 10) : "transparent", border: `1px solid ${sel ? C.laranja : C.linha}`, color: sel ? C.laranja2 : C.mut }}>
              <span className="h-[7px] w-[7px] flex-none rounded-full" style={{ background: sel ? C.laranja : C.mut }} />{o.nome}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function CardPublicacao({ n, e, criticidade, redacao }: { n: number; e: EstadoEtapa; criticidade: EstadoEtapa; redacao: EstadoEtapa }) {
  const porCidade = new Map<string, number>();
  for (const x of e.eventos) {
    const cidade = CIDADES_MAPA.find((c) => c.nome === txt(x.d.cidade))?.nome ?? POLO_DA_REGIAO[txt(x.d.regiao)];
    if (cidade) porCidade.set(cidade, (porCidade.get(cidade) ?? 0) + 1);
  }
  const ultimaCidade = e.ultimo ? CIDADES_MAPA.find((c) => c.nome === txt(e.ultimo!.d.cidade))?.nome ?? POLO_DA_REGIAO[txt(e.ultimo.d.regiao)] : null;
  const ultimas = e.eventos.slice(-3).reverse();
  const editor = criticidade.eventos.filter((x) => !x.d.auto).length;
  return (
    <Card n={n} e={e} id="publicacao">
      <Funil itens={[
        { rotulo: "Redigidas", valor: redacao.eventos.length },
        { rotulo: "No ar", valor: e.eventos.length, cor: C.verde },
        { rotulo: "Esperam editor", valor: editor, cor: C.ambar },
      ]} />
      <svg width="100%" height="120" viewBox={PARANA_VIEWBOX} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Mapa do Paraná com as cidades que receberam matéria neste ciclo" className="flex-none">
        <path d={PARANA_D} style={{ fill: "var(--vz-mapa)", stroke: C.apaga }} strokeWidth=".5" />
        {CIDADES_MAPA.map((c) => {
          const k = porCidade.get(c.nome) ?? 0;
          const ultimo = c.nome === ultimaCidade && e.status === "rodando";
          return (
            <g key={c.nome}>
              {ultimo && <circle cx={c.x} cy={c.y} r="3.2" fill="none" style={{ stroke: C.verde }} strokeWidth=".5" className="vz-blink" />}
              <circle cx={c.x} cy={c.y} r={k ? Math.min(2.6, 1.2 + k * 0.3) : 1} style={{ fill: k ? C.verde : C.apaga }} />
            </g>
          );
        })}
      </svg>
      <div className="mt-auto flex flex-col gap-1">
        {ultimas.map((x) => (
          <div key={x.id} className="flex items-baseline gap-2" style={{ fontSize: 12 }}>
            <span className="vz-mono flex-none" style={{ fontSize: 11, color: C.verde }}>{fmtHm(x.t)}</span>
            <span className="flex-none font-bold">{txt(x.d.cidade) || "Paraná"}</span>
            <span className="truncate" style={{ color: C.mut }}>{txt(x.d.titulo)}</span>
          </div>
        ))}
        {!ultimas.length && <Vazio>Nenhuma matéria publicada neste ciclo ainda.</Vazio>}
      </div>
    </Card>
  );
}

const FUNDO_CARD: Record<string, [string, string]> = {
  tinta: ["#12201E", "TINTA"], verde: ["#1E5C4A", "VERDE"], papel: ["#F3EFE6", "PAPEL"], areia: ["#E2D3B5", "AREIA"],
};

function corDoPost(p: { tipo: string; fundo: string | null; formato: string | null }): [string, string] {
  if (p.tipo === "alerta" || p.formato === "alerta") return ["#B5473F", "ALERTA"];
  if (p.fundo && FUNDO_CARD[p.fundo]) return FUNDO_CARD[p.fundo];
  if (p.tipo === "foto" || p.formato === "foto") return ["#3A4E49", "FOTO"];
  if (p.tipo === "giro") return ["#24413A", "GIRO"];
  return ["#12201E", p.tipo.toUpperCase().slice(0, 6)];
}

function CardRedes({ n, e, publicacao, painel, agora }: { n: number; e: EstadoEtapa; publicacao: EstadoEtapa; painel: Painel | null; agora: number }) {
  const grade = painel?.instagram.grade ?? [];
  const prox = painel?.instagram.proximo ? new Date(painel.instagram.proximo).getTime() : null;
  const reels = horaHoje(18, new Date(agora)).getTime();
  const fila = e.eventos.filter((x) => x.d.acao === "fila").length;
  const publicados = e.eventos.filter((x) => x.d.acao === "publicado").length;
  return (
    <Card n={n} e={e} id="redes">
      <Funil itens={[
        { rotulo: "Matérias no ar", valor: publicacao.eventos.length },
        { rotulo: "Viraram card", valor: fila, cor: C.verde },
        { rotulo: "Postadas", valor: publicados, cor: C.laranja },
      ]} />
      <div className="grid grid-cols-8 gap-[5px]">
        {grade.slice(0, 8).map((p, i) => {
          const [fundo] = corDoPost(p);
          const claro = fundo === "#F3EFE6" || fundo === "#E2D3B5";
          return (
            <div key={i} className="relative overflow-hidden rounded-[5px]" style={{ aspectRatio: "4 / 5", background: fundo, border: `1px solid ${i === 0 && publicados ? C.laranja : C.linha}` }}>
              <span className="absolute left-1 top-1 h-[5px] w-[5px] rounded-full" style={{ background: "#E29F65" }} />
              <span className="absolute bottom-[5px] left-1 right-1 h-[3px] rounded-sm" style={{ background: claro ? "rgba(18,32,30,.5)" : "rgba(243,244,248,.55)" }} />
              <span className="absolute bottom-[11px] left-1 right-3 h-[3px] rounded-sm" style={{ background: claro ? "rgba(18,32,30,.5)" : "rgba(243,244,248,.55)" }} />
            </div>
          );
        })}
        {!grade.length && <div className="col-span-8"><Vazio>Nenhum post publicado ainda.</Vazio></div>}
      </div>
      <div className="vz-inset flex items-center gap-2.5 px-3 py-2">
        <span className="flex-none whitespace-nowrap" style={{ fontSize: 12, color: C.mut }}>Próximo post</span>
        <span className="vz-mono flex-none whitespace-nowrap" style={{ fontSize: 16, color: C.laranja }}>{prox ? (prox > agora ? dur(prox - agora) : "publicando…") : "fila vazia"}</span>
        <span className="ml-auto truncate" style={{ fontSize: 11, color: C.fraco }}>{painel?.instagram.na_fila ?? 0} na fila</span>
      </div>
      <div className="mt-auto flex flex-col gap-1">
        <div className="flex justify-between" style={{ fontSize: 12 }}>
          <span className="font-semibold">Reels “Resumo do dia” · 18h</span>
          <span className="vz-mono" style={{ color: C.mut }}>{reels > agora ? `em ${dur(reels - agora)}` : "saiu às 18h"}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded" style={{ background: C.menu }}>
          <div className="h-full" style={{ width: `${Math.max(4, Math.min(100, 100 - (reels - agora) / (12 * 3600_000) * 100))}%`, background: C.laranja }} />
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- rodapé: destino e editorias

function Destino({ estados }: { estados: Record<EtapaId, EstadoEtapa> }) {
  const comFoto = estados.imagem.eventos.filter((x) => x.d.tem).length;
  const soTexto = estados.imagem.eventos.length - comFoto;
  const editor = estados.criticidade.eventos.filter((x) => !x.d.auto).length;
  const descartadas = estados.crivo.eventos.filter((x) => !x.d.ok).length;
  const fatias = [
    { nome: "Matéria com imagem", n: comFoto, cor: C.laranja },
    { nome: "Só texto", n: soTexto, cor: C.azul },
    { nome: "Esperam o editor", n: editor, cor: C.ambar },
    { nome: "Descartadas no crivo", n: descartadas, cor: C.apaga },
  ];
  const total = fatias.reduce((s, f) => s + f.n, 0);
  const circ = 2 * Math.PI * 70;
  let acc = 0;
  return (
    <section aria-label="Destino das pautas do ciclo" className="vz-card flex min-h-[300px] min-w-0 flex-col gap-3 px-5 py-4" style={{ flex: "1 1 440px" }}>
      <h2 style={{ fontSize: 16, fontWeight: 700 }}>Destino das pautas do ciclo</h2>
      <div className="flex flex-grow flex-wrap items-center gap-6">
        <div className="relative h-[176px] w-[176px] flex-none">
          <svg width="176" height="176" viewBox="0 0 176 176" role="img" aria-label={fatias.map((f) => `${f.nome}: ${f.n}`).join(", ")}>
            <circle cx="88" cy="88" r="70" fill="none" style={{ stroke: C.menu }} strokeWidth="18" />
            <g transform="rotate(-90 88 88)">
              {total > 0 && fatias.map((f) => {
                const len = (f.n / total) * circ;
                const el = <circle key={f.nome} cx="88" cy="88" r="70" fill="none" style={{ stroke: f.cor }} strokeWidth="18" strokeDasharray={`${Math.max(0, len - 3)} ${circ}`} strokeDashoffset={-acc} />;
                acc += len;
                return el;
              })}
            </g>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="vz-num" style={{ fontSize: 26 }}>{total}</span>
            <span style={{ fontSize: 12, color: C.mut }}>pautas</span>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {fatias.map((f) => (
            <div key={f.nome} className="flex items-center gap-2" style={{ fontSize: 13 }}>
              <span className="h-[9px] w-[9px] flex-none rounded-full" style={{ background: f.cor }} />
              <span style={{ color: C.mut }}>{f.nome}</span>
              <span className="ml-auto pl-3 font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>{f.n}{total ? <span style={{ color: C.fraco, fontWeight: 600 }}> · {Math.round((f.n / total) * 100)}%</span> : null}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Editorias({ lista }: { lista: Editoria[] }) {
  const total = lista.reduce((s, x) => s + x.total, 0);
  const max = Math.max(1, ...lista.map((x) => x.total));
  return (
    <section aria-label="Matérias por editoria" className="vz-card flex min-h-[300px] min-w-0 flex-col gap-2.5 overflow-hidden px-5 py-4" style={{ flex: "1 1 460px" }}>
      <div className="flex items-center gap-2.5">
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>Matérias por editoria</h2>
        <span className="ml-auto" style={{ fontSize: 12, color: C.mut }}><strong style={{ color: C.txt }}>{total}</strong> no ar hoje</span>
      </div>
      <div className="flex flex-col gap-[5px]">
        {lista.slice(0, 10).map((ed) => (
          <div key={ed.nome} className="grid h-[22px] items-center gap-2.5" style={{ gridTemplateColumns: "104px minmax(0,1fr) 30px 78px" }}>
            <span className="truncate" style={{ fontSize: 13, fontWeight: 600 }}>{ed.nome}</span>
            <div className="flex h-2 overflow-hidden rounded" style={{ background: C.menu }}>
              <div className="h-full" style={{ width: `${((ed.total - ed.ciclo) / max) * 100}%`, background: suave(C.laranja, 45) }} />
              <div className="h-full" style={{ width: `${(ed.ciclo / max) * 100}%`, background: C.laranja }} />
            </div>
            <span className="vz-num text-right" style={{ fontSize: 13 }}>{ed.total}</span>
            <span className="justify-self-start whitespace-nowrap rounded-full px-[7px] py-px" style={{ fontSize: 11, fontWeight: 700, background: ed.ciclo ? suave(C.laranja, 15) : "transparent", color: ed.ciclo ? C.laranja : C.fraco }}>
              {ed.ciclo ? `+${ed.ciclo} no ciclo` : "—"}
            </span>
          </div>
        ))}
        {!lista.length && <Vazio>Nenhuma matéria publicada hoje ainda.</Vazio>}
      </div>
      {lista.length > 0 && (
        <div className="mt-auto flex gap-3.5" style={{ fontSize: 11, color: C.mut }}>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm" style={{ background: suave(C.laranja, 45) }} />antes deste ciclo</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm" style={{ background: C.laranja }} />neste ciclo</span>
        </div>
      )}
    </section>
  );
}

// ================================================================ vinheta e relatório

function Vinheta({ nome, desde, agora }: { nome: string; desde: number; agora: number }) {
  const s = Math.floor((agora - desde) / 1000);
  const numero = s < 3 ? 3 - s : null;
  return (
    <div className="fixed inset-0 z-[300] grid place-items-center p-6" style={{ background: `color-mix(in srgb, ${C.fundo} 94%, transparent)`, animation: "vzVinheta 4.2s ease both" }} role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4 text-center">
        <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: ".2em", color: C.laranja }}>COMEÇA AGORA</span>
        <span style={{ fontSize: "clamp(32px, 5vw, 64px)", fontWeight: 800, letterSpacing: "-.02em", color: C.txt }}>{nome}</span>
        {numero != null ? (
          <span key={numero} className="vz-mono" style={{ fontSize: "clamp(96px, 12vw, 160px)", lineHeight: 1, color: C.laranja, animation: "vzNumero 1s ease both" }}>{numero}</span>
        ) : (
          <span style={{ fontSize: "clamp(16px, 2vw, 26px)", color: C.verde, fontWeight: 700 }}>coleta → crivo → apuração → redação → criticidade → imagem → publicação → redes</span>
        )}
      </div>
    </div>
  );
}

function ModalRelatorio({ r, onFechar }: { r: Relatorio; onFechar: () => void }) {
  return (
    <div className="fixed inset-0 z-[250] grid place-items-center p-4" style={{ background: "rgba(5,6,10,.7)" }} role="dialog" aria-modal="true" aria-label="Relatório do ciclo">
      <div className="vz-card vz-entra flex max-h-full w-full max-w-4xl flex-col gap-5 overflow-auto p-6 md:p-8" style={{ color: C.txt }}>
        <div className="flex items-start gap-4">
          <div className="flex flex-col gap-1">
            <span style={{ fontSize: 13, fontWeight: 700, color: C.laranja }}>Relatório do ciclo</span>
            <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{r.ciclo}</span>
            <span className="vz-mono" style={{ fontSize: 13, color: C.mut }}>{r.janela}</span>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar o relatório" className="ml-auto grid h-11 w-11 place-items-center rounded-xl" style={{ border: `1px solid ${C.linha}`, background: C.menu, color: C.txt }}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <NumeroRel rotulo="matérias no ar" valor={r.etapas[6].n} cor={C.verde} />
          <NumeroRel rotulo="publicaram direto · ao editor" valor={`${r.automaticas} · ${r.editor}`} />
          <NumeroRel rotulo="horas humanas poupadas" valor={`${Math.round(r.horas)} h`} cor={C.laranja} />
          <NumeroRel rotulo="custo estimado de IA" valor={brl(r.custoBrl)} />
        </div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {r.etapas.map((e, i) => (
            <div key={e.nome} className="vz-inset flex items-center gap-3 px-3 py-2">
              <span className="vz-mono" style={{ fontSize: 12, color: C.mut }}>{String(i + 1).padStart(2, "0")}</span>
              <span className="font-semibold" style={{ fontSize: 14 }}>{e.nome}</span>
              <span className="vz-num ml-auto" style={{ fontSize: 15 }}>{e.n}</span>
              <span className="vz-mono w-24 text-right" style={{ fontSize: 12, color: C.mut }}>{e.duracao}</span>
            </div>
          ))}
        </div>
        {r.publicadas.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span style={{ fontSize: 13, fontWeight: 700, color: C.mut }}>Últimas publicadas</span>
            {r.publicadas.map((p, i) => (
              <div key={i} className="flex gap-2" style={{ fontSize: 14 }}>
                <span className="flex-none font-bold" style={{ color: C.verde }}>{p.cidade ?? "Paraná"}</span>
                <span className="truncate">{p.titulo}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NumeroRel({ rotulo, valor, cor }: { rotulo: string; valor: ReactNode; cor?: string }) {
  return (
    <div className="vz-inset flex flex-col gap-1 px-3.5 py-3">
      <span className="vz-num" style={{ fontSize: 26, color: cor ?? C.txt }}>{valor}</span>
      <span style={{ fontSize: 12, color: C.mut }}>{rotulo}</span>
    </div>
  );
}
