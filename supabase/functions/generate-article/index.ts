import { comContextoIA, identificarIA } from "../_shared/ia-uso.ts";
import { chamarIA } from "../_shared/ia-uso.ts";
// Vozes Paranaenses — generate-article
// Etapa 2 de 2 do pipeline editorial (separada de extract-facts em
// 2026-07): recebe { cluster_id } ou { extracted_facts_id }, lê os fatos
// JÁ EXTRAÍDOS (não chama IA para extrair nada de novo) e redige a
// matéria seguindo o Método DEL. Grava em `generated_articles`
// (status='rascunho') para revisão no dashboard editorial.
//
// Pré-requisito: rode extract-facts para o cluster antes de chamar isto.
// Se não houver extracted_facts para o cluster, retorna erro
// `facts_not_extracted_yet` — não faz fallback silencioso para extrair
// fatos aqui, propositalmente, para manter as duas etapas realmente
// separadas e auditáveis.

import { faltando5w1h, motivoVeto5w1h } from "../_shared/cinco-w.ts";
import { candidatoDuplicata, mesmoFato } from "../_shared/duplicidade.ts";
import { exigirInterno } from "../_shared/auth.ts";
import { analisarMarcas, fotoLimpa } from "../_shared/analista-imagem.ts";
import { recortarImagem, type Caixa } from "../_shared/recorte-marca.ts";
import { imagemValida } from "../_shared/coleta.ts";
import { escolherFotoGenericaInedita, FOTO_ORIGEM_GENERICA } from "../_shared/foto-generica.ts";
import { garantirPreviaLeve } from "../_shared/previa-leve.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { carregarCidades, cidadePorNome } from "../_shared/cidades.ts";
import { decidirFormato, decidirImagem, ehAbrangenciaNacional, podeIrParaDobra, prioridadeDoTema, temaHeuristico, type DecisaoImagem, type OrigemPauta, type Prioridade, type Tema, type TipoImagem } from "../_shared/crivo-editorial.ts";
import { fotoLivrePorTema } from "../_shared/foto-tema.ts";
import { CREDITO_IA, fotoDaCidade, gerarIlustracaoTematica, imagemEhANoticia, MOTIVO_IMAGEM_E_NOTICIA } from "../_shared/imagem.ts";
import { avaliarCriticidade, carregarConfigCriticidade } from "../_shared/criticidade.ts";
import { ehDeHojeOuOntem, ehDoDia } from "../_shared/data-publicacao.ts";
import { classificarFoto, creditoParaExibir, ehAgenciaPublica, type FotoStatus } from "../_shared/foto-credito.ts";
import { escreverNota, publicarNotaNaColuna } from "../_shared/nota-coluna.ts";
import { garantirRegraTitulo, regraTituloPrompt } from "../_shared/titulo.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "google/gemini-2.5-flash";

const BASE_SYSTEM_PROMPT = `Você é editor-chefe do portal regional "Vozes Paranaenses".
Sua tarefa: a partir de FATOS JÁ APURADOS (fornecidos como JSON, não como
texto-fonte bruto), redigir UMA reportagem original em português brasileiro,
seguindo o Método DEL (Decomposição de Estrutura de Linguagem) + a regra do lide 5W1H
(O quê / Quem / Quando / Onde / Como / Por quê) na PRIMEIRA frase.

REGRAS INEGOCIÁVEIS:
1. Use SOMENTE os fatos fornecidos no JSON de entrada — nunca invente nomes,
   números, datas, cargos ou citações que não estejam ali.
2. Se um campo do JSON de fatos vier null ou vazio, não mencione esse ponto
   na matéria em vez de inventar um valor.
3. Tom editorial: informativo, direto, sem opinião, foco no impacto local.
   O PRIMEIRO parágrafo (lide) deve responder O QUÊ + QUEM + QUANDO + ONDE em
   até 30 palavras. COMO e POR QUÊ entram no 2º parágrafo.
4. Título: até 90 caracteres, sem clickbait, com o fato central. Nunca use
   "Prefeitura" no título; em release de prefeitura, abra pelo benefício
   ou fato concreto para a população (ver REGRA DO TÍTULO no fim).
5. Subtítulo: contexto complementar, até 160 caracteres.
6. Resumo: 2-3 frases, autocontido (para redes sociais e SEO).
7. Corpo: profundidade condicionada ao que foi apurado — se os fatos são
   ricos (dados, citações, contexto), escreva 6-10 parágrafos cobrindo tudo
   isso; se os fatos são escassos, escreva só o essencial (lide + como/por
   quê) e pare — nunca infle parágrafo com repetição ou generalidade só para
   alcançar um número maior.
8. TL;DR (answer-first): 2 a 3 frases curtas com a resposta direta ao "o que
   aconteceu?", otimizado para AI Overviews / ChatGPT / Perplexity.
9. FAQ: 3 a 5 perguntas frequentes que uma pessoa da região faria sobre esse
   fato, cada resposta com 1-3 frases baseadas SOMENTE nos fatos fornecidos.
   Se os fatos não permitirem perguntas úteis, retorne array vazio.

PROMPT MENTAL (responda internamente antes de escrever):
1. Qual é o fato? 2. Qual é a informação mais relevante? 3. Quem é o leitor?
4. Qual editoria? 5. Qual estrutura sintática devo usar? 6. Qual interpretação
editorial devo aplicar? 7. Qual linguagem representa o portal? 8. Existe
contexto suficiente? 9. Há dados verificáveis? 10. A notícia preserva o
padrão editorial do veículo?

Retorne APENAS JSON válido, sem markdown, no schema fornecido.`;

// modo "automatico" = chamado pelo pipeline (process-pending-clusters): aplica
// o crivo (matéria/nota/descarte), o validador do dia e a publicação
// automática pela criticidade. Sem modo = chamado por editor (Escrever
// agora, matéria manual, tecnologia): sempre gera matéria em rascunho.
type Payload = { cluster_id?: string; extracted_facts_id?: string; extra_instructions?: string; modo?: "automatico"; origem?: "manual" };

type RawFoto = {
  id: string;
  fonte_id?: string | null;
  url?: string | null;
  imagem_original_url: string | null;
  imagem_credito: string | null;
  foto_status: FotoStatus | null;
  data_publicacao_original: string | null;
  coletado_em: string | null;
  fonte: FonteRef | FonteRef[] | null;
};
type FonteRef = { nome: string; tipo: string; cidade_slug?: string | null; curadoria_editoria?: string | null };

type DnaSintatico = Record<string, string | undefined>;
type DnaSemantico = Record<string, string | undefined>;
type DnaLexical = Record<string, string | undefined>;
type Matriz = Record<string, string | undefined>;

type MemoriaEditorial = {
  missao?: string | null;
  valores?: string | null;
  posicionamento?: string | null;
  manual_estilo?: string | null;
  glossario?: Array<{ termo?: string; definicao?: string }> | null;
  siglas?: Array<{ sigla?: string; significado?: string }> | null;
  pessoas?: Array<{ nome?: string; cargo?: string; partido?: string; estado?: string }> | null;
  instituicoes?: Array<{ nome?: string; tipo?: string }> | null;
};

type ExtractedFactsRow = {
  id: string;
  cluster_id: string;
  quem: string | null;
  o_que: string | null;
  quando: string | null;
  onde: string | null;
  por_que: string | null;
  dados: Record<string, unknown> | null;
  citacoes: Array<{ autor?: string; texto?: string }> | null;
  fontes: Array<{ url?: string; veiculo?: string }> | null;
};

type GeneratedPayload = {
  titulo: string;
  subtitulo?: string;
  resumo?: string;
  corpo: string;
  seo_title?: string;
  seo_description?: string;
  tldr?: string;
  faq?: Array<{ pergunta: string; resposta: string }>;
};

