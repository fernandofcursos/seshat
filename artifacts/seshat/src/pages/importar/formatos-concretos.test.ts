import { describe, it, expect, vi } from "vitest";

vi.mock("@workspace/api-client-react", () => ({
  customFetch: vi.fn(async () => ({ ok: 1 })),
  importCursos: vi.fn(async () => ({ imported: 1, errors: [] })),
  importTurmas: vi.fn(),
  importEstudantes: vi.fn(),
}));

import { jsonAlunos, jsonProfessores } from "./formatos-json";
import { planilhaDocentes } from "./formato-planilha";
import { csvCursos, TEMPLATES } from "./formatos-csv";

const arq = (conteudo: string, nome: string) => new File([conteudo], nome);

describe("formatos concretos", () => {
  it("jsonAlunos aceita alunos e recusa professores", async () => {
    expect(await jsonAlunos.ler(arq(JSON.stringify({ versao: 1, estudantes: [{}] }), "a.json"))).toMatchObject({ ok: true });
    expect(await jsonAlunos.ler(arq(JSON.stringify({ versao: 1, servidores: [] }), "a.json"))).toMatchObject({
      ok: false,
      erro: expect.stringMatching(/use o card Professores/),
    });
  });
  it("jsonProfessores envia para a rota de professores", async () => {
    const { customFetch } = await import("@workspace/api-client-react");
    const dados = { versao: 1, servidores: [] };
    await jsonProfessores.enviar(dados);
    expect(customFetch).toHaveBeenCalledWith(
      "/api/import/professores-seshat",
      expect.objectContaining({ method: "POST", body: JSON.stringify(dados) }),
    );
  });
  it("planilhaDocentes lê o arquivo e analisa com dry=true", async () => {
    const { customFetch } = await import("@workspace/api-client-react");
    const l = await planilhaDocentes.ler(arq("x", "p.xlsx"));
    expect(l).toMatchObject({ ok: true, resumo: "p.xlsx" });
    await planilhaDocentes.analisar!((l as { dados: File }).dados);
    expect(customFetch).toHaveBeenCalledWith("/api/import/planilha-docentes?dry=true", expect.objectContaining({ method: "POST" }));
  });
  it("csvCursos exige a coluna nome e envia as linhas", async () => {
    const { importCursos } = await import("@workspace/api-client-react");
    expect(await csvCursos.ler(arq("sigla\nX", "c.csv"))).toEqual({ ok: false, erro: "CSV sem a coluna obrigatória: nome" });
    const l = await csvCursos.ler(arq("nome,ativo\nInfo,true", "c.csv"));
    await csvCursos.enviar((l as { dados: unknown }).dados);
    expect(importCursos).toHaveBeenCalledWith({ rows: [{ data: { nome: "Info", descricao: "", turnoNome: "", ativo: "true" } }] });
  });
  it("templates idênticos aos atuais", () => {
    expect(TEMPLATES.estudantes).toEqual({
      nome: "template_estudantes.csv",
      conteudo: "nome,registro,emailProprio,emailResponsavel,turmaSigla\nJoão Silva,2024001,joao@escola.edu.br,responsavel@email.com,INF1A",
    });
  });
});
