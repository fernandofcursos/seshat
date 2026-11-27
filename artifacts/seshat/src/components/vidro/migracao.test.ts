import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { MIGRACAO, rotaRegistrada } from "./migracao";

describe("manifesto de migração", () => {
  it("rotaRegistrada", () => {
    expect(rotaRegistrada("/portal-professor")).toBe(true);
    expect(rotaRegistrada("/portal-professor/x")).toBe(true);
    expect(rotaRegistrada("/portal-professores")).toBe(false);
    expect(rotaRegistrada("/rota-inexistente")).toBe(false);
    expect(rotaRegistrada("/portal")).toBe(true);
    expect(rotaRegistrada("/portal-responsavel")).toBe(true);
    expect(rotaRegistrada("/portal-responsaveis")).toBe(false);
    // "/" casa só com a rota exata (o painel geral), não com todas as rotas.
    expect(rotaRegistrada("/")).toBe(true);
    expect(rotaRegistrada("/rota-inexistente/x")).toBe(false);
    // Lote carômetro/estudantes: rotas com subcaminho casam pelo prefixo.
    for (const r of ["/carometro", "/carometro/corpo-docente", "/estudantes/novo", "/estudantes/abc", "/carteiras", "/leitura-qr", "/enturmacao", "/seshat-usuarios"]) expect(rotaRegistrada(r), r).toBe(true);
    // Lote cadastros e administração.
    for (const r of ["/turmas", "/turnos", "/cursos", "/disciplinas", "/importar", "/usuarios", "/roles", "/permissoes", "/auditoria", "/admin/escolas", "/lgpd", "/iso27001", "/tipos-ocorrencias", "/textos-padrao-ocorrencias", "/meu-perfil"]) expect(rotaRegistrada(r), r).toBe(true);
    // Lote pedagógico, comunicação e almoxarifado.
    for (const r of ["/ocorrencias", "/avisos", "/informes", "/tipos-avisos", "/requerimentos", "/requerimentos/analise", "/requerimentos/tipos", "/requerimentos/textos-padrao", "/eeaa/gestao", "/eeaa/analise", "/soe/gestao", "/soe/analise", "/soe/encaminhar", "/portal-coordenador", "/almoxarifado", "/almoxarifado/catalogo", "/almoxarifado/movimentos", "/portal-almoxarifado"]) expect(rotaRegistrada(r), r).toBe(true);
    expect(rotaRegistrada("/calendario")).toBe(true);
    expect(rotaRegistrada("/calendarios")).toBe(false);
  });

  it("toda rota de src/App.tsx está registrada em MIGRACAO", () => {
    const raiz = path.resolve(__dirname, "../../..");
    const app = fs.readFileSync(path.resolve(raiz, "src/App.tsx"), "utf8");
    const rotas = [...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
    expect(rotas.length).toBeGreaterThan(40);
    for (const r of rotas) {
      expect(rotaRegistrada(r.replace(/:[^/]+/g, "x")), r).toBe(true);
    }
  });

  it("começa com o portal do professor", () => {
    expect(MIGRACAO[0]).toEqual({
      rota: "/portal-professor",
      arquivos: ["src/pages/portal-professor/index.tsx", "src/pages/portal-professor/painel-vidro.tsx"],
    });
  });

  it("todo arquivo do manifesto existe", () => {
    const raiz = path.resolve(__dirname, "../../..");
    for (const arq of MIGRACAO.flatMap((m) => m.arquivos)) {
      expect(fs.existsSync(path.resolve(raiz, arq)), arq).toBe(true);
    }
  });
});