Deno.serve(comContextoIA("generate-article", async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  {
    const negado = await exigirInterno(req);
    if (negado) return negado;
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("EXTERNAL_SUPABASE_URL");
  const key = Deno.env.get("EXTERNAL_SUPABASE_SERVICE_ROLE_KEY");
  const aiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!url || !key) return json({ error: "missing_external_supabase_env" }, 500);
  if (!aiKey) return json({ error: "missing_lovable_api_key" }, 500);

  let body: Payload;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json_body" }, 400);
  }
  if (!body.cluster_id && !body.extracted_facts_id) {
    return json({ error: "missing_cluster_id_or_extracted_facts_id" }, 400);
  }

  const sb = createClient(url, key, { auth: { persistSession: false } });

  // 1. Buscar os fatos JÁ EXTRAÍDOS — nunca chama IA de extração aqui
  let facts: ExtractedFactsRow | null = null;
  if (body.extracted_facts_id) {
    const { data, error } = await sb
      .from("extracted_facts")
      .select("id, cluster_id, quem, o_que, quando, onde, por_que, dados, citacoes, fontes")
      .eq("id", body.extracted_facts_id)
      .maybeSingle();
    if (error) return json({ error: "facts_fetch_failed", detail: error.message }, 500);
    facts = data;
  } else if (body.cluster_id) {
    const { data, error } = await sb
      .from("extracted_facts")
      .select("id, cluster_id, quem, o_que, quando, onde, por_que, dados, citacoes, fontes")
      .eq("cluster_id", body.cluster_id)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return json({ error: "facts_fetch_failed", detail: error.message }, 500);
    facts = data;
  }

  if (!facts) {
    return json(
      { error: "facts_not_extracted_yet", hint: "Rode a função extract-facts para este cluster antes de gerar a matéria." },
      409,
    );
  }

  const clusterId = facts.cluster_id;
  identificarIA({ cluster_id: clusterId });

  // Segunda camada de proteção contra escrita duplicada: se esse cluster
  // já tem matéria gerada (de uma chamada concorrente, um retry, ou outro
  // caminho que dispare esta função), não gera de novo — devolve a que já
  // existe. Sem isso, bastava generate-article ser chamada duas vezes pro
  // mesmo cluster (o que aconteceu na prática) pra sair matéria triplicada.
  const { data: jaExiste } = await sb
    .from("generated_articles")
    .select("id, slug, titulo")
    .eq("cluster_id", clusterId)
    .maybeSingle();
  if (jaExiste) {
    return json({ ok: true, ja_existia: true, article: jaExiste, titulo: jaExiste.titulo });
  }

  const { data: cluster, error: cErr } = await sb
    .from("article_clusters")
    .select("id, regiao_id, categoria_id, interesse_score, cidade_slug, tema_crivo, prioridade_crivo, forcar_nota, curadoria_nacional, fonte_oficial, categoria:editorial_categories(slug)")
    .eq("id", clusterId)
    .maybeSingle();
  if (cErr || !cluster) return json({ error: "cluster_not_found", detail: cErr?.message }, 404);
  const categoriaRaw = cluster.categoria as { slug?: string } | { slug?: string }[] | null | undefined;
  const categoriaSlug = Array.isArray(categoriaRaw) ? categoriaRaw[0]?.slug : categoriaRaw?.slug;
  const automatico = body.modo === "automatico" && !(body.extra_instructions ?? "").trim();

  // Cidade e REGIÃO da notícia = cidade de que o fato trata (cidade_principal
  // apurada pela IA), não a cidade do jornal que publicou. Ex.: Palotina em
  // jornal de Curitiba → Oeste. Cai para a cidade detectada na coleta.
  const dados = (facts.dados ?? {}) as Record<string, unknown>;
  const cidades = await carregarCidades(sb);
  // Curadoria nacional/internacional não é reclassificada para região do PR.
  let cidade = cluster.curadoria_nacional ? null : (
    cidadePorNome(dados.cidade_principal as string | null, cidades)
    ?? (cluster.cidade_slug ? cidades.find((c) => c.slug === cluster.cidade_slug) ?? null : null)
  );
  let regiaoId: string = cidade?.regiao_id ?? cluster.regiao_id;

  const { data: caRows } = await sb.from("cluster_articles").select("raw_article_id").eq("cluster_id", clusterId);
  const rawIdsCluster = (caRows ?? []).map((r) => r.raw_article_id);

  // Veto 5W1H: sem as seis respostas nos fatos apurados, não escreve nada —
  // nem matéria nem nota. Vale também para o "Escrever agora" do editor.
  // Exceção: notícia policial passa com o mínimo (o quê e onde).
  const policial = cluster.tema_crivo === "seguranca" || categoriaSlug === "seguranca"
    || (!cluster.tema_crivo && temaHeuristico(`${facts.o_que ?? ""} ${facts.quem ?? ""}`) === "seguranca");
  const faltando = faltando5w1h({
    quem: facts.quem, o_que: facts.o_que, quando: facts.quando, onde: facts.onde,
    por_que: facts.por_que, como: dados.como,
  }, { policial });
  // Matéria criada pelo editor (Nova matéria): a decisão é dele — o 5W1H
  // incompleto não descarta, só fica registrado no log; o texto vai para revisão.
  const manual = body.origem === "manual";
  if (faltando.length && manual) {
    console.log(`[generate-article] cluster ${clusterId} manual com 5W1H incompleto (${faltando.join(", ")}) — segue para rascunho`);
  }
  if (faltando.length && !manual) {
    const motivo = motivoVeto5w1h(faltando);
    await encerrarCluster(sb, clusterId, rawIdsCluster, "descartado");
    await sb.from("article_clusters").update({ descarte_motivo: motivo }).eq("id", clusterId);
    console.log(`[generate-article] cluster ${clusterId} vetado — ${motivo}`);
    return json({ ok: true, vetado: true, motivo, faltando });
  }
  const { data: rawsData } = rawIdsCluster.length
    ? await sb.from("raw_articles")
      .select("id, fonte_id, url, imagem_original_url, imagem_credito, foto_status, data_publicacao_original, coletado_em, fonte:fontes(nome, tipo, cidade_slug, curadoria_editoria)")
      .in("id", rawIdsCluster)
    : { data: [] as RawFoto[] };
  const raws = (rawsData ?? []) as RawFoto[];
  const nomeFonte = (r: RawFoto) => (Array.isArray(r.fonte) ? r.fonte[0]?.nome : r.fonte?.nome) ?? null;
  const tipoFonte = (r: RawFoto) => (Array.isArray(r.fonte) ? r.fonte[0]?.tipo : r.fonte?.tipo) ?? null;
  const cidadeFonte = (r: RawFoto) => (Array.isArray(r.fonte) ? r.fonte[0]?.cidade_slug : r.fonte?.cidade_slug) ?? null;

  // ORIGEM da pauta decide o destino (ver _shared/crivo-editorial.ts):
  // release de prefeitura → nota na coluna regional; portal → matéria.
  // Cluster oficial é sempre de 1 release só (cluster-articles).
  const curadoriaFonte = (r: RawFoto) => (Array.isArray(r.fonte) ? r.fonte[0]?.curadoria_editoria : r.fonte?.curadoria_editoria) ?? null;
  const origem: OrigemPauta =
    cluster.fonte_oficial || (raws.length > 0 && raws.every((r) => tipoFonte(r) === "prefeitura"))
      ? "prefeitura"
      // Esportes, nacional, internacional e tecnologia: só texto.
      : cluster.curadoria_nacional || raws.some((r) => !!curadoriaFonte(r))
      ? "curadoria"
      : "portal";
  // Release de prefeitura fala da própria cidade: a cidade (e a região) é a
  // da prefeitura que publicou, não uma cidade citada no texto (ex.: "Coronel
  // Vivida apresenta experiência em encontro em Curitiba" é Sudoeste).
  if (origem === "prefeitura" && !cluster.curadoria_nacional) {
    const slugPref = raws.map(cidadeFonte).find(Boolean);
    const cidadePref = slugPref ? cidades.find((c) => c.slug === slugPref) ?? null : null;
    if (cidadePref) {
      cidade = cidadePref;
      regiaoId = cidadePref.regiao_id;
    }
  }
  // Portal: a cidade é a que a APURAÇÃO aponta. Sem ela, o palpite da coleta
  // (que pode vir do nome do jornal ou do rodapé: "O Presente - Marechal C.
  // Rondon") não vale. E fato de escala Brasil vai para Nacional, não para a
  // região do jornal (ex.: alerta de El Niño para o Sul do Brasil).
  if (origem === "portal" && !cidadePorNome(dados.cidade_principal as string | null, cidades)) {
    // Fato fora do PR com vínculo paranaense (reitor da PUC-PR morto nos EUA):
    // a região é a da cidade da pessoa/instituição (Curitiba → Metropolitana),
    // não a do jornal que publicou.
    // Só a região: o fato não aconteceu nessa cidade, então ela não vira tag.
    const vinculo = cidadePorNome(dados.cidade_vinculo as string | null, cidades);
    cidade = null;
    regiaoId = vinculo?.regiao_id ?? cluster.regiao_id;
    if (!vinculo && ehAbrangenciaNacional(facts.onde)) {
      const { data: nac } = await sb.from("regioes").select("id").eq("slug", "nacional").maybeSingle();
      if (nac?.id) regiaoId = nac.id;
    }
  }

  // Regra da foto: só foto com crédito institucional. Coletas antigas (sem
  // foto_status) são reclassificadas aqui. Prefeitura primeiro.
  const { data: veiculosRows } = await sb.from("fontes").select("nome").eq("tipo", "veiculo");
  const nomesVeiculos = (veiculosRows ?? []).map((f: { nome: string }) => f.nome);
  // Foto de PREFEITURA e de AGÊNCIA PÚBLICA (Agência Brasil, Senado, Câmara)
  // é sempre liberada; a regra do crédito vale para os veículos de imprensa.
  const statusFoto = (r: RawFoto): FotoStatus =>
    (tipoFonte(r) === "prefeitura" || ehAgenciaPublica(nomeFonte(r))) && r.imagem_original_url
      ? "autorizada"
      : r.foto_status ?? classificarFoto(r.imagem_original_url, r.imagem_credito, nomesVeiculos);
  // Logomarca, brasão, nome da prefeitura ou imagem padrão do site NÃO é
  // foto: a matéria sai só com texto (regra de 28/10/2026, caso Toledo).
  const logos = new Set<string>();
  // Foto de prefeitura com marca num canto: recorta na cópia (ver recorte-marca.ts).
  const marcasPorRaw = new Map<string, Caixa[]>();
  // Fase 1 (20/11/2026): no máximo 3 candidatas analisadas por pauta, prefeitura
  // primeiro (eram 8,3 análises de IA por pauta). As demais não viram capa.
  const MAX_ANALISES_FOTO = 3;
  const candidatasFoto = [...raws]
    .filter((r) => r.imagem_original_url && statusFoto(r) === "autorizada")
    .sort((a, b) => (tipoFonte(a) === "prefeitura" ? -1 : 0) - (tipoFonte(b) === "prefeitura" ? -1 : 0));
  const naoAnalisadas = new Set(candidatasFoto.slice(MAX_ANALISES_FOTO).map((r) => r.id));
  for (const r of candidatasFoto.slice(0, MAX_ANALISES_FOTO)) {
    // Só as candidatas a capa (as proibidas já não entram) — poupa a IA.
    if (await naoEhFotoDeVerdade(sb, aiKey, r, marcasPorRaw)) {
      logos.add(r.id);
      console.log(`[generate-article] imagem descartada (não é foto limpa: logomarca, marca d'água, nome de veículo ou padrão do site): ${r.imagem_original_url}`);
    }
  }
  const rawFotoAutorizada = [...raws]
    .sort((a, b) => (tipoFonte(a) === "prefeitura" ? -1 : 0) - (tipoFonte(b) === "prefeitura" ? -1 : 0))
    .find((r) => !logos.has(r.id) && !naoAnalisadas.has(r.id) && statusFoto(r) === "autorizada" && r.imagem_original_url) ?? null;
  const fotoStatus: FotoStatus = rawFotoAutorizada
    ? "autorizada"
    : raws.some((r) => r.imagem_original_url && !logos.has(r.id)) ? "proibida" : "sem_foto";

  // A imagem é a notícia (regra do editor, 18/12/2026): sem a foto real e
  // utilizável da fonte, a pauta é descartada ANTES de redigir. Matéria
  // criada pelo editor segue (a decisão é dele).
  if (!manual && !rawFotoAutorizada && imagemEhANoticia(`${facts.o_que ?? ""}`)) {
    await encerrarCluster(sb, clusterId, rawIdsCluster, "descartado");
    await sb.from("article_clusters").update({ descarte_motivo: MOTIVO_IMAGEM_E_NOTICIA }).eq("id", clusterId);
    console.log(`[generate-article] cluster ${clusterId} descartado — ${MOTIVO_IMAGEM_E_NOTICIA}`);
    return json({ ok: true, vetado: true, motivo: MOTIVO_IMAGEM_E_NOTICIA });
  }

  const tema = (cluster.tema_crivo as Tema | null) ?? temaHeuristico(`${facts.o_que ?? ""} ${facts.quem ?? ""}`);
  const prioridade = (cluster.prioridade_crivo as Prioridade | null) ?? prioridadeDoTema(tema);
  const configCriticidade = await carregConfig(sb);

  if (automatico) {
    // Validador do dia: a fonte publicou no MESMO dia em que coletamos, e a
    // coleta é recente (24h). Comparar com a hora atual descartava tudo o
    // que era escrito depois da meia-noite (o ciclo das 18h vai até 21h e a
    // fila pode atrasar).
    const doDiaDaColeta = (r: RawFoto) =>
      !!r.coletado_em &&
      Date.now() - new Date(r.coletado_em).getTime() < 24 * 3600_000 &&
      (tipoFonte(r) === "prefeitura"
        ? ehDeHojeOuOntem(r.data_publicacao_original, new Date(r.coletado_em))
        : ehDoDia(r.data_publicacao_original, new Date(r.coletado_em)));
    if (raws.length && !raws.some(doDiaDaColeta)) {
      await encerrarCluster(sb, clusterId, rawIdsCluster, "descartado");
      return json({ ok: true, ignorado: "fora_do_dia" });
    }
    const decisao = decidirFormato({
      origem,
      valorNoticioso: true,
      fotoStatus,
      forcarNota: !!cluster.forcar_nota,
      temRegiao: !!regiaoId,
    });
    if (decisao.formato === "descartar") {
      await encerrarCluster(sb, clusterId, rawIdsCluster, "descartado");
      return json({ ok: true, ignorado: decisao.motivo });
    }
    if (decisao.formato === "nota") {
      const { data: regiaoRow } = await sb.from("regioes").select("nome").eq("id", regiaoId).maybeSingle();
      const regiaoNome = (regiaoRow as { nome?: string } | null)?.nome ?? "Paraná";
      const nota = await escreverNota(facts, cidade?.nome ?? regiaoNome, regiaoNome, aiKey);
      if ("error" in nota) return json(nota, 502);
      // Regra do título: sem "Prefeitura"; a cidade já é o destaque da nota.
      nota.titulo = (await garantirRegraTitulo({
        titulo: nota.titulo, cidadeTag: cidade?.nome ?? null, contexto: nota.corpo, aiKey, maxChars: 80,
      })).titulo;
      const crit = await avaliarCriticidade(
        { titulo: nota.titulo, corpo: nota.corpo, fatos: { ...facts, dados }, formato: "nota", categoria: categoriaSlug },
        aiKey, configCriticidade,
      );
      const fonteRaw = raws[0];
      const fontesFatos = (facts.fontes ?? []) as Array<{ url?: string; veiculo?: string }>;
      const resultado = await publicarNotaNaColuna(sb, {
        cidadeSlug: cidade?.slug ?? null,
        regiaoId,
        clusterId,
        titulo: nota.titulo,
        corpo: nota.corpo,
        fonteNome: (fonteRaw && nomeFonte(fonteRaw)) ?? fontesFatos[0]?.veiculo ?? null,
        fonteUrl: fontesFatos[0]?.url ?? null,
        tema,
        dataOriginal: raws.map((r) => r.data_publicacao_original).filter(Boolean).sort()[0] ?? null,
        criticidade: crit,
      });
      if ("error" in resultado) return json(resultado, 500);
      await encerrarCluster(sb, clusterId, rawIdsCluster, "rascunho_gerado");
      return json({ ok: true, formato: "nota", nota: resultado, motivo: decisao.motivo, criticidade: crit });
    }
  }

  // 1b. Carregar o agente redator especializado da editoria (se existir e
  // estiver ativo) — o prompt-base do agente é injetado ANTES do system
  // padrão, permitindo tom/estilo por editoria (política, esporte, cidades…).
  let systemPrompt = BASE_SYSTEM_PROMPT;
  // Política: noticiar, nunca opinar. Vem DEPOIS do agente da editoria (ver
  // abaixo) para valer mesmo se o prompt do agente disser outra coisa.
  const NEUTRALIDADE_POLITICA = `## POLÍTICA — NEUTRALIDADE OBRIGATÓRIA (prioridade sobre qualquer instrução de estilo)
Você é repórter, não comentarista. Relate o fato; não tome partido.
- Sem adjetivo ou advérbio de valor sobre pessoa, partido, governo ou proposta ("polêmico", "desastroso", "histórico", "acertadamente", "manobra", "ataque").
- Toda afirmação, número ou crítica é atribuída a quem a fez ("segundo o senador X", "de acordo com o Ministério").
- Use verbos neutros de atribuição: "disse", "afirmou", "declarou". Evite "admitiu", "confessou", "alegou", "rebateu".
- Em assunto controverso, registre as posições que constam nos fatos apurados, com o mesmo peso e sem escolher a "certa". Se os fatos só trazem um lado, não invente o outro e não insinue nada.
- Nomeie partido e cargo de forma padronizada (Nome (PARTIDO-UF), cargo), igual para todos.
- Título descreve o fato (quem fez o quê), sem ironia, sem pergunta e sem rótulos ideológicos ("esquerda", "direita", "bolsonarista", "petista") — a menos que sejam o próprio fato e estejam atribuídos.
- Nada de previsão, especulação ou "o que isso significa" sem fonte nos fatos.`;
  if (cluster.categoria_id) {
    const [{ data: agente }, { data: memoria }, { data: profundidade }] = await Promise.all([
      sb.from("agentes_redatores")
        .select("instrucoes_base, exemplo_texto, ativo, dna_sintatico, dna_semantico, dna_lexical, matriz_editorial")
        .eq("categoria_id", cluster.categoria_id).maybeSingle(),
      sb.from("memoria_editorial")
        .select("missao, valores, posicionamento, manual_estilo, glossario, siglas, pessoas, instituicoes")
        .eq("singleton", true).maybeSingle(),
      sb.from("reforco_profundidade_editorial")
        .select("instrucoes").eq("ativo", true).limit(1).maybeSingle(),
    ]);
    if (agente?.ativo) {
      const del = buildDelPrompt(agente as {
        instrucoes_base?: string; exemplo_texto?: string | null;
        dna_sintatico?: DnaSintatico; dna_semantico?: DnaSemantico;
        dna_lexical?: DnaLexical; matriz_editorial?: Matriz;
      }, memoria as MemoriaEditorial | null);
      if (del.trim()) systemPrompt = `${del}\n\n---\n\n${BASE_SYSTEM_PROMPT}`;
    }
    if (profundidade?.instrucoes?.trim()) {
      systemPrompt = `${systemPrompt}\n\n---\n\n${profundidade.instrucoes.trim()}`;
    }
  }

  // Instruções extras do editor (usado pelo fluxo manual-article — ex.: "focar no impacto em Maringá")
  const extra = (body.extra_instructions ?? "").trim();
  if (extra) {
    systemPrompt = `${systemPrompt}\n\n---\n\n## INSTRUÇÕES ADICIONAIS DO EDITOR (prioridade máxima sobre estilo, sem inventar fatos)\n${extra}`;
  }

  // Regra do título: sem "Prefeitura"; com cidade identificada (vira tag),
  // o título não repete a cidade — ela vai para o lide. Ver _shared/titulo.ts.
  const cidadeTag = cidade?.nome ?? null;
  systemPrompt = `${systemPrompt}\n\n---\n\n${regraTituloPrompt(cidadeTag)}`;

  if (categoriaSlug === "politica") systemPrompt = `${systemPrompt}\n\n---\n\n${NEUTRALIDADE_POLITICA}`;

  // 2. Chamar IA — só para redação (Método DEL), a partir dos fatos já prontos
  const userPrompt = buildUserPrompt(facts, dados);
  const aiResult = await generateArticleJson(systemPrompt, userPrompt, aiKey);
  if ("error" in aiResult) return json(aiResult, aiResult.httpStatus ?? 502);
  const parsed = aiResult.parsed;
  const tituloFinal = await garantirRegraTitulo({
    titulo: parsed.titulo, cidadeTag, contexto: `${parsed.resumo ?? ""}\n${parsed.corpo}`, aiKey,
  });
  if (tituloFinal.ajustado) {
    console.log(`[generate-article] título ajustado (${tituloFinal.motivos.join("; ")}): "${parsed.titulo}" → "${tituloFinal.titulo}"`);
    parsed.titulo = tituloFinal.titulo;
  }

  const baseSlug = slugify(parsed.titulo);
  // Garante unicidade por (regiao_id, slug). Se colidir com uma matéria já
  // existente na mesma região, adiciona sufixo curto do cluster_id.
  let slug = baseSlug;
  {
    const { data: existing } = await sb
      .from("generated_articles")
      .select("id")
      .eq("regiao_id", regiaoId)
      .eq("slug", baseSlug)
      .maybeSingle();
    if (existing) {
      const suffix = String(clusterId).replace(/-/g, "").slice(0, 6);
      slug = `${baseSlug}-${suffix}`;
    }
  }
  const cidadePrincipal = cidade?.nome ?? (dados.cidade_principal as string | null) ?? null;
  const cidadesMencionadas = (dados.cidades_mencionadas as string[] | undefined) ?? [];

  // Trava de duplicidade: duas fontes sobre o mesmo fato podem ter virado
  // clusters diferentes. Candidatas = matérias das últimas 72h da mesma cidade
  // (ou região, sem cidade) com termos em comum no título; um agente de IA
  // confirma se é o MESMO fato. Se for, descarta esta em vez de publicar de novo.
  {
    const desde = new Date(Date.now() - 72 * 3_600_000).toISOString();
    let q = sb.from("generated_articles")
      .select("id, titulo, subtitulo, slug, fatos_5w1h")
      .in("status", ["publicado", "rascunho"])
      .gte("gerado_em", desde)
      .neq("cluster_id", clusterId)
      .limit(80);
    q = cidadePrincipal ? q.eq("cidade_principal", cidadePrincipal) : q.eq("regiao_id", regiaoId);
    const { data: recentes } = await q;
    const tituloNovo = `${parsed.titulo} ${parsed.subtitulo ?? ""}`;
    const textoNovo = `${parsed.titulo}\n${parsed.subtitulo ?? ""}\nO quê: ${facts.o_que ?? ""}\nQuem: ${facts.quem ?? ""}\nQuando: ${facts.quando ?? ""}\nOnde: ${facts.onde ?? ""}`;
    type Recente = { id: string; titulo: string; subtitulo: string | null; slug: string; fatos_5w1h: Record<string, string | null> | null };
    const candidatas = ((recentes ?? []) as Recente[])
      .filter((a) => candidatoDuplicata(tituloNovo, `${a.titulo} ${a.subtitulo ?? ""}`))
      .slice(0, 4);
    for (const a of candidatas) {
      const f = a.fatos_5w1h ?? {};
      const textoA = `${a.titulo}\n${a.subtitulo ?? ""}\nO quê: ${f.o_que ?? ""}\nQuem: ${f.quem ?? ""}\nQuando: ${f.quando ?? ""}\nOnde: ${f.onde ?? ""}`;
      if (body.origem !== "manual" && await mesmoFato(textoNovo, textoA, aiKey)) {
        const motivo = `Duplicata: o mesmo fato já está na matéria "${a.titulo}" (${a.slug}).`;
        await encerrarCluster(sb, clusterId, rawIdsCluster, "descartado");
        await sb.from("article_clusters").update({ descarte_motivo: motivo }).eq("id", clusterId);
        console.log(`[generate-article] cluster ${clusterId} descartado — ${motivo}`);
        return json({ ok: true, duplicata: true, motivo, artigo_existente: a.id });
      }
    }
  }

  // 3. Persistir generated_articles (rascunho) — extracted_facts já existe, não regrava
  // deno-lint-ignore prefer-const
  let { data: inserted, error: insErr } = await sb
    .from("generated_articles")
    .insert({
      cluster_id: clusterId,
      regiao_id: regiaoId,
      categoria_id: cluster.categoria_id,
      formato: "materia",
      tema_crivo: tema,
      prioridade_crivo: prioridade,
      slug,
      titulo: parsed.titulo,
      subtitulo: parsed.subtitulo ?? null,
      resumo: parsed.resumo ?? null,
      corpo: parsed.corpo,
      seo_title: parsed.seo_title ?? parsed.titulo,
      seo_description: parsed.seo_description ?? parsed.resumo ?? null,
      cidade_principal: cidadePrincipal,
      cidades_mencionadas: cidadesMencionadas,
      tldr: parsed.tldr ?? null,
      fatos_5w1h: {
        quem: facts.quem, o_que: facts.o_que, quando: facts.quando, onde: facts.onde,
        por_que: facts.por_que, como: dados.como ?? null,
      },
      faq: Array.isArray(parsed.faq) ? parsed.faq : [],
      status: "rascunho",
    })
    .select("id, slug")
    .single();

  if (insErr) {
    // Corrida: mesmo com a checagem acima, dois clusters podem tentar o mesmo
    // slug ao mesmo tempo. Tenta de novo com sufixo do cluster_id.
    if (/generated_articles_regiao_id_slug_key|duplicate key/i.test(insErr.message)) {
      const suffix = String(clusterId).replace(/-/g, "").slice(0, 8);
      const retrySlug = `${baseSlug}-${suffix}`;
      const { data: retry, error: retryErr } = await sb
        .from("generated_articles")
        .insert({
          cluster_id: clusterId,
          regiao_id: regiaoId,
          categoria_id: cluster.categoria_id,
          formato: "materia",
          tema_crivo: tema,
          prioridade_crivo: prioridade,
          slug: retrySlug,
          titulo: parsed.titulo,
          subtitulo: parsed.subtitulo ?? null,
          resumo: parsed.resumo ?? null,
          corpo: parsed.corpo,
          seo_title: parsed.seo_title ?? parsed.titulo,
          seo_description: parsed.seo_description ?? parsed.resumo ?? null,
          cidade_principal: cidadePrincipal,
          cidades_mencionadas: cidadesMencionadas,
          tldr: parsed.tldr ?? null,
          fatos_5w1h: {
            quem: facts.quem, o_que: facts.o_que, quando: facts.quando, onde: facts.onde,
            por_que: facts.por_que, como: dados.como ?? null,
          },
          faq: Array.isArray(parsed.faq) ? parsed.faq : [],
          status: "rascunho",
        })
        .select("id, slug")
        .single();
      if (retryErr) return json({ error: "insert_failed", detail: retryErr.message }, 500);
      // reatribui para o fluxo seguinte
      inserted = retry;
    } else {
      return json({ error: "insert_failed", detail: insErr.message }, 500);
    }
  }
  if (!inserted) return json({ error: "insert_failed", detail: "inserção sem retorno de dados" }, 500);
  identificarIA({ artigo_id: inserted.id });

  // A partir daqui a matéria já existe. Marca o cluster como concluído ANTES
  // de qualquer tarefa auxiliar (ex.: copiar foto externa), para uma demora de
  // rede não deixar a pauta presa em `selecionado_cota`/`fatos_extraidos`.
  await markClusterDone(sb, clusterId);

  // Primeira dobra da home: portal sempre; prefeitura só das 20 maiores
  // cidades (cidades.destaque_home). Update separado e tolerante: antes da
  // 072 a coluna não existe e a matéria não pode falhar por isso.
  try {
    let cidadeDestaque = false;
    if (origem === "prefeitura" && cidade) {
      const { data: c } = await sb.from("cidades").select("destaque_home").eq("slug", cidade.slug).maybeSingle();
      cidadeDestaque = !!(c as { destaque_home?: boolean } | null)?.destaque_home;
    }
    await sb.from("generated_articles")
      .update({ destaque_home: podeIrParaDobra(origem, cidadeDestaque) })
      .eq("id", inserted.id);
  } catch (_) {
    // sem a coluna, a home trata a matéria como elegível (comportamento antigo)
  }

  // 3b. Imagem — regras de out/2026 (risco zero com foto de terceiros),
  // ver decidirImagem() em _shared/crivo-editorial.ts:
  //   prefeitura → foto da própria prefeitura ou nenhuma
  //   curadoria (esportes, nacional, internacional, tecnologia) → nenhuma
  //   portal → foto com crédito institucional; senão ilustração por IA
  //     (tema geral) ou foto real da cidade (Commons, licença livre); fato
  //     específico sem foto liberada → nenhuma (VAPT-VUPT)
  // Matéria do editor (fora do automático) mantém a foto geral da cidade/
  // região como reserva — exceto curadoria e esportes, que são só texto.
  let fotoOrigem: "fonte_autorizada" | "cidade_geral" | "regiao_geral" | "commons_tema" | "ilustracao_ia" | "generica_institucional" | "nenhuma" = "nenhuma";
  // Foto única por assunto (regra de 30/10/2026): foto de arquivo, da cidade
  // ou livre do tema que OUTRA matéria recente de outro assunto já usa não
  // entra — se só sobrar foto repetida, a pauta vira nota na coluna.
  const emUso = await fotosEmUso(sb, inserted.id, parsed.titulo);
  let fotoRepetida = false;
  try {
    const { data: imgRow } = await sb.from("article_clusters").select("imagem_tipo").eq("id", clusterId).maybeSingle();
    const tipoImagem = ((imgRow as { imagem_tipo?: string } | null)?.imagem_tipo ?? null) as TipoImagem | null;
    const regraNova = automatico || origem === "curadoria" || categoriaSlug === "esportes";
    const decisaoImagem: DecisaoImagem = regraNova
      ? decidirImagem({ origem, fotoStatus, categoriaSlug: categoriaSlug ?? null, tipoImagem, temCidade: !!cidade })
      : rawFotoAutorizada ? "fonte" : "foto_cidade";

    if (decisaoImagem === "fonte" && rawFotoAutorizada?.imagem_original_url) {
      const copiada = await copiarFotoParaStorage(sb, rawFotoAutorizada.imagem_original_url, inserted.id, marcasPorRaw.get(rawFotoAutorizada.id));
      if (copiada) {
        await sb.from("generated_articles").update({
          imagem_original_url: copiada,
          imagem_capa_url: copiada,
          og_image_url: copiada,
          imagem_credito: rawFotoAutorizada.imagem_credito?.trim()
            ? creditoParaExibir(rawFotoAutorizada.imagem_credito)
            : ehAgenciaPublica(nomeFonte(rawFotoAutorizada))
            // "Agência Brasil — Política" → "Foto: Agência Brasil"
            ? `Foto: ${(nomeFonte(rawFotoAutorizada) ?? "").split(/\s+[—–-]\s+|\s*\(/)[0]}`
            : `Foto: Divulgação/${nomeFonte(rawFotoAutorizada) ?? "Prefeitura"}`,
        }).eq("id", inserted.id);
        fotoOrigem = "fonte_autorizada";
      }
    } else if (decisaoImagem === "ilustracao_ia") {
      // 1º foto real de licença livre do tema (Commons/Agência Brasil);
      // 2º imagem realista de IA, só do tema. Tema sensível: sem imagem.
      const livre = await fotoLivrePorTema({
        sb, aiKey, articleId: inserted.id,
        titulo: parsed.titulo, resumo: parsed.resumo ?? null, escopo: categoriaSlug ?? "geral",
      });
      const livreRepetida = !!livre && !("sensivel" in livre) && !!livre.credito && emUso.creditos.has(livre.credito);
      if (livreRepetida) fotoRepetida = true;
      if (livre && !("sensivel" in livre) && !livreRepetida) {
        await sb.from("generated_articles").update({
          imagem_capa_url: livre.url,
          og_image_url: livre.url,
          imagem_credito: livre.credito,
          imagem_legenda: livre.legenda,
        }).eq("id", inserted.id);
        fotoOrigem = "commons_tema";
      }
      const tema = `${parsed.titulo}. ${parsed.resumo ?? ""}`;
      // IA só do tema e nunca em tema policial (gerarIlustracaoTematica recusa).
      const temaSensivel = !!livre && "sensivel" in livre;
      const url = fotoOrigem !== "nenhuma" || temaSensivel
        ? null
        : await gerarIlustracaoTematica({ sb, aiKey, articleId: inserted.id, tema, categoriaSlug: categoriaSlug ?? null });
      if (url) {
        await sb.from("generated_articles").update({
          imagem_capa_url: url,
          og_image_url: url,
          imagem_credito: CREDITO_IA,
          imagem_legenda: "Imagem ilustrativa gerada por inteligência artificial",
        }).eq("id", inserted.id);
        fotoOrigem = "ilustracao_ia";
      }
    } else if (decisaoImagem === "foto_cidade" && cidade && emUso.cidades.has(cidade.nome)) {
      fotoRepetida = true; // a vista da cidade já ilustra outra matéria recente
    } else if (decisaoImagem === "foto_cidade" && cidade) {
      const foto = await fotoDaCidade(sb, cidade);
      const copiada = foto ? (await copiarFotoParaStorage(sb, foto.url, inserted.id)) ?? foto.url : null;
      if (foto && copiada) {
        await sb.from("generated_articles").update({
          imagem_capa_url: copiada,
          og_image_url: copiada,
          imagem_credito: foto.credito,
          imagem_legenda: `Vista de ${cidade.nome} (imagem ilustrativa)`,
        }).eq("id", inserted.id);
        fotoOrigem = "cidade_geral";
      }
    }

    // Editor (fora do automático): reserva antiga com a foto da região.
    if (!regraNova && fotoOrigem === "nenhuma") {
      const { data: fotoRegiao } = await sb.from("regioes").select("hero_image_url").eq("id", regiaoId).maybeSingle();
      const urlGeral = (fotoRegiao as { hero_image_url?: string | null } | null)?.hero_image_url ?? null;
      if (urlGeral) {
        fotoOrigem = "regiao_geral";
        await sb.from("generated_articles").update({
          imagem_capa_url: urlGeral,
          og_image_url: urlGeral,
          imagem_credito: "Imagem ilustrativa",
        }).eq("id", inserted.id);
      }
    }
  } catch (_) {
    // Falha na foto não bloqueia a matéria — o editor pode ajustar a capa.
  }

  // Segurança e esportes sem foto liberada: foto genérica de assessoria
  // (banco curado em _shared/foto-generica.ts, crédito institucional,
  // legenda de imagem de arquivo). Não conta como foto real do fato.
  if (fotoOrigem === "nenhuma") {
    const escolha = escolherFotoGenericaInedita(categoriaSlug ?? null, parsed.resumo ?? "", inserted.id, emUso.urls, parsed.titulo);
    if (escolha && "repetida" in escolha) fotoRepetida = true;
    const generica = escolha && "foto" in escolha ? escolha.foto : null;
    if (generica) {
      try {
        await sb.from("generated_articles").update({
          imagem_capa_url: generica.url,
          og_image_url: generica.url,
          imagem_credito: generica.credito,
          imagem_legenda: generica.legenda,
        }).eq("id", inserted.id);
        fotoOrigem = FOTO_ORIGEM_GENERICA;
      } catch (_) { /* segue sem foto */ }
    }
  }

  // A imagem é a notícia (18/12/2026): o título final diz que o fato são
  // fotos/vídeo e a matéria não ficou com a foto real da fonte → descarta
  // (não sai só com texto, com foto de arquivo nem com ilustração).
  if (!manual && fotoOrigem !== "fonte_autorizada" && imagemEhANoticia(`${parsed.titulo}. ${parsed.subtitulo ?? ""}`)) {
    await sb.from("generated_articles").delete().eq("id", inserted.id);
    await encerrarCluster(sb, clusterId, rawIdsCluster, "descartado");
    await sb.from("article_clusters").update({ descarte_motivo: MOTIVO_IMAGEM_E_NOTICIA }).eq("id", clusterId);
    console.log(`[generate-article] cluster ${clusterId} descartado depois de redigir — ${MOTIVO_IMAGEM_E_NOTICIA}`);
    return json({ ok: true, vetado: true, motivo: MOTIVO_IMAGEM_E_NOTICIA });
  }

  // Só havia foto repetida (de outra matéria recente de outro assunto): em
  // vez de repetir a imagem, a pauta vira nota na coluna "Vozes {Região}"
  // (regra do editor, 30/10/2026). O rascunho recém-criado é apagado.
  if (automatico && fotoOrigem === "nenhuma" && fotoRepetida && regiaoId) {
    try {
      const { data: regiaoRow } = await sb.from("regioes").select("nome").eq("id", regiaoId).maybeSingle();
      const regiaoNome = (regiaoRow as { nome?: string } | null)?.nome ?? "Paraná";
      const nota = await escreverNota(facts, cidade?.nome ?? regiaoNome, regiaoNome, aiKey);
      if (!("error" in nota)) {
        nota.titulo = (await garantirRegraTitulo({
          titulo: nota.titulo, cidadeTag: cidade?.nome ?? null, contexto: nota.corpo, aiKey, maxChars: 80,
        })).titulo;
        const critNota = await avaliarCriticidade(
          { titulo: nota.titulo, corpo: nota.corpo, fatos: { ...facts, dados }, formato: "nota", categoria: categoriaSlug },
          aiKey, configCriticidade,
        );
        const fontesFatos = (facts.fontes ?? []) as Array<{ url?: string; veiculo?: string }>;
        const resultado = await publicarNotaNaColuna(sb, {
          cidadeSlug: cidade?.slug ?? null,
          regiaoId,
          clusterId,
          titulo: nota.titulo,
          corpo: nota.corpo,
          fonteNome: (raws[0] && nomeFonte(raws[0])) ?? fontesFatos[0]?.veiculo ?? null,
          fonteUrl: fontesFatos[0]?.url ?? null,
          tema,
          dataOriginal: raws.map((r) => r.data_publicacao_original).filter(Boolean).sort()[0] ?? null,
          criticidade: critNota,
        });
        if (!("error" in resultado)) {
          await sb.from("generated_articles").delete().eq("id", inserted.id);
          await encerrarCluster(sb, clusterId, rawIdsCluster, "rascunho_gerado");
          console.log(`[generate-article] foto só repetida → nota na coluna: "${nota.titulo}"`);
          return json({ ok: true, formato: "nota", nota: resultado, motivo: "foto_repetida", criticidade: critNota });
        }
      }
    } catch (_) {
      // falhou a nota: segue como matéria só com texto (nunca com foto repetida)
    }
  }

  // Prévia leve (og:image ≤ ~280 KB) para o WhatsApp mostrar a foto.
  if (fotoOrigem !== "nenhuma") {
    try {
      const { data: og } = await sb.from("generated_articles").select("og_image_url").eq("id", inserted.id).maybeSingle();
      await garantirPreviaLeve(sb, inserted.id, (og as { og_image_url?: string | null } | null)?.og_image_url);
    } catch (_) { /* prévia não trava a matéria */ }
  }

  // Curadoria (política, nacional, internacional, esportes) COM foto liberada
  // concorre à manchete da home. Sem foto, a home a mostra nas manchetes da
  // coluna da direita (listDestaquesNacionais) — não depende desta marca.
  if (origem === "curadoria" && fotoOrigem === "fonte_autorizada") {
    try {
      await sb.from("generated_articles").update({ destaque_home: true }).eq("id", inserted.id);
    } catch (_) { /* sem a coluna (antes da 072) */ }
  }

  // 3c. Criticidade decide se publica sozinha ou vai para a fila humana.
  const crit = await avaliarCriticidade(
    { titulo: parsed.titulo, corpo: parsed.corpo, fatos: { ...facts, dados }, formato: "materia", categoria: categoriaSlug },
    aiKey, configCriticidade,
  );

  // Trava contra duplicidade: se o clustering não juntou duas fontes que
  // cobriram o MESMO fato, o título parecido com algo das últimas 48h na
  // mesma categoria+região manda para revisão (conteúdo duplicado é
  // "baixo valor" para o AdSense).
  let possivelDuplicata = false;
  if (cluster.categoria_id) {
    const desde48h = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const { data: recentes } = await sb
      .from("generated_articles")
      .select("titulo")
      .eq("categoria_id", cluster.categoria_id)
      .eq("regiao_id", regiaoId)
      .gte("gerado_em", desde48h)
      .neq("id", inserted.id);
    if (recentes?.length) {
      possivelDuplicata = recentes.some((r) => tituloMuitoParecido(parsed.titulo, r.titulo));
    }
  }
  const motivos = [...crit.motivos, ...(possivelDuplicata ? ["título muito parecido com matéria das últimas 48h"] : [])];

  // Modo automático: publica se a criticidade não pediu revisão. Modo
  // editor: mantém a regra antiga (interesse muito alto e categoria não
  // sensível), agora também condicionada à criticidade.
  const AUTO_PUBLISH_INTERESSE_MINIMO = 3.5;
  const categoriaSensivel = categoriaSlug === "seguranca";
  const podeAutoPublicar = !crit.revisao && !possivelDuplicata && (
    automatico ||
    (!categoriaSensivel && (cluster.interesse_score ?? 0) >= AUTO_PUBLISH_INTERESSE_MINIMO)
  );
  await sb.from("generated_articles").update({
    foto_origem: fotoOrigem,
    criticidade_nivel: crit.nivel,
    criticidade_score: crit.score,
    criticidade_motivos: motivos,
    criticidade_avaliada_em: new Date().toISOString(),
    ...(podeAutoPublicar
      ? { status: "publicado", publicado_automaticamente: true, publicado_em: new Date().toISOString() }
      : {}),
  }).eq("id", inserted.id);
  if (!podeAutoPublicar) {
    console.log(`[generate-article] fila de revisão (${crit.nivel}): "${parsed.titulo}" — ${motivos.join("; ")}`);
  }

  // 5. Marcar raws desse cluster como processados
  const { data: ca } = await sb.from("cluster_articles").select("raw_article_id").eq("cluster_id", clusterId);
  const rawIds = (ca ?? []).map((r) => r.raw_article_id);
  if (rawIds.length) await sb.from("raw_articles").update({ processado: true }).in("id", rawIds);

  return json({
    ok: true,
    article: inserted,
    model: MODEL,
    titulo: parsed.titulo,
    publicado_automaticamente: podeAutoPublicar,
    foto_origem: fotoOrigem,
    criticidade: { nivel: crit.nivel, revisao: crit.revisao || possivelDuplicata, motivos },
  });
}));

