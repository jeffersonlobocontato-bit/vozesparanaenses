// Tema do painel admin (escuro / claro). A escolha é de cada navegador
// (localStorage) e vale para todas as páginas do /admin, inclusive a sala de
// controle do pipeline. Cores em src/styles/admin-tema.css.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type TemaAdmin = "escuro" | "claro";
const CHAVE = "vz-admin-tema";

const Ctx = createContext<{ tema: TemaAdmin; alternar: () => void }>({ tema: "escuro", alternar: () => {} });

export function TemaAdminProvider({ children }: { children: (tema: TemaAdmin) => ReactNode }) {
  const [tema, setTema] = useState<TemaAdmin>("escuro");
  useEffect(() => {
    try {
      const salvo = localStorage.getItem(CHAVE) ?? localStorage.getItem("vz-pipeline-tema");
      if (salvo === "claro") setTema("claro");
    } catch { /* sem storage: fica o escuro */ }
  }, []);
  const alternar = useCallback(() => {
    setTema((t) => {
      const novo = t === "escuro" ? "claro" : "escuro";
      try { localStorage.setItem(CHAVE, novo); } catch { /* sem storage */ }
      return novo;
    });
  }, []);
  return <Ctx.Provider value={{ tema, alternar }}>{children(tema)}</Ctx.Provider>;
}

export function useTemaAdmin() {
  return useContext(Ctx);
}
