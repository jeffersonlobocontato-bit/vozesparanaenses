import { CTA_CARD, chamadaComentario, usaComentario } from "../_shared/instagram-comentario.ts";
import { comContextoIA, noContextoIA } from "../_shared/ia-uso.ts";
// Vozes Paranaenses — instagram-selecionar
//
// Roda depois dos ciclos (cron da 086, a cada 30 min das 7h às 21h):
//   1. pontua as matérias publicadas nas últimas 12h que ainda não foram ao
//      Instagram e escolhe os posts avulsos do ciclo (alerta, tragédia,
//      segurança, nacional, internacional), dentro das cotas e do teto do dia;
//   2. a partir de `giro_hora`, monta o carrossel "Giro pelo Paraná" com a
//      matéria mais forte de cada região (até 10), uma vez por dia;
//   3. quando sai uma edição nova da Vozes Políticas, monta o card da coluna;
//   4. para cada post: legenda e campos do card pela IA, cards em PNG
//      (assinatura A), upload no bucket `instagram`, e agenda no próximo
//      horário livre (intervalo mínimo entre posts; alerta passa à frente).
// Não publica: quem publica é instagram-publicar, um post por vez.
//
// Body opcional: { forcar_giro?: boolean, simular?: boolean, continuar_giro?: boolean } —
//   simular: escolhe e devolve o plano sem gerar nem gravar nada;
//   continuar_giro: chamada da própria função para renderizar mais lâminas do Giro.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { exigirInterno } from "../_shared/auth.ts";
import { chaveVisual, corDoChapeu, COR_REGIAO, escolherFundo, ESCOPO, limitar, NOME_REGIAO, type Card } from "../_shared/instagram-cards.ts";
import { imagemComoDataUri, renderizarCard } from "../_shared/instagram-render.ts";
import { limparCredito, montarLegenda, redigir } from "../_shared/instagram-redator.ts";
import { fotoLivrePorTema } from "../_shared/foto-tema.ts";
import { ehArteDeDivulgacao } from "../_shared/analista-imagem.ts";
import { ehFotoGenerica, escolherFotoGenerica } from "../_shared/foto-generica.ts";
import {
  agendar,
  chapeuDe,
  CONFIG_PADRAO,
  escolherAvulsos,
  hashtags,
  montarGiro,
  fotoReal,
  temFotoUtilizavel,
  type Classe,
  type ConfigIG,
  type Escolha,
  type MateriaIG,
} from "../_shared/instagram-selecao.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SITE = "https://vozesparanaenses.com.br";
const ORCAMENTO_MS = 100_000;
const SELECT_LINHA = "id, titulo, subtitulo, resumo, tldr, slug, cidade_principal, imagem_capa_url, imagem_credito, foto_origem, publicado_em, prioridade_crivo, tema_crivo, criticidade_nivel, destaque_home, regiao:regioes(slug, nome), categoria:editorial_categories(slug, nome)";
// Giro pelo Paraná em etapas (15/12/2026): renderizar capa + 9 lâminas numa
// rodada só estourava a memória (WORKER_RESOURCE_LIMIT às 19h12 de 15/12; em
// 13/12 saíam só 4 imagens e o post dava erro). Agora o Giro nasce como
// `planejado` com a capa, ganha LAMINAS_POR_RODADA lâminas por chamada (a
// função chama a si mesma até terminar; o cron das :12/:42 retoma se a cadeia
// cair) e só vira `agendado` completo — o instagram-publicar não vê `planejado`.
const LAMINAS_POR_RODADA = 3;
const GIRO_MAX_LAMINAS = 9;