// deno-lint-ignore no-explicit-any
async function carregConfig(sb: any) {
  try { return await carregarConfigCriticidade(sb); } catch { return undefined; }
}

// deno-lint-ignore no-explicit-any
async function encerrarCluster(sb: any, clusterId: string, rawIds: string[], status: "descartado" | "rascunho_gerado") {
  if (status === "rascunho_gerado") await markClusterDone(sb, clusterId);
  else await sb.from("article_clusters").update({ status }).eq("id", clusterId);
  if (rawIds.length) await sb.from("raw_articles").update({ processado: true }).in("id", rawIds);
}

// Copia a foto institucional para o storage (a fonte pode tirar do ar depois).
// deno-lint-ignore no-explicit-any
/**
 * A imagem da fonte é logomarca / nome da instituição / imagem padrão do
 * site? Três crivos, do mais barato ao mais caro: nome do arquivo, a mesma
 * imagem em 3+ notícias diferentes da fonte (30 dias) e a IA de visão.
 */
async function naoEhFotoDeVerdade(sb: any, aiKey: string, r: RawFoto, marcasPorRaw?: Map<string, Caixa[]>): Promise<boolean> {
  const u = r.imagem_original_url;
  if (!u) return false;
  if (!imagemValida(u)) return true;
  // Mesma imagem em 3+ notícias diferentes = imagem padrão do site. Só para
  // prefeitura: agência pública (Senado, Agência Brasil) repete foto real.
  const fonte = Array.isArray(r.fonte) ? r.fonte[0] : r.fonte;
  if (r.fonte_id && fonte?.tipo === "prefeitura") {
    try {
      const { data } = await sb.from("raw_articles").select("url")
        .eq("fonte_id", r.fonte_id).eq("imagem_original_url", u)
        .gte("coletado_em", new Date(Date.now() - 30 * 86400_000).toISOString())
        .limit(20);
      const urls = new Set(((data ?? []) as { url: string | null }[]).map((x) => x.url ?? ""));
      if (urls.size >= 3) return true;
    } catch (_) { /* segue para a IA */ }
  }
  // Prefeitura: a foto publica sempre (regra de 29/10/2026). Só é recusada a
  // imagem que NÃO é foto (logo, brasão, arte, texto). Marca num canto é
  // recortada na cópia, quando der.
  if (fonte?.tipo === "prefeitura") {
    let a: Awaited<ReturnType<typeof analisarMarcas>> = null;
    try { a = await analisarMarcas(aiKey, u); } catch (_) { a = null; }
    if (a?.tipo === "nao_e_foto") return true;
    if (a?.tipo === "foto_com_marca" && a.marcas.length) marcasPorRaw?.set(r.id, a.marcas);
    return false;
  }
  // Portal: só foto limpa (sem logomarca, marca d'água ou nome de veículo).
  // Sem resposta da IA, não entra (fail-closed).
  let limpa: boolean | null = null;
  try { limpa = await fotoLimpa(aiKey, u); } catch (_) { limpa = null; }
  if (limpa === null) return fonte?.tipo !== "prefeitura";
  return !limpa;
}

