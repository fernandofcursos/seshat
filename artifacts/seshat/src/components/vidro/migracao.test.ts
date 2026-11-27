import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { MIGRACAO, ROTAS_PUBLICAS_VIDRO, rotaMigrada, usaAreaVidro } from "./migracao";

describe("manifesto de migração", () => {
  it("rotaMigrada", () => {
    expect(rotaMigrada("/portal-professor")).toBe(true);
    expect(rotaMigrada("/portal-professor/x")).toBe(true);
    expect(rotaMigrada("/portal-professores")).toBe(false);
    expect(rotaMigrada("/rota-nao-migrada")).toBe(false);
    expect(rotaMigrada("/portal")).toBe(true);
    expect(rotaMigrada("/portal-responsavel")).toBe(true);
    expect(rotaMigrada("/portal-responsaveis")).toBe(false);
    // "/" casa só com a rota exata (o painel geral), não com todas as rotas.
    expect(rotaMigrada("/")).toBe(true);
    expect(rotaMigrada("/rota-nao-migrada/x")).toBe(false);
    // Lote carômetro/estudantes: rotas com subcaminho casam pelo prefixo.
    for (const r of ["/carometro", "/carometro/corpo-docente", "/estudantes/novo", "/estudantes/abc", "/carteiras", "/leitura-qr", "/enturmacao", "/seshat-usuarios"]) expect(rotaMigrada(r), r).toBe(true);
    // Lote cadastros e administração.
    for (const r of ["/turmas", "/turnos", "/cursos", "/disciplinas", "/importar", "/usuarios", "/roles", "/permissoes", "/auditoria", "/admin/escolas", "/lgpd", "/iso27001", "/tipos-ocorrencias", "/textos-padrao-ocorrencias", "/meu-perfil"]) expect(rotaMigrada(r), r).toBe(true);
    // Lote pedagógico, comunicação e almoxarifado.
    for (const r of ["/ocorrencias", "/avisos", "/informes", "/tipos-avisos", "/requerimentos", "/requerimentos/analise", "/requerimentos/tipos", "/requerimentos/textos-padrao", "/eeaa/gestao", "/eeaa/analise", "/soe/gestao", "/soe/analise", "/soe/encaminhar", "/portal-coordenador", "/almoxarifado", "/almoxarifado/catalogo", "/almoxarifado/movimentos", "/portal-almoxarifado"]) expect(rotaMigrada(r), r).toBe(true);
    expect(rotaMigrada("/calendario")).toBe(true);
    expect(rotaMigrada("/calendarios")).toBe(false);
  });

  it("usaAreaVidro inclui rotas públicas de vidro", () => {
    expect(ROTAS_PUBLICAS_VIDRO).toEqual(["/login", "/verificar"]);
    expect(usaAreaVidro("/login")).toBe(true);
    expect(usaAreaVidro("/verificar/abc")).toBe(true);
    expect(usaAreaVidro("/loginx")).toBe(false);
    expect(usaAreaVidro("/portal-professor")).toBe(true);
    expect(usaAreaVidro("/rota-nao-migrada")).toBe(false);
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
