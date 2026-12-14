import { useState, type ReactNode } from "react";

// Kit comum do painel admin. Toda página usa estas peças, para o painel ter
// um só jeito de mostrar cabeçalho, seção, botão, status e estado vazio.
// Cores: tokens --vz-* do tema do painel (src/styles/admin-tema.css) — grafite em
// camadas, linhas finas, laranja como acento; escuro e claro.

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-2">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[13px] font-semibold text-[var(--vz-acc)]">
            {eyebrow}
          </p>
        )}
        <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-[var(--vz-t0)]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-[13px] text-[var(--vz-t1)]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Bloco de conteúdo da página: cartão branco com título opcional. */
export function Section({
  title,
  subtitle,
  aside,
  children,
  className = "",
  padded = true,
}: {
  title?: string;
  subtitle?: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={`rounded-[14px] border border-[var(--vz-line)] bg-[var(--vz-bg2)] shadow-[var(--vz-shadow)] ${className}`}>
      {(title || aside) && (
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--vz-line)] px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-bold text-[var(--vz-t0)]">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-[var(--vz-t1)]">{subtitle}</p>}
          </div>
          {aside}
        </div>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

/** Compatibilidade: cartão simples. Prefira Section. */
export function AdminCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[14px] border border-[var(--vz-line)] bg-[var(--vz-bg2)] p-4 shadow-[var(--vz-shadow)] ${className}`}>{children}</div>;
}

type Variante = "primary" | "secondary" | "danger" | "ghost" | "success";
const VARIANTES: Record<Variante, string> = {
  primary: "bg-[var(--vz-acc)] text-[var(--vz-on-acc)] border border-[var(--vz-acc)] hover:bg-[var(--vz-acc2)] hover:border-[var(--vz-acc2)]",
  secondary: "bg-[var(--vz-bg2)] text-[var(--vz-t0)] border border-[var(--vz-line2)] hover:bg-[var(--vz-bg3)]",
  danger: "bg-[var(--vz-bg2)] text-[var(--vz-bad)] border border-[color-mix(in_srgb,var(--vz-bad)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--vz-bad)_10%,transparent)]",
  ghost: "bg-transparent text-[var(--vz-t1)] border border-transparent hover:bg-[var(--vz-bg3)] hover:text-[var(--vz-t0)]",
  success: "bg-[var(--vz-ok)] text-[var(--vz-on-acc)] border border-[var(--vz-ok)] hover:opacity-90",
};

/** Classe de botão (para <button>, <a> ou <Link>). */
export function btn(variante: Variante = "secondary", tamanho: "sm" | "md" = "md") {
  const t = tamanho === "sm" ? "px-2.5 py-1 text-xs rounded-lg" : "min-h-[40px] px-3.5 py-2 text-[13px] rounded-[10px]";
  return `inline-flex items-center justify-center gap-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--vz-acc)] ${t} ${VARIANTES[variante]}`;
}

/**
 * Botão de ação irreversível ou de impacto (publicar, rejeitar, apagar):
 * o primeiro clique pede confirmação no próprio botão, sem window.confirm.
 */
export function ConfirmButton({
  onConfirm,
  children,
  confirmLabel = "Confirmar",
  variante = "danger",
  tamanho = "sm",
  disabled,
  title,
}: {
  onConfirm: () => void | Promise<void>;
  children: ReactNode;
  confirmLabel?: string;
  variante?: Variante;
  tamanho?: "sm" | "md";
  disabled?: boolean;
  title?: string;
}) {
  const [armado, setArmado] = useState(false);
  if (!armado) {
    return (
      <button type="button" className={btn(variante, tamanho)} disabled={disabled} title={title} onClick={() => setArmado(true)}>
        {children}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        className={btn(variante === "danger" ? "danger" : "primary", tamanho)}
        disabled={disabled}
        onClick={async () => { setArmado(false); await onConfirm(); }}
      >
        {confirmLabel}
      </button>
      <button type="button" className={btn("ghost", tamanho)} onClick={() => setArmado(false)}>
        Cancelar
      </button>
    </span>
  );
}

const TOM_STATUS: Record<string, string> = {
  publicado: "bg-[color-mix(in_srgb,var(--vz-ok)_15%,transparent)] text-[var(--vz-ok)]",
  ativo: "bg-[color-mix(in_srgb,var(--vz-ok)_15%,transparent)] text-[var(--vz-ok)]",
  ativa: "bg-[color-mix(in_srgb,var(--vz-ok)_15%,transparent)] text-[var(--vz-ok)]",
  aprovado: "bg-[color-mix(in_srgb,var(--vz-ok)_15%,transparent)] text-[var(--vz-ok)]",
  pago: "bg-[color-mix(in_srgb,var(--vz-ok)_15%,transparent)] text-[var(--vz-ok)]",
  rascunho: "bg-[color-mix(in_srgb,var(--vz-warn)_15%,transparent)] text-[var(--vz-warn)]",
  revisao: "bg-[color-mix(in_srgb,var(--vz-warn)_15%,transparent)] text-[var(--vz-warn)]",
  pendente: "bg-[color-mix(in_srgb,var(--vz-warn)_15%,transparent)] text-[var(--vz-warn)]",
  aguardando: "bg-[color-mix(in_srgb,var(--vz-warn)_15%,transparent)] text-[var(--vz-warn)]",
  rejeitado: "bg-[color-mix(in_srgb,var(--vz-bad)_15%,transparent)] text-[var(--vz-bad)]",
  recusado: "bg-[color-mix(in_srgb,var(--vz-bad)_15%,transparent)] text-[var(--vz-bad)]",
  inativo: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
  inativa: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
  pausada: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
  expirado: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
  encerrada: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
  agendado: "bg-[color-mix(in_srgb,var(--vz-info)_15%,transparent)] text-[var(--vz-info)]",
  publicando: "bg-[color-mix(in_srgb,var(--vz-info)_15%,transparent)] text-[var(--vz-info)]",
  erro: "bg-[color-mix(in_srgb,var(--vz-bad)_15%,transparent)] text-[var(--vz-bad)]",
  vetado: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
  descartado: "bg-[var(--vz-bg3)] text-[var(--vz-t1)]",
};
const ROTULO_STATUS: Record<string, string> = { rascunho: "Em revisão", revisao: "Em revisão" };

/** Etiqueta de status padronizada (cor pelo significado, texto legível). */
export function StatusPill({ status, label }: { status: string; label?: string }) {
  const k = status.toLowerCase();
  const texto = label ?? ROTULO_STATUS[k] ?? status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TOM_STATUS[k] ?? "bg-[var(--vz-bg3)] text-[var(--vz-t1)]"}`}>
      {texto}
    </span>
  );
}