async function copiarFotoParaStorage(sb: any, srcUrl: string, articleId: string, marcas?: Caixa[]): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_000);
  try {
    const imgRes = await fetch(srcUrl, {
      headers: { "User-Agent": "VozesParanaensesBot/1.0 (+https://vozesparanaenses.com.br)" },
      signal: controller.signal,
    });
    if (!imgRes.ok) return null;
    let buf = new Uint8Array(await imgRes.arrayBuffer());
    let mime = imgRes.headers.get("content-type")?.split(";")[0].trim() || "image/jpeg";
    if (!/^image\//.test(mime) || buf.byteLength <= 1024) return null;
    // Foto de prefeitura com marca: recorta fora a marca (se der).
    if (marcas?.length) {
      const recortada = await recortarImagem(buf, marcas);
      if (recortada) {
        buf = new Uint8Array(recortada);
        mime = "image/jpeg";
        console.log(`[generate-article] marca recortada da foto ${srcUrl}`);
      }
    }
    const ext = mime.split("/")[1]?.split("+")[0] ?? "jpg";
    const path = `${articleId}/original.${ext}`;
    const { error } = await sb.storage.from("article-covers").upload(path, buf, { contentType: mime, upsert: true });
    if (error) return null;
    return sb.storage.from("article-covers").getPublicUrl(path).data.publicUrl as string;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function generateArticleJson(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
): Promise<
  | { parsed: GeneratedPayload }
  | { error: string; detail?: string; status?: number; raw?: string; httpStatus?: number }
> {
  const basePayload = {
    model: MODEL,
    temperature: 0.15,
    max_tokens: 2600,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    response_format: { type: "json_object" },
  };

  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await chamarIA("redacao", AI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(attempt === 1
        ? basePayload
        : {
            ...basePayload,
            max_tokens: 1800,
            temperature: 0,
            messages: [
              { role: "system", content: `${systemPrompt}\n\nSe houver qualquer risco de JSON inválido, reduza o texto e retorne APENAS JSON compacto válido.` },
              { role: "user", content: userPrompt },
            ],
          }),
    });

    if (res.status === 429) return { error: "rate_limited", httpStatus: 429 };
    if (res.status === 402) return { error: "ai_credits_exhausted", httpStatus: 402 };
    if (!res.ok) {
      const t = await res.text();
      if (attempt === 2) return { error: "ai_gateway_error", status: res.status, detail: t.slice(0, 500), httpStatus: 502 };
      continue;
    }

    const aiJson = await res.json();
    const choiceError = aiJson?.choices?.[0]?.error;
    if (choiceError) {
      if (attempt === 2) {
        return { error: "ai_choice_error", detail: choiceError?.message ?? "Modelo encerrou sem JSON.", httpStatus: 502 };
      }
      continue;
    }

    const content = aiJson?.choices?.[0]?.message?.content;
    if (!content) {
      if (attempt === 2) return { error: "ai_empty_response", httpStatus: 502 };
      continue;
    }

    const parsed = parseGeneratedPayload(content);
    if (parsed) return { parsed };
    if (attempt === 2) return { error: "ai_invalid_json", raw: String(content).slice(0, 500), httpStatus: 502 };
  }

  return { error: "ai_generation_failed", httpStatus: 502 };
}

