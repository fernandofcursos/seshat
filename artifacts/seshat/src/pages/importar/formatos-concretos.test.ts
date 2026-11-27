import { describe, it, expect, vi } from "vitest";

vi.mock("@workspace/api-client-react", () => ({
  customFetch: vi.fn(async () => ({ ok: 1 })),
  importCursos: vi.fn(async () => ({ imported: 1, errors: [] })),
  importTurmas: vi.fn(async () => ({ imported: 1, errors: [] })),
  importEstudantes: vi.fn(async () => ({ imported: 1, errors: [] })),
}));

import { jsonAlunos, jsonProfessores } from "./formatos-json";
import { planilhaDocentes } from "./formato-planilha";
import { csvCursos, csvDisciplinas, csvTurmas, csvEstudantes, csvProfessores, TEMPLATES } from "./formatos-csv";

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
  const formatosCsv = {
    cursos: { formato: csvCursos, assunto: "cursos", card: "Cursos" },
    disciplinas: { formato: csvDisciplinas, assunto: "disciplinas", card: "Disciplinas" },
    turmas: { formato: csvTurmas, assunto: "turmas", card: "Turmas" },
    estudantes: { formato: csvEstudantes, assunto: "estudantes", card: "Alunos" },
    professores: { formato: csvProfessores, assunto: "professores", card: "Professores" },
  } as const;
  const chaves = Object.keys(formatosCsv) as (keyof typeof formatosCsv)[];

  it.each(chaves)("csv %s aceita o próprio template e recusa o de outro assunto", async (chave) => {
    const { formato, assunto } = formatosCsv[chave];
    const proprio = await formato.ler(arq(TEMPLATES[chave].conteudo, "x.csv"));
    expect(proprio).toMatchObject({ ok: true, resumo: expect.stringMatching(new RegExp(`linhas? de ${assunto}$`)) });
    for (const outra of chaves.filter((c) => c !== chave)) {
      const l = await formato.ler(arq(TEMPLATES[outra].conteudo, "x.csv"));
      expect(l, `${chave} deveria recusar o template de ${outra}`).toEqual({
        ok: false,
        erro: `Este é o CSV de ${formatosCsv[outra].assunto} — use o card ${formatosCsv[outra].card}`,
      });
    }
  });
  it("csv de cursos nomeia o assunto no resumo", async () => {
    expect(await csvCursos.ler(arq("nome\nA\nB\nC", "c.csv"))).toMatchObject({ resumo: "3 linhas de cursos" });
  });
  it("csvTurmas envia o mesmo payload da página antiga", async () => {
    const { importTurmas } = await import("@workspace/api-client-react");
    const l = await csvTurmas.ler(arq(TEMPLATES.turmas.conteudo, "t.csv"));
    await csvTurmas.enviar((l as { dados: unknown }).dados);
    expect(importTurmas).toHaveBeenCalledWith({
      rows: [
        { data: { sigla: "INF1A", descricao: "Informática 1º Ano A", cursoNome: "Técnico em Informática", turnoNome: "", ano: "2025", semestre: "1" } },
        { data: { sigla: "INF1B", descricao: "Informática 1º Ano B", cursoNome: "Técnico em Informática", turnoNome: "", ano: "2025", semestre: "1" } },
      ],
    });
  });
  it("csvEstudantes envia emailProprio, com fallback para email", async () => {
    const { importEstudantes } = await import("@workspace/api-client-react");
    const l = await csvEstudantes.ler(arq(TEMPLATES.estudantes.conteudo, "e.csv"));
    await csvEstudantes.enviar((l as { dados: unknown }).dados);
    expect(importEstudantes).toHaveBeenLastCalledWith({
      rows: [{ data: { nome: "João Silva", registro: "2024001", emailProprio: "joao@escola.edu.br", emailResponsavel: "responsavel@email.com", turmaSigla: "INF1A" } }],
    });
    await csvEstudantes.enviar([{ nome: "Ana", turmaSigla: "T1", email: "ana@x.com", emailProprio: "" }]);
    expect(importEstudantes).toHaveBeenLastCalledWith({
      rows: [{ data: { nome: "Ana", registro: "", emailProprio: "ana@x.com", emailResponsavel: undefined, turmaSigla: "T1" } }],
    });
  });
  it("csvDisciplinas e csvProfessores enviam para as rotas próprias", async () => {
    const { customFetch } = await import("@workspace/api-client-react");
    const d = await csvDisciplinas.ler(arq(TEMPLATES.disciplinas.conteudo, "d.csv"));
    await csvDisciplinas.enviar((d as { dados: unknown }).dados);
    expect(customFetch).toHaveBeenLastCalledWith(
      "/api/import/disciplinas",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ rows: [{ data: { nome: "Programação Web", cursoNome: "Técnico em Informática", turnoNome: "Manhã", ativo: "true" } }] }),
      }),
    );
    const p = await csvProfessores.ler(arq(TEMPLATES.professores.conteudo, "p.csv"));
    await csvProfessores.enviar((p as { dados: unknown }).dados);
    expect(customFetch).toHaveBeenLastCalledWith(
      "/api/import/professores",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          rows: [{ data: { nome: "Ana Silva", email: "ana@escola.edu.br", disciplinaNome: "Programação Web", cursoNome: "Técnico em Informática", turnoNome: "Manhã" } }],
        }),
      }),
    );
  });
  it("templates idênticos aos atuais", () => {
    expect(TEMPLATES.estudantes).toEqual({
      nome: "template_estudantes.csv",
      conteudo: "nome,registro,emailProprio,emailResponsavel,turmaSigla\nJoão Silva,2024001,joao@escola.edu.br,responsavel@email.com,INF1A",
    });
  });
});