/** Dispara a própria função de novo (continuação do Giro), sem esperar o fim. */
function encadear(body: Record<string, unknown>) {
  const selfUrl = Deno.env.get("SUPABASE_URL");
  const selfKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!selfUrl || !selfKey) return;
  const ctrl = new AbortController();
  const p = fetch(`${selfUrl}/functions/v1/instagram-selecionar`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${selfKey}`, apikey: selfKey },
    body: JSON.stringify(body),
    signal: ctrl.signal,
  }).catch(() => {});
  // A outra chamada segue sozinha; aqui só garantimos que o pedido saiu.
  setTimeout(() => ctrl.abort(), 5_000);
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(p);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}

const diaSP = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const horaSP = (d: Date) => Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(d));
const inicioDoDiaSP = (d: Date) => new Date(`${diaSP(d)}T00:00:00-03:00`);
const dataPorExtenso = (d: Date) => {
  const s = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
};

type Linha = {
  id: string; titulo: string; subtitulo: string | null; resumo: string | null; tldr: string | null; slug: string;
  cidade_principal: string | null; imagem_capa_url: string | null; imagem_credito: string | null; foto_origem: string | null;
  publicado_em: string; prioridade_crivo: string | null; tema_crivo: string | null; criticidade_nivel: string | null; destaque_home: boolean | null;
  regiao: { slug: string; nome: string } | null; categoria: { slug: string; nome: string } | null;
};

Deno.serve(comContextoIA("instagram-selecionar", async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  {
    const negado = await exigirInterno(req);
    if (negado) return negado;
  }
  const inicio = Date.now();
  const url = Deno.env.get("EXTERNAL_SUPABASE_URL");
  const key = Deno.env.get("EXTERNAL_SUPABASE_SERVICE_ROLE_KEY");
  const aiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!url || !key) return json({ error: "missing_external_supabase_env" }, 500);
  let body: { forcar_giro?: boolean; simular?: boolean; continuar_giro?: boolean } = {};
  try { body = await req.json(); } catch { body = {}; }

  const sb = createClient(url, key, { auth: { persistSession: false } });
  const agora = new Date();

  const { data: cfgRow } = await sb.from("instagram_config").select("*").eq("id", 1).maybeSingle();
  if (!cfgRow) return json({ error: "sem_config", detail: "Rode a migração 086." }, 500);
  const cfg: ConfigIG = {
    ...CONFIG_PADRAO,
    intervalo_min: cfgRow.intervalo_min,
    intervalo_alerta_min: cfgRow.intervalo_alerta_min,
    teto_dia: cfgRow.teto_dia,
    janela_inicio: cfgRow.janela_inicio,
    janela_fim: cfgRow.janela_fim,
    politica_auto: cfgRow.politica_auto,
  };

  // Posts de hoje (cotas e teto) e o último horário ocupado.
  const { data: postsRecentes } = await sb.from("instagram_posts")
    .select("id, tipo, classe, status, artigos, edicao_id, agendado_para, publicado_em, criado_em, card")
    .gte("criado_em", new Date(agora.getTime() - 3 * 86_400_000).toISOString());
  const recentes = (postsRecentes ?? []) as Array<{ card: { formato?: string; fundo?: string } | null; tipo: string; classe: string | null; status: string; artigos: string[]; edicao_id: string | null; agendado_para: string | null; publicado_em: string | null; criado_em: string }>;
  const jaUsados = new Set(recentes.filter((p) => p.status !== "descartado").flatMap((p) => p.artigos ?? []));
  const hoje = recentes.filter((p) => new Date(p.criado_em) >= inicioDoDiaSP(agora) && !["vetado", "descartado", "erro"].includes(p.status));
  const usadosHoje: Partial<Record<Classe, number>> & { total?: number } = { total: hoje.length };
  for (const p of hoje) if (p.classe) usadosHoje[p.classe as Classe] = (usadosHoje[p.classe as Classe] ?? 0) + 1;
  const ocupados = recentes
    .flatMap((p) => [p.status === "agendado" || p.status === "publicando" ? p.agendado_para : null, p.publicado_em])
    .filter(Boolean)
    .map((t) => new Date(t as string).getTime());
  let ultimo: Date | null = ocupados.length ? new Date(Math.max(...ocupados)) : null;
  const giroHoje = hoje.some((p) => p.tipo === "giro");

  // Grade do perfil: a "cor" de cada post (publicado ou na fila), para nunca
  // pôr dois cards da mesma cor lado a lado.
  const linhaTempo = recentes
    .filter((p) => !["vetado", "descartado", "erro"].includes(p.status))
    .map((p) => ({ t: new Date((p.publicado_em ?? p.agendado_para ?? p.criado_em) as string).getTime(), chave: chaveVisual(p.card, p.tipo) }));
  const vizinhos = (quando: Date | null): string[] => {
    if (!quando) return [];
    const t = quando.getTime();
    const antes = linhaTempo.filter((x) => x.t < t).sort((a, b) => b.t - a.t)[0];
    const depois = linhaTempo.filter((x) => x.t > t).sort((a, b) => a.t - b.t)[0];
    return [antes?.chave, depois?.chave].filter(Boolean) as string[];
  };

  // Audiência: visitas por página (48h) e tráfego do dia.
  const { data: eventos } = await sb.from("analytics_events").select("pagina, ts")
    .eq("tipo_evento", "pageview").gte("ts", new Date(agora.getTime() - 48 * 3_600_000).toISOString()).limit(50_000);
  const visitas = new Map<string, number>();
  let trafegoDia = 0;
  for (const e of (eventos ?? []) as Array<{ pagina: string; ts: string }>) {
    visitas.set(e.pagina, (visitas.get(e.pagina) ?? 0) + 1);
    if (agora.getTime() - new Date(e.ts).getTime() < 86_400_000) trafegoDia++;
  }

  const carregar = async (horas: number) => {
    const { data } = await sb.from("generated_articles")
      .select(SELECT_LINHA)
      .eq("status", "publicado").gte("publicado_em", new Date(agora.getTime() - horas * 3_600_000).toISOString())
      .order("publicado_em", { ascending: false }).limit(400);
    return ((data ?? []) as unknown as Linha[]).filter((l) => !jaUsados.has(l.id));
  };
  const paraMateria = (l: Linha): MateriaIG => ({
    id: l.id, titulo: l.titulo, subtitulo: l.subtitulo, regiao_slug: l.regiao?.slug ?? null, categoria_slug: l.categoria?.slug ?? null,
    cidade_principal: l.cidade_principal, imagem_capa_url: l.imagem_capa_url, foto_origem: l.foto_origem, imagem_credito: l.imagem_credito,
    publicado_em: l.publicado_em, prioridade_crivo: l.prioridade_crivo, tema_crivo: l.tema_crivo, criticidade_nivel: l.criticidade_nivel,
    destaque_home: l.destaque_home, visitas: visitas.get(`/${l.regiao?.slug}/${l.slug}`) ?? 0,
  });

  const linhas12 = await carregar(12);
  const porId = new Map(linhas12.map((l) => [l.id, l]));
  const materias12 = linhas12.map(paraMateria);
  const ctx = { agora, maxVisitas: Math.max(0, ...materias12.map((m) => m.visitas ?? 0)), trafegoDia };
  const fazerGiro = !giroHoje && (body.forcar_giro || horaSP(agora) >= cfgRow.giro_hora);
  const avulsos = escolherAvulsos(materias12, usadosHoje, cfg, ctx, fazerGiro || !giroHoje ? 1 : 0);

  let giro: Escolha[] = [];
  let linhas24: Linha[] = [];
  if (fazerGiro) {
    linhas24 = await carregar(24);
    for (const l of linhas24) porId.set(l.id, l);
    const avulsosIds = new Set(avulsos.map((a) => a.materia.id));
    giro = montarGiro(linhas24.map(paraMateria).filter((m) => !avulsosIds.has(m.id)), cfg, ctx, cfgRow.giro_max);
    if (giro.length < 3) giro = [];
  }

  // Coluna nova da Vozes Políticas.
  let coluna: { id: string; titulo: string; subtitulo: string | null; slug: string | null; notas: string[] } | null = null;
  if (cfgRow.coluna_auto) {
    const { data: col } = await sb.from("colunas").select("id").eq("slug", "vozes-politicas").maybeSingle();
    if (col) {
      const { data: ed } = await sb.from("coluna_edicoes").select("id, titulo, subtitulo, slug, publicado_em")
        .eq("coluna_id", col.id).eq("status", "publicado").gte("publicado_em", new Date(agora.getTime() - 24 * 3_600_000).toISOString())
        .order("publicado_em", { ascending: false }).limit(1).maybeSingle();
      if (ed && !recentes.some((p) => p.edicao_id === ed.id)) {
        const { data: ns } = await sb.from("coluna_notas").select("titulo_gatilho").eq("edicao_id", ed.id).order("ordem");
        coluna = { id: ed.id, titulo: ed.titulo, subtitulo: ed.subtitulo, slug: ed.slug, notas: ((ns ?? []) as Array<{ titulo_gatilho: string }>).map((n) => n.titulo_gatilho) };
      }
    }
  }

  const plano = {
    avulsos: avulsos.map((a) => ({ id: a.materia.id, titulo: a.materia.titulo, classe: a.classe, score: a.score })),
    giro: giro.map((g) => ({ id: g.materia.id, regiao: g.materia.regiao_slug, titulo: g.materia.titulo, score: g.score })),
    coluna: coluna?.titulo ?? null,
    usados_hoje: usadosHoje,
    trafego_dia: trafegoDia,
  };
  if (body.simular) return json({ ok: true, simulacao: true, plano });

  // Horários: tudo o que vai entrar neste ciclo, alertas à frente.
  type Novo = { chave: string; alerta: boolean; score: number };
  const novos: Novo[] = [
    ...avulsos.map((a) => ({ chave: a.materia.id, alerta: a.classe === "alerta", score: a.score })),
    ...(giro.length ? [{ chave: "giro", alerta: false, score: 40 }] : []),
    ...(coluna ? [{ chave: "coluna", alerta: false, score: 35 }] : []),
  ];
  const horarios = agendar(novos, ultimo, agora, cfg);

  const resultado: Array<Record<string, unknown>> = [];
  const dentro = () => Date.now() - inicio < ORCAMENTO_MS;

  async function subir(postId: string, pngs: Uint8Array[]): Promise<string[]> {
    const urls: string[] = [];
    for (let i = 0; i < pngs.length; i++) {
      const path = `${diaSP(agora)}/${postId}/${String(i + 1).padStart(2, "0")}.png`;
      const { error } = await sb.storage.from("instagram").upload(path, pngs[i], { contentType: "image/png", upsert: true });
      if (error) throw new Error(`upload ${path}: ${error.message}`);
      urls.push(sb.storage.from("instagram").getPublicUrl(path).data.publicUrl);
    }
    return urls;
  }

  async function cardDaMateria(l: Linha, classe: Classe, lamina?: { atual: number; total: number }, quando?: Date): Promise<{ card: Card; red: Awaited<ReturnType<typeof redigir>> | null; fotoUrl?: string | null; credito?: string | null }> {
    const m = paraMateria(l);
    const ch = chapeuDe(m, l.categoria?.nome ?? null, l.regiao ? (NOME_REGIAO[l.regiao.slug] ?? l.regiao.nome) : null);
    const red = lamina ? null : await noContextoIA({ artigo_id: l.id }, () => redigir({ apiKey: aiKey, classe, titulo: l.titulo, subtitulo: l.subtitulo, texto: [l.tldr, l.resumo].filter(Boolean).join("\n") || l.subtitulo || "" }));
    const titulo = red?.titulo ?? limitar(l.titulo, 100);
    const linhaFina = red?.linhaFina ?? (l.subtitulo ? limitar(l.subtitulo, 150) : null);
    const cardAlerta = () => {
      // Dois alertas seguidos não saem os dois vermelhos: o segundo vai na versão papel.
      const viz = vizinhos(quando ?? null);
      const fundo = !viz.includes("alerta") ? "vermelho" : !viz.includes("claro") ? "papel" : "vermelho";
      return { card: { formato: "alerta", chapeu: ch.texto, titulo, quando: red?.quando ?? null, dados: red?.dados ?? [], orientacao: red?.orientacao ?? null, fundo } as Card, red };
    };
    // Post com foto sempre que houver saída (regra de 29/10/2026): foto da
    // matéria › foto neutra de arquivo do contexto (viatura, bombeiros, chuva,
    // geada, Defesa Civil… — _shared/foto-generica.ts) › foto livre do tema.
    // Alerta sem nenhuma foto cai no card de alerta.
    // Arte de divulgação (cartaz, aviso com texto) não vale como foto no feed.
    const arte = !!(aiKey && l.imagem_capa_url && temFotoUtilizavel(m, classe) && !ehFotoGenerica(l.imagem_capa_url, l.foto_origem) && await ehArteDeDivulgacao(aiKey, l.imagem_capa_url));
    let foto = temFotoUtilizavel(m, classe) && l.imagem_capa_url && !arte ? await imagemComoDataUri(l.imagem_capa_url) : null;
    let creditoFoto = limparCredito(l.imagem_credito);
    let fotoUrl = l.imagem_capa_url;
    if (!foto && !lamina) {
      const arquivo = escolherFotoGenerica(l.categoria?.slug ?? null, `${l.titulo} ${l.subtitulo ?? ""} ${l.resumo ?? ""}`, l.id);
      if (arquivo) {
        foto = await imagemComoDataUri(arquivo.url);
        if (foto) { creditoFoto = limparCredito(arquivo.credito); fotoUrl = arquivo.url; }
      }
    }
    if (classe === "alerta" && !foto) return cardAlerta();
    // Matéria sem foto (post avulso): tenta uma foto real de licença livre do
    // lugar/tema no Wikimedia Commons, aprovada pela analista de imagem só
    // com risco baixo (ex.: Cataratas do Iguaçu). Nunca em alerta/tragédia.
    if (!foto && !lamina && aiKey && classe !== "tragedia" && Date.now() - inicio < ORCAMENTO_MS - 40_000) {
      try {
        const livre = await fotoLivrePorTema({
          sb, aiKey, articleId: l.id, titulo: l.titulo,
          resumo: [l.tldr, l.resumo].filter(Boolean).join(" ") || l.subtitulo,
          escopo: l.categoria?.nome ?? l.regiao?.nome ?? "geral",
        });
        if (livre && !("sensivel" in livre)) {
          foto = await imagemComoDataUri(livre.url);
          if (foto) { creditoFoto = limparCredito(livre.credito); fotoUrl = livre.url; }
        }
      } catch { /* sem foto livre: segue no tipográfico */ }
    }
    const corLamina = lamina && l.regiao ? COR_REGIAO[l.regiao.slug] : null;
    if (foto) {
      return {
        card: {
          formato: "foto", chapeu: lamina ? [l.cidade_principal, NOME_REGIAO[l.regiao?.slug ?? ""] ?? l.regiao?.nome].filter(Boolean).join(" · ") : ch.texto,
          cor: corLamina ?? corDoChapeu(l.regiao?.slug, ch.escopo, false), titulo, linhaFina, foto, credito: creditoFoto,
          lamina: lamina ? { ...lamina, rotulo: "Giro pelo Paraná" } : undefined,
          tag: lamina ? null : (l.categoria?.nome ?? null),
          selo: classe === "alerta" ? "ALERTA" : null,
          atalho: lamina ? null : atalhoDaCidade(l.cidade_principal, l.regiao?.slug),
        },
        red,
        fotoUrl,
        credito: fotoUrl === l.imagem_capa_url ? l.imagem_credito : creditoFoto,
      };
    }
    return {
      card: {
        formato: "tipografico", chapeu: lamina ? [l.cidade_principal, NOME_REGIAO[l.regiao?.slug ?? ""] ?? l.regiao?.nome].filter(Boolean).join(" · ") : ch.texto,
        cor: corLamina ? "#f0b07a" : corDoChapeu(l.regiao?.slug, ch.escopo, true), corClara: corDoChapeu(l.regiao?.slug, ch.escopo, false), titulo, linhaFina, destaque: lamina ? null : red?.destaque ?? null,
        fundo: lamina ? "tinta" : escolherFundo(vizinhos(quando ?? null)),
        tag: lamina ? null : (l.categoria?.nome ?? null),
        atalho: lamina ? null : atalhoDaCidade(l.cidade_principal, l.regiao?.slug),
      },
      red,
    };
  }

  // 0. Giro em montagem: a rodada só continua o Giro (mais lâminas) e sai —
  // nada de avulsos/coluna na mesma chamada, para não somar memória.
  {
    const { data: emMontagem } = await sb.from("instagram_posts")
      .select("id, artigos, imagens, card, agendado_para, criado_em")
      .eq("tipo", "giro").eq("status", "planejado").gte("criado_em", inicioDoDiaSP(agora).toISOString())
      .order("criado_em", { ascending: true }).limit(1).maybeSingle();
    if (emMontagem) {
      const g = emMontagem as { id: string; artigos: string[]; imagens: string[] | null; card: Card; agendado_para: string | null };
      const r = await continuarGiro(g);
      if (!r.pronto) encadear({ continuar_giro: true });
      return json({ ok: true, giro: g.id, ...r, ms: Date.now() - inicio });
    }
    if (body.continuar_giro) return json({ ok: true, giro: "nada em montagem", ms: Date.now() - inicio });
  }

  async function subirUm(postId: string, i: number, png: Uint8Array): Promise<string> {
    const path = `${diaSP(agora)}/${postId}/${String(i + 1).padStart(2, "0")}.png`;
    const { error } = await sb.storage.from("instagram").upload(path, png, { contentType: "image/png", upsert: true });
    if (error) throw new Error(`upload ${path}: ${error.message}`);
    return sb.storage.from("instagram").getPublicUrl(path).data.publicUrl;
  }

  /** Renderiza as próximas lâminas do Giro; quando completa, põe na fila. */
  async function continuarGiro(g: { id: string; artigos: string[]; imagens: string[] | null; card: Card; agendado_para: string | null }): Promise<{ pronto: boolean; imagens: number; erro?: string }> {
    const imagens = [...(g.imagens ?? [])];
    const ids = (g.artigos ?? []).slice(0, GIRO_MAX_LAMINAS);
    let erro: string | undefined;
    try {
      if (!imagens.length) imagens.push(await subirUm(g.id, 0, await renderizarCard(g.card)));
      const faltam = ids.slice(imagens.length - 1, imagens.length - 1 + LAMINAS_POR_RODADA);
      if (faltam.length) {
        const { data } = await sb.from("generated_articles").select(SELECT_LINHA).in("id", faltam);
        const linhas = new Map(((data ?? []) as unknown as Linha[]).map((l) => [l.id, l]));
        for (const id of faltam) {
          if (!dentro()) break;
          const l = linhas.get(id);
          if (!l) throw new Error(`matéria ${id} não encontrada`);
          const atual = imagens.length; // capa é a 0; lâmina n é a imagem n
          const { card } = await cardDaMateria(l, "regional", { atual, total: ids.length });
          (card as { cta?: string }).cta = CTA_CARD;
          imagens.push(await subirUm(g.id, atual, await renderizarCard(card)));
          await sb.from("instagram_posts").update({ imagens, atualizado_em: new Date().toISOString() }).eq("id", g.id);
        }
      }
    } catch (e) {
      erro = (e as Error).message;
    }
    const completo = imagens.length >= ids.length + 1;
    // Uma lâmina que falha não trava o Giro para sempre: com capa + 3 ou mais
    // lâminas, sai com o que tem; com menos, vira erro (visível no painel).
    if (completo || (erro && imagens.length >= 4)) {
      const quando = new Date(Math.max(new Date(g.agendado_para ?? agora).getTime(), agora.getTime() + 60_000));
      await sb.from("instagram_posts").update({
        status: "agendado", imagens, agendado_para: quando.toISOString(), atualizado_em: new Date().toISOString(),
        erro: erro ? `giro saiu com ${imagens.length - 1} lâminas: ${erro}`.slice(0, 300) : null,
      }).eq("id", g.id);
      return { pronto: true, imagens: imagens.length, erro };
    }
    if (erro) {
      await sb.from("instagram_posts").update({ status: "erro", imagens, erro: `giro: ${erro}`.slice(0, 300), atualizado_em: new Date().toISOString() }).eq("id", g.id);
      return { pronto: true, imagens: imagens.length, erro };
    }
    await sb.from("instagram_posts").update({ imagens, atualizado_em: new Date().toISOString() }).eq("id", g.id);
    return { pronto: false, imagens: imagens.length };
  }

  // 1. Avulsos — no máximo MAX_AVULSOS_RODADA cards renderizados por rodada.
  // Em 14/12/2026 a fila acumulou 7 avulsos depois de um dia parado e a
  // função morria com WORKER_RESOURCE_LIMIT (Satori + resvg + fotos) sem
  // gravar nada — e repetia a mesma tentativa a cada 30 min. Os que ficam de
  // fora não são marcados como usados: voltam a concorrer na rodada seguinte.
  //
  // 15/12/2026: mesmo com 2 por rodada a função seguia caindo — já no
  // PRIMEIRO card, depois de redigir e analisar a foto e antes de subir o
  // PNG — e a mesma matéria era tentada de novo a cada 30 min (de 14/12 16h
  // a 15/12 00h UTC nenhum post foi gravado). Agora: um card por rodada, e a
  // tentativa é gravada ANTES do trabalho pesado (status "erro" com a marca
  // abaixo). Se a função cair no meio, a linha fica como erro no painel e a
  // matéria sai da disputa (jaUsados conta tudo que não é "descartado"), em
  // vez de travar a fila. Se der certo, a mesma linha vira "agendado".
  const MAX_AVULSOS_RODADA = 1;
  const MARCA_TENTATIVA = "O robô caiu enquanto desenhava este card (a função passou do limite de memória ou de tempo). A matéria saiu da fila para não travar as outras; pode vetar.";
  for (const a of avulsos.slice(0, MAX_AVULSOS_RODADA)) {
    if (!dentro()) { resultado.push({ id: a.materia.id, pulado: "sem tempo neste ciclo" }); continue; }
    const quando = horarios.get(a.materia.id);
    if (!quando) { resultado.push({ id: a.materia.id, pulado: "fora da janela de hoje" }); continue; }
    const l = porId.get(a.materia.id)!;
    const postId = crypto.randomUUID();
    const { error: erroMarca } = await sb.from("instagram_posts").insert({
      id: postId, tipo: "tipografico", classe: a.classe, status: "erro", artigos: [l.id], score: a.score,
      motivo: `${a.classe} · peso ${a.score}`, erro: MARCA_TENTATIVA,
    });
    if (erroMarca) { resultado.push({ id: l.id, erro: `não gravou a tentativa: ${erroMarca.message}` }); continue; }
    try {
      const { card, red, fotoUrl, credito } = await cardDaMateria(l, a.classe, undefined, quando);
      // "Comente LINK e receba no direct" (fora alerta, tragédia e segurança).
      const comentario = usaComentario(a.classe);
      if (comentario) (card as { cta?: string }).cta = CTA_CARD;
      const png = await renderizarCard(card);
      const imagens = await subir(postId, [png]);
      const nomeRegiao = l.regiao ? (NOME_REGIAO[l.regiao.slug] ?? l.regiao.nome) : null;
      const local = [l.cidade_principal, nomeRegiao && l.regiao?.slug !== "nacional" && l.regiao?.slug !== "internacional" ? nomeRegiao : null].filter(Boolean).join(" · ") || null;
      const legenda = montarLegenda({
        texto: red?.legenda ?? l.titulo, local, credito: card.formato === "foto" ? credito : null,
        chamada: comentario ? chamadaComentario("avulso") : a.classe === "alerta" ? "Mais informações no link da bio." : undefined,
        hashtags: hashtags(a.materia, nomeRegiao),
      });
      const { error } = await sb.from("instagram_posts").update({
        tipo: card.formato === "foto" ? "foto" : card.formato, status: "agendado", erro: null,
        // guarda a URL da foto (não o data URI) para poder renderizar de novo
        card: card.formato === "foto" ? { ...card, foto: fotoUrl } : card,
        legenda, imagens, links: [{ titulo: l.titulo, url: `${SITE}/${l.regiao?.slug}/${l.slug}` }], agendado_para: quando.toISOString(),
        atualizado_em: new Date().toISOString(),
      }).eq("id", postId);
      if (error) throw new Error(error.message);
      ultimo = quando;
      linhaTempo.push({ t: quando.getTime(), chave: chaveVisual(card) });
      resultado.push({ id: l.id, post: postId, classe: a.classe, agendado_para: quando.toISOString() });
    } catch (e) {
      const msg = (e as Error).message;
      await sb.from("instagram_posts").update({ erro: `Não gerou o card: ${msg}`, atualizado_em: new Date().toISOString() }).eq("id", postId);
      resultado.push({ id: a.materia.id, erro: msg });
    }
  }

  // 2. Giro pelo Paraná (capa + até 9 lâminas: o Instagram aceita 10 imagens
  // por carrossel). Aqui nasce `planejado` só com a capa; as lâminas vêm nas
  // chamadas seguintes (ver continuarGiro / LAMINAS_POR_RODADA).
  if (giro.length && dentro()) {
    const quando = horarios.get("giro");
    if (quando) {
      try {
        const capa: Card = {
          formato: "giro-capa", data: dataPorExtenso(agora),
          itens: giro.map((g) => { const l = porId.get(g.materia.id)!; return { regiao: l.regiao?.slug ?? "", cidade: l.cidade_principal, titulo: l.titulo }; }),
        };
        const postId = crypto.randomUUID();
        const linhasGiro = giro.map((g) => porId.get(g.materia.id)!);
        const texto = `Giro pelo Paraná: as notícias de hoje em ${giro.length} regiões.\n\n` +
          linhasGiro.map((l, i) => `${i + 1}. ${NOME_REGIAO[l.regiao?.slug ?? ""] ?? l.regiao?.nome}${l.cidade_principal ? ` (${l.cidade_principal})` : ""}: ${l.titulo}`).join("\n");
        const legenda = montarLegenda({ texto, chamada: chamadaComentario("giro"), hashtags: ["#VozesParanaenses", "#Parana", "#GiroPeloParana"] });
        const { error } = await sb.from("instagram_posts").insert({
          id: postId, tipo: "giro", classe: "regional", status: "planejado", artigos: linhasGiro.map((l) => l.id),
          score: Math.max(...giro.map((g) => g.score)), motivo: `giro · ${giro.length} regiões`, card: capa, legenda, imagens: [],
          links: linhasGiro.map((l) => ({ titulo: l.titulo, url: `${SITE}/${l.regiao?.slug}/${l.slug}` })), agendado_para: quando.toISOString(),
        });
        if (error) throw new Error(error.message);
        const capaUrl = await subirUm(postId, 0, await renderizarCard(capa));
        await sb.from("instagram_posts").update({ imagens: [capaUrl], atualizado_em: new Date().toISOString() }).eq("id", postId);
        encadear({ continuar_giro: true });
        resultado.push({ giro: postId, regioes: giro.length, montando: true, agendado_para: quando.toISOString() });
      } catch (e) {
        resultado.push({ giro: "erro", erro: (e as Error).message });
      }
    } else {
      resultado.push({ giro: "fora da janela de hoje" });
    }
  }

  // 3. Coluna
  if (coluna && dentro()) {
    const quando = horarios.get("coluna");
    if (quando) {
      try {
        const card: Card = { formato: "coluna", coluna: "Vozes Políticas", titulo: coluna.titulo, linhaFina: coluna.subtitulo, notas: coluna.notas.filter((n) => !/^o tabuleiro$/i.test(n)).slice(0, 4), cta: CTA_CARD };
        const postId = crypto.randomUUID();
        const imagens = await subir(postId, [await renderizarCard(card)]);
        const texto = `Vozes Políticas: ${coluna.titulo}\n\n${coluna.subtitulo ?? ""}\n\nNesta edição: ${coluna.notas.join("; ")}.`;
        const legenda = montarLegenda({ texto, chamada: chamadaComentario("coluna"), hashtags: ["#VozesPoliticas", "#VozesParanaenses", "#Parana"] });
        const { error } = await sb.from("instagram_posts").insert({
          id: postId, tipo: "coluna", classe: "coluna", status: "agendado", edicao_id: coluna.id, score: 35, motivo: "edição nova da coluna",
          card, legenda, imagens, links: [{ titulo: coluna.titulo, url: `${SITE}/coluna/vozes-politicas/${coluna.slug ?? coluna.id}` }], agendado_para: quando.toISOString(),
        });
        if (error) throw new Error(error.message);
        resultado.push({ coluna: postId, agendado_para: quando.toISOString() });
      } catch (e) {
        resultado.push({ coluna: "erro", erro: (e as Error).message });
      }
    }
  }

  return json({ ok: true, plano, resultado, ms: Date.now() - inicio });
}));

/** Endereço curto da cidade da matéria (só cidade do Paraná). */
function atalhoDaCidade(cidade: string | null | undefined, regiaoSlug: string | null | undefined): string | null {
  if (!cidade || !regiaoSlug || regiaoSlug === "nacional" || regiaoSlug === "internacional") return null;
  const slug = cidade.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return slug ? `vozesparanaenses.com.br/${slug}` : null;
}