function parseGeneratedPayload(content: string): GeneratedPayload | null {
  const raw = content.trim();
  const candidates = [
    raw,
    raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, ""),
    raw.slice(Math.max(0, raw.indexOf("{")), raw.lastIndexOf("}") + 1),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as GeneratedPayload;
      if (parsed?.titulo && parsed?.corpo) return parsed;
    } catch (_) {
      // tenta a próxima forma
    }
  }
  return null;
}

// deno-lint-ignore no-explicit-any
async function markClusterDone(sb: any, clusterId: string) {
  const { error: statusErr } = await sb
    .from("article_clusters")
    .update({ status: "rascunho_gerado" })
    .eq("id", clusterId);
  if (!statusErr) return;

  const invalidEnum = statusErr.code === "22P02" || /rascunho_gerado|cluster_status/i.test(statusErr.message ?? "");
  if (invalidEnum) {
    const { error: fallbackErr } = await sb
      .from("article_clusters")
      .update({ status: "descartado" })
      .eq("id", clusterId);
    if (fallbackErr) console.error("Erro ao aplicar fallback de status do cluster:", fallbackErr);
    return;
  }
  console.error("Erro ao atualizar status do cluster:", statusErr);
}

function buildUserPrompt(facts: ExtractedFactsRow, dados: Record<string, unknown>) {
  const fontesTxt = (facts.fontes ?? [])
    .map((f, i) => `${i + 1}. ${f.veiculo ?? "fonte"} — ${f.url ?? ""}`)
    .join("\n");

  return `Fatos apurados sobre este acontecimento (já extraídos, não invente nada além disto):

{
  "quem": ${JSON.stringify(facts.quem)},
  "o_que": ${JSON.stringify(facts.o_que)},
  "quando": ${JSON.stringify(facts.quando)},
  "onde": ${JSON.stringify(facts.onde)},
  "por_que": ${JSON.stringify(facts.por_que)},
  "como": ${JSON.stringify(dados.como ?? null)},
  "dados": ${JSON.stringify(dados)},
  "citacoes": ${JSON.stringify(facts.citacoes ?? [])}
}

Fontes originais (para referência editorial, ex.: "segundo apurou o Vozes Paranaenses" ou citar o veículo quando fizer sentido):
${fontesTxt}

Redija a reportagem no schema JSON:
{
  "titulo": "string até 90 chars",
  "subtitulo": "string até 160 chars",
  "resumo": "2-3 frases autocontidas",
  "tldr": "2-3 frases curtas com a resposta direta (answer-first p/ IA)",
  "corpo": "texto em markdown — 6-10 parágrafos SE os fatos apurados forem ricos (use todos os dados/citações); só o essencial (lide + como/por quê) SE os fatos forem escassos — nunca infle pra alcançar um número de parágrafos",
  "seo_title": "string até 60 chars",
  "seo_description": "string até 155 chars",
  "faq": [ { "pergunta": "string", "resposta": "1-3 frases baseadas SOMENTE nos fatos acima" } ]
}`;
}