/**
 * Cartão de número grande (big number). Com onClick, vira botão (ex.: filtra
 * a tabela abaixo). tom "alerta" destaca algo que pede atenção.
 */
export function StatCard({ label, value, detalhe, tom = "neutro", onClick, ativo }: {
  label: string;
  value: ReactNode;
  detalhe?: ReactNode;
  tom?: "neutro" | "bom" | "alerta";
  onClick?: () => void;
  ativo?: boolean;
}) {
  const cor = tom === "bom" ? "text-[var(--vz-ok)]" : tom === "alerta" ? "text-[var(--vz-warn)]" : "text-[var(--vz-t0)]";
  const borda = ativo ? "border-[var(--vz-acc)] ring-1 ring-[var(--vz-acc)]" : tom === "alerta" ? "border-[color-mix(in_srgb,var(--vz-warn)_40%,transparent)]" : "border-[var(--vz-line)]";
  const corpo = (
    <>
      <span className="block text-[13px] text-[var(--vz-t1)]">{label}</span>
      <span className={`mt-1.5 block text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${cor}`}>{value}</span>
      {detalhe && <span className="mt-1.5 block text-xs text-[var(--vz-t2)]">{detalhe}</span>}
    </>
  );
  const cls = `block w-full rounded-[14px] border bg-[var(--vz-bg2)] px-[18px] py-4 text-left shadow-[var(--vz-shadow)] ${borda}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={ativo} className={`${cls} transition hover:-translate-y-0.5`}>{corpo}</button>
  ) : (
    <div className={cls}>{corpo}</div>
  );
}

/** Barra de filtros acima de listas. */
export function FilterBar({ children, resumo }: { children: ReactNode; resumo?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-[14px] border border-[var(--vz-line)] bg-[var(--vz-bg2)] p-4 shadow-[var(--vz-shadow)]">
      {children}
      {resumo && <span className="ml-auto self-center text-xs text-[var(--vz-t1)]">{resumo}</span>}
    </div>
  );
}

export const campoClass =
  "rounded-[9px] border border-[var(--vz-line2)] bg-[var(--vz-bg1)] px-3 py-2 text-sm text-[var(--vz-t0)] focus:border-[var(--vz-acc)] focus:outline-none";
export const rotuloClass = "flex flex-col gap-1 text-xs font-semibold text-[var(--vz-t1)]";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[14px] border border-dashed border-[var(--vz-line2)] bg-[var(--vz-bg2)] px-6 py-10 text-center">
      <p className="font-semibold text-[var(--vz-t0)]">{title}</p>
      {children && <div className="mt-1 text-sm text-[var(--vz-t1)]">{children}</div>}
    </div>
  );
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-xl bg-[color-mix(in_srgb,var(--vz-bad)_12%,transparent)] p-3 text-sm font-semibold text-[var(--vz-bad)]">{children}</p>;
}

/** Mensagem de retorno de uma ação (salvo, erro). */
export function Aviso({ tipo = "ok", children }: { tipo?: "ok" | "erro"; children: ReactNode }) {
  return (
    <p role="status" className={`rounded-lg px-3 py-2 text-sm font-semibold ${tipo === "ok" ? "bg-[color-mix(in_srgb,var(--vz-ok)_12%,transparent)] text-[var(--vz-ok)]" : "bg-[color-mix(in_srgb,var(--vz-bad)_12%,transparent)] text-[var(--vz-bad)]"}`}>
      {children}
    </p>
  );
}

/** Abas dentro de uma página. */
export function Tabs<T extends string>({ value, onChange, items }: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string; count?: number }[];
}) {
  return (
    <div role="tablist" className={tabPillsWrapClass()}>
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={value === it.value} type="button" onClick={() => onChange(it.value)} className={tabPillClass(value === it.value)}>
          {it.label}
          {typeof it.count === "number" && <span className="ml-1.5 rounded-full bg-[var(--vz-bg3)] px-1.5 text-[10px] font-bold text-[var(--vz-t1)]">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Barra fixa no rodapé para salvar formulários longos. */
export function SaveBar({ children, aviso }: { children: ReactNode; aviso?: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--vz-line)] bg-[color-mix(in_srgb,var(--vz-bg0)_95%,transparent)] px-1 py-3 backdrop-blur">
      {aviso && <div className="mr-auto">{aviso}</div>}
      {children}
    </div>
  );
}

export function refreshBtnClass() {
  return btn("secondary");
}

export function primaryBtnClass() {
  return btn("primary");
}

export function tabPillsWrapClass() {
  return "flex flex-wrap gap-1 rounded-[11px] border border-[var(--vz-line)] bg-[var(--vz-bg1)] p-1 text-[13px]";
}

export function tabPillClass(active: boolean) {
  return active
    ? "rounded-lg bg-[var(--vz-bg3)] px-3.5 py-1.5 font-semibold text-[var(--vz-t0)]"
    : "rounded-lg px-3.5 py-1.5 font-semibold text-[var(--vz-t1)] transition hover:text-[var(--vz-t0)]";
}
