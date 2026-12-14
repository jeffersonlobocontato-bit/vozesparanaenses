// Vozes Paranaenses — "comente LINK e receba a matéria no direct" (dez/2026)
//
// O Instagram não aceita link clicável na legenda. Nos posts elegíveis a
// legenda e o card pedem um comentário com a palavra LINK; quando o post sai,
// o instagram-publicar cria no Zernio uma automação SÓ daquele post (presa ao
// id do post no Zernio), que responde a quem comentar com uma mensagem direta
// e o botão da matéria — ou um carrossel de cartões, no Giro pelo Paraná.
// A palavra é sempre a mesma; o link certo vem da automação de cada post.
//
// Alertas (temporal, chuva forte, Defesa Civil, qualquer risco ao leitor)
// ENTRAM: é quando a pessoa mais precisa da matéria completa (dez/2026).
// Fora: tragédia e segurança ("comente LINK" num post de morte ou crime soa
// desrespeitoso) — esses seguem com "link da bio".

export const PALAVRA_GATILHO = "LINK";
export const CTA_CARD = "Comente LINK";

const FORA = new Set(["tragedia", "seguranca"]);

/** O post usa "comente LINK"? */
export function usaComentario(classe: string | null | undefined): boolean {
  return !FORA.has(String(classe ?? ""));
}

export function chamadaComentario(tipo: "avulso" | "giro" | "coluna"): string {
  if (tipo === "giro") return `Comente ${PALAVRA_GATILHO} e receba todas as matérias no seu direct.`;
  if (tipo === "coluna") return `Comente ${PALAVRA_GATILHO} e receba a coluna inteira no seu direct.`;
  return `Comente ${PALAVRA_GATILHO} e receba a matéria completa no seu direct.`;
}

/** Link da matéria com UTM do teste (GA4: Organic Social › campanha dm-comentario). */
export function comUtm(url: string, postId: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set("utm_source", "instagram");
    u.searchParams.set("utm_medium", "social");
    u.searchParams.set("utm_campaign", "dm-comentario");
    u.searchParams.set("utm_content", postId.slice(0, 8));
    return u.toString();
  } catch {
    return url;
  }
}

const limitar = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

export type PostComentario = {
  id: string;
  tipo: string;
  classe: string | null;
  legenda: string | null;
  imagens: string[] | null;
  links: { titulo: string; url: string }[] | null;
};

/**
 * Corpo do POST /comment-automations do Zernio para um post já publicado no
 * Zernio (`zernioPostId`). Devolve null quando o post não usa "comente LINK"
 * (a legenda não tem a chamada) ou não tem link.
 */
export function automacaoDoPost(p: PostComentario, ctx: { profileId: string; accountId: string; zernioPostId: string; platformPostId?: string | null }): Record<string, unknown> | null {
  const links = (p.links ?? []).filter((l) => l?.url);
  if (!links.length) return null;
  if (!(p.legenda ?? "").includes(`Comente ${PALAVRA_GATILHO}`)) return null;

  const base: Record<string, unknown> = {
    profileId: ctx.profileId,
    accountId: ctx.accountId,
    // Post já no ar: o Zernio pede o id do Instagram; ainda subindo: o id do
    // Zernio, e a automação se arma sozinha quando o post entra no ar.
    ...(ctx.platformPostId ? { platformPostId: ctx.platformPostId } : { postId: ctx.zernioPostId }),
    postTitle: limitar(links[0].titulo, 90),
    name: `Vozes · LINK · ${limitar(links[0].titulo, 60)}`,
    keywords: ["LINK", "Link", "link"],
    matchMode: "word",
    typoTolerance: false,
    repeatPolicy: { mode: "once" },
    publicReplyPolicy: "after_dm",
    commentReply: "Te mandei no direct 📩",
    commentReplyVariations: ["Enviado! Confere o seu direct.", "Chegou no seu direct! Se não aparecer, olha em solicitações."],
    linkTracking: true,
    clickTag: "vozes-dm-comentario",
    audience: { followerStatus: "any", whenUnknown: "send" },
  };

  if (p.tipo === "giro" && links.length > 1) {
    // Carrossel de cartões (só no app do celular; no computador vale a mensagem).
    const imagens = p.imagens ?? [];
    return {
      ...base,
      dmMessage: `Oi! Aqui estão as notícias do Giro pelo Paraná de hoje 👇\n\n${links.slice(0, 10).map((l, i) => `${i + 1}. ${l.titulo}`).join("\n")}`.slice(0, 990),
      template: {
        type: "generic",
        elements: links.slice(0, 10).map((l, i) => ({
          title: limitar(l.titulo, 80),
          subtitle: "Vozes Paranaenses",
          ...(imagens[i + 1] ? { imageUrl: imagens[i + 1] } : {}),
          buttons: [{ type: "url", title: "Ler a matéria", url: comUtm(l.url, p.id) }],
        })),
      },
    };
  }

  const coluna = p.tipo === "coluna";
  return {
    ...base,
    dmMessage: coluna
      ? `Oi! Aqui está a edição da coluna Vozes Políticas 👇\n\n${limitar(links[0].titulo, 200)}`
      : `Oi! Aqui está a matéria que você pediu 👇\n\n${limitar(links[0].titulo, 200)}`,
    buttons: [{ type: "url", title: coluna ? "Ler a coluna" : "Ler a matéria", url: comUtm(links[0].url, p.id) }],
  };
}