// Palavras muito comuns em manchete não contam pra semelhança (senão duas
// matérias totalmente diferentes que só compartilham "homem", "preso" ou o
// nome da cidade já dariam falso positivo).
const STOPWORDS_TITULO = new Set([
  "de","da","do","das","dos","em","no","na","nos","nas","com","por","para",
  "e","o","a","os","as","um","uma","que","se","é","após","apos","sobre",
]);

function palavrasRelevantes(titulo: string): Set<string> {
  return new Set(
    titulo
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !STOPWORDS_TITULO.has(w)),
  );
}

// Similaridade de Jaccard sobre palavras relevantes do título — barata (sem
// chamada de IA extra) e suficiente pra pegar duas manchetes sobre o mesmo
// fato mesmo com fraseado diferente. Limiar 0.5 é deliberadamente permissivo
// (prefere mandar um falso positivo pra revisão manual a deixar passar uma
// duplicata publicada sozinha).
function tituloMuitoParecido(a: string, b: string): boolean {
  const wa = palavrasRelevantes(a);
  const wb = palavrasRelevantes(b);
  if (wa.size === 0 || wb.size === 0) return false;
  let intersecao = 0;
  for (const w of wa) if (wb.has(w)) intersecao++;
  const uniao = new Set([...wa, ...wb]).size;
  return intersecao / uniao >= 0.5;
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}

// Serializa memória global + as 4 camadas DEL em ordem, omitindo camadas
// vazias (retrocompatível: se tudo vazio e só houver instrucoes_base, é
// o único bloco). Assim o custo de tokens escala com o que o editor
// realmente preencher.
function buildDelPrompt(
  agente: { instrucoes_base?: string; exemplo_texto?: string | null;
    dna_sintatico?: DnaSintatico; dna_semantico?: DnaSemantico;
    dna_lexical?: DnaLexical; matriz_editorial?: Matriz; },
  memoria: MemoriaEditorial | null,
): string {
  const parts: string[] = [];

  if (memoria) {
    const mem: string[] = [];
    if (memoria.missao) mem.push(`Missão: ${memoria.missao}`);
    if (memoria.valores) mem.push(`Valores: ${memoria.valores}`);
    if (memoria.posicionamento) mem.push(`Posicionamento: ${memoria.posicionamento}`);
    if (memoria.manual_estilo) mem.push(`Manual de estilo: ${memoria.manual_estilo}`);
    const siglas = (memoria.siglas ?? []).filter((s) => s?.sigla && s?.significado)
      .map((s) => `${s.sigla} = ${s.significado}`).join(" · ");
    if (siglas) mem.push(`Siglas: ${siglas}`);
    const glos = (memoria.glossario ?? []).filter((g) => g?.termo && g?.definicao)
      .map((g) => `${g.termo}: ${g.definicao}`).join(" · ");
    if (glos) mem.push(`Glossário: ${glos}`);
    const inst = (memoria.instituicoes ?? []).filter((i) => i?.nome)
      .map((i) => i.tipo ? `${i.nome} (${i.tipo})` : i.nome).join(", ");
    if (inst) mem.push(`Instituições recorrentes: ${inst}`);
    if (mem.length) parts.push(`## MEMÓRIA EDITORIAL (identidade do portal)\n${mem.join("\n")}`);
  }

  const mat = serializeLayer(agente.matriz_editorial, {
    objetivo: "Objetivo", publico: "Público", fontes_prioritarias: "Fontes prioritárias",
    fontes_proibidas: "Fontes proibidas", indicadores: "Indicadores", cta: "CTA",
  });
  if (mat) parts.push(`## MATRIZ EDITORIAL DESTA EDITORIA\n${mat}`);

  const sin = serializeLayer(agente.dna_sintatico, {
    titulo_padrao: "Padrão de título", subtitulo_padrao: "Padrão de subtítulo",
    ordem_informacoes: "Ordem das informações", tamanho_paragrafos: "Tamanho dos parágrafos",
    ritmo: "Ritmo", uso_listas: "Uso de listas", uso_intertitulos: "Uso de intertítulos",
  });
  if (sin) parts.push(`## D — DNA SINTÁTICO (arquitetura do texto)\n${sin}`);

  const sem = serializeLayer(agente.dna_semantico, {
    eixo_narrativo: "Eixo narrativo", enfases: "Ênfases",
    perguntas_obrigatorias: "Perguntas obrigatórias", conflitos_tipicos: "Conflitos típicos",
  });
  if (sem) parts.push(`## E — DNA SEMÂNTICO (como interpretar o fato)\n${sem}`);

  const lex = serializeLayer(agente.dna_lexical, {
    palavras_preferidas: "Palavras preferidas", palavras_proibidas: "Palavras proibidas",
    verbos_predominantes: "Verbos predominantes", adjetivos_evitados: "Adjetivos evitados",
    expressoes_recorrentes: "Expressões recorrentes", tom: "Tom",
    formalidade: "Formalidade", nivel_tecnico: "Nível técnico",
  });
  if (lex) parts.push(`## L — DNA LEXICAL (como escrever)\n${lex}`);

  if (agente.instrucoes_base?.trim()) {
    parts.push(`## INSTRUÇÕES COMPLEMENTARES\n${agente.instrucoes_base.trim()}`);
  }
  if (agente.exemplo_texto?.trim()) {
    parts.push(`## EXEMPLO DE LIDE (referência de tom, NÃO copie)\n${agente.exemplo_texto.trim()}`);
  }

  return parts.join("\n\n");
}

function serializeLayer(layer: Record<string, string | undefined> | undefined, labels: Record<string, string>): string {
  if (!layer) return "";
  const lines: string[] = [];
  for (const key of Object.keys(labels)) {
    const v = layer[key]?.trim();
    if (v) lines.push(`- ${labels[key]}: ${v}`);
  }
  return lines.join("\n");
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

// Fotos que outra matéria recente (7 dias, menos as rejeitadas) já usa como
// capa. Matéria do MESMO assunto (título muito parecido — suíte do mesmo
// fato) não conta: aí repetir a foto é coerente.
const DIAS_FOTO_UNICA = 7;
// deno-lint-ignore no-explicit-any
async function fotosEmUso(sb: any, idAtual: string, titulo: string): Promise<{ urls: Set<string>; creditos: Set<string>; cidades: Set<string> }> {
  const urls = new Set<string>();
  const creditos = new Set<string>();
  const cidades = new Set<string>();
  try {
    const desde = new Date(Date.now() - DIAS_FOTO_UNICA * 86_400_000).toISOString();
    const { data } = await sb
      .from("generated_articles")
      .select("id, titulo, imagem_capa_url, imagem_credito, foto_origem, cidade_principal")
      .gte("gerado_em", desde)
      .neq("id", idAtual)
      .neq("status", "rejeitado")
      .not("imagem_capa_url", "is", null)
      .limit(5000);
    for (const r of (data ?? []) as Array<{ titulo: string; imagem_capa_url: string; imagem_credito: string | null; foto_origem: string | null; cidade_principal: string | null }>) {
      if (tituloMuitoParecido(titulo, r.titulo)) continue;
      urls.add(r.imagem_capa_url);
      if (r.foto_origem === "commons_tema" && r.imagem_credito) creditos.add(r.imagem_credito);
      if (r.foto_origem === "cidade_geral" && r.cidade_principal) cidades.add(r.cidade_principal);
    }
  } catch (_) {
    // sem a consulta, segue sem a trava (melhor do que travar a matéria)
  }
  return { urls, creditos, cidades };
}
