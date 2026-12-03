/**
 * Importação da base de alunos (JSON v1) sobre o repositório em memória.
 * Dados 100% fictícios.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { criarRepositorioMemoria } from "./helpers/repositorio-memoria.js";
import { importarBaseAlunos, ligarResponsavelAoUsuario } from "../lib/importar-base-alunos/importar.js";
import { contratoV1Schema, type ContratoV1 } from "../lib/importar-base-alunos/contrato.js";
import { hashCpf, sha256 } from "../lib/importar-base-alunos/regras.js";
import { descriptografarEmail } from "../lib/crypto.js";
import { ErroImportacao } from "../lib/importar-base-alunos/repositorio.js";

const T_A = "TDS_A_Mód_1_Matutino";
const T_B = "OC_C_Noturno_4ºbi";
const CPF_MAE = "529.982.247-25";
const CPF_ANA = "111.444.777-35";
const K = {
  ana: "ANA SOUZA|2008-01-01|MARIA SOUZA",
  bruno: "BRUNO SOUZA|2010-05-05|MARIA SOUZA",
  carla: "CARLA LIMA|2007-02-02|JOANA LIMA",
  davi: "DAVI ROCHA|2006-03-03|RITA ROCHA",
  elisa: "ELISA LIMA|2009-09-09|JOANA LIMA",
};

type Bruto = Record<string, any>;

function aluno(chave: string, nome: string, id: string, extra: Bruto = {}): Bruto {
  const [, nasc, mae] = chave.split("|");
  return {
    chave, id_banco_geral: id, nome, data_nascimento: nasc, sexo: "Feminino", cpf: null,
    filiacao_1: mae, filiacao_2: "Pai " + nome, email: null, telefones: ["61 90000-" + id],
    anee: "NÃO", data_matricula: "2025-02-01", turmas: [T_A], responsaveis: null, ...extra,
  };
}

const respMae = (extra: Bruto = {}): Bruto => ({
  chave: "cpf:52998224725", parentesco: "Mãe", nome: "Maria Souza", cpf: CPF_MAE,
  telefones: ["61 98888-0000"], email: null, legal: true, ...extra,
});

function contratoBruto(): Bruto {
  return {
    versao: 1,
    turmas: [
      { sigla: T_A, curso: "Técnico em Desenvolvimento de Sistemas", sigla_curso: "TDS", letra: "A", modulo: "1", periodo: null, programa: null, turno: "Matutino" },
      { sigla: T_B, curso: "Operador de Computador", sigla_curso: "OC", letra: "C", modulo: "Único", periodo: "4º bimestre", programa: null, turno: "Noturno" },
    ],
    estudantes: [
      aluno(K.ana, "Ana Souza", "100", { cpf: CPF_ANA, responsaveis: [respMae()] }),
      aluno(K.bruno, "Bruno Souza", "101", { sexo: "Masculino", responsaveis: [respMae()] }),
      aluno(K.carla, "Carla Lima", "102", {
        turmas: [T_B],
        responsaveis: [{ chave: `aluno:${K.carla}|Mãe`, parentesco: "Mãe", nome: "Joana Lima", cpf: null, telefones: null, email: null, legal: true }],
      }),
      aluno(K.davi, "Davi Rocha", "103", { sexo: "Masculino", turmas: [T_A, T_B], telefones: ["61 90000-0103", "61 3333-0103"] }),
    ],
  };
}

const parse = (b: Bruto): ContratoV1 => contratoV1Schema.parse(b);
const est = (repo: ReturnType<typeof criarRepositorioMemoria>, chave: string) =>
  repo.dados.estudantes.find((e) => e.chaveImportacao === chave)!;

describe("importarBaseAlunos", () => {
  let repo: ReturnType<typeof criarRepositorioMemoria>;
  beforeEach(() => { repo = criarRepositorioMemoria(); });

  it("cria na primeira importação", async () => {
    const r = await importarBaseAlunos(repo, parse(contratoBruto()));
    expect(r.erros).toEqual([]);
    expect(r.estudantes).toEqual({ criados: 4, atualizados: 0 });
    expect(r.responsaveis).toEqual({ criados: 2, atualizados: 0 });
    expect(r.turmas).toEqual({ criadas: 2, existentes: 0 });
    expect(r.cursos.criados).toBe(2);
    expect(r.turnos.criados).toBe(2);
    expect(r.imported).toBe(4);
    expect(est(repo, K.ana).registro).toBe("BG-100");
    const turmaA = repo.dados.turmas.find((t) => t.sigla === T_A)!;
    const turmaB = repo.dados.turmas.find((t) => t.sigla === T_B)!;
    expect(turmaA.modulo).toBe("I");
    expect(turmaB.modulo).toBe("Bimestre");
    expect(repo.dados.turmaTurnos).toHaveLength(2);
    expect(est(repo, K.davi).turmaId).toBe(turmaA.id);
  });

  it("upsert: reimportar não duplica", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    const r = await importarBaseAlunos(repo, parse(contratoBruto()));
    expect(r.estudantes).toEqual({ criados: 0, atualizados: 4 });
    expect(r.responsaveis).toEqual({ criados: 0, atualizados: 2 });
    expect(r.turmas).toEqual({ criadas: 0, existentes: 2 });
    expect(repo.dados.estudantes).toHaveLength(4);
    expect(repo.dados.responsaveis).toHaveLength(2);
    expect(repo.dados.turmas).toHaveLength(2);
  });

  it("null não sobrescreve valor existente; não-nulo substitui", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    const b = contratoBruto();
    Object.assign(b.estudantes[0], { sexo: null, filiacao_2: null, cpf: null, anee: "" });
    Object.assign(b.estudantes[1], { sexo: "Feminino" });
    await importarBaseAlunos(repo, parse(b));
    const ana = est(repo, K.ana);
    expect(ana.sexo).toBe("Feminino");
    expect(ana.filiacao2).toBe("Pai Ana Souza");
    expect(ana.anee).toBe("NÃO");
    expect(descriptografarEmail(ana.cpfEncrypted!)).toBe(CPF_ANA);
    expect(est(repo, K.bruno).sexo).toBe("Feminino");
  });

  it("listas aditivas: turmas e telefones nunca são removidos", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    const principal = est(repo, K.davi).turmaId;
    const b = contratoBruto();
    Object.assign(b.estudantes[3], { turmas: [T_B], telefones: ["61 97777-0103"] });
    await importarBaseAlunos(repo, parse(b));
    const davi = est(repo, K.davi);
    expect(repo.dados.estudanteTurmas.filter((x) => x.estudanteId === davi.id)).toHaveLength(2);
    expect(davi.telefones).toEqual(["61 90000-0103", "61 3333-0103", "61 97777-0103"]);
    expect(davi.turmaId).toBe(principal);
  });

  it("irmãos com o mesmo CPF compartilham o responsável", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    const mae = repo.dados.responsaveis.find((r) => r.chaveHash === sha256("cpf:52998224725"))!;
    expect(repo.dados.responsaveis.filter((r) => r.chaveHash === mae.chaveHash)).toHaveLength(1);
    const vinculos = repo.dados.vinculos.filter((v) => v.responsavelId === mae.id);
    expect(vinculos.map((v) => v.estudanteId).sort()).toEqual([est(repo, K.ana).id, est(repo, K.bruno).id].sort());
    expect(vinculos.every((v) => v.parentesco === "Mãe" && v.legal)).toBe(true);
  });

  it("responsável sem CPF não é compartilhado entre alunos", async () => {
    const b = contratoBruto();
    b.estudantes.push(aluno(K.elisa, "Elisa Lima", "104", {
      responsaveis: [{ chave: `aluno:${K.elisa}|Mãe`, parentesco: "Mãe", nome: "Joana Lima", cpf: null, telefones: null, email: null, legal: true }],
    }));
    await importarBaseAlunos(repo, parse(b));
    const joanas = repo.dados.responsaveis.filter((r) => r.nome === "Joana Lima");
    expect(joanas).toHaveLength(2);
    expect(new Set(joanas.map((j) => j.id)).size).toBe(2);
  });

  it("CPF gravado só criptografado, com hash dos dígitos", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    const ana = est(repo, K.ana);
    expect(ana.cpfEncrypted).not.toBe(CPF_ANA);
    expect(ana.cpfEncrypted).not.toContain("11144477735");
    expect(descriptografarEmail(ana.cpfEncrypted!)).toBe(CPF_ANA);
    expect(ana.cpfHash).toBe(hashCpf(CPF_ANA));
    const mae = repo.dados.responsaveis.find((r) => r.chaveHash === sha256("cpf:52998224725"))!;
    expect(descriptografarEmail(mae.cpfEncrypted!)).toBe(CPF_MAE);
    expect(JSON.stringify(repo.dados.responsaveis)).not.toContain("52998224725");
  });

  it("turma existente é reaproveitada e só tem o módulo preenchido se vazio", async () => {
    const cursoId = await repo.criarCurso({ sigla: "TDS", nome: "Técnico em Desenvolvimento de Sistemas" });
    await repo.criarTurma({ sigla: "TDS_A_MÓD_1_MATUTINO", descricao: "manual", cursoId, modulo: null });
    await repo.criarTurma({ sigla: T_B.toUpperCase(), descricao: "manual", cursoId, modulo: "II" });
    const r = await importarBaseAlunos(repo, parse(contratoBruto()));
    expect(r.turmas).toEqual({ criadas: 0, existentes: 2 });
    expect(repo.dados.turmas).toHaveLength(2);
    expect(repo.dados.turmas[0].modulo).toBe("I");
    expect(repo.dados.turmas[0].descricao).toBe("manual");
    expect(repo.dados.turmas[1].modulo).toBe("II");
    expect(r.cursos.criados).toBe(0);
  });

  it("turma nova grava ano e semestre do JSON", async () => {
    const b = contratoBruto();
    Object.assign(b.turmas[0], { ano: 2026, semestre: 2 });
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.erros).toEqual([]);
    const turmaA = repo.dados.turmas.find((t) => t.sigla === T_A)!;
    const turmaB = repo.dados.turmas.find((t) => t.sigla === T_B)!;
    expect(turmaA.ano).toBe(2026);
    expect(turmaA.semestre).toBe(2);
    expect(turmaB.ano).toBeNull();
    expect(turmaB.semestre).toBeNull();
  });

  it("turma existente não muda ano/semestre", async () => {
    const cursoId = await repo.criarCurso({ sigla: "TDS", nome: "Técnico em Desenvolvimento de Sistemas" });
    await repo.criarTurma({ sigla: T_A, descricao: "manual", cursoId, modulo: "I", ano: 2024, semestre: 1 });
    await repo.criarTurma({ sigla: T_B, descricao: "manual", cursoId, modulo: "II" });
    const b = contratoBruto();
    for (const t of b.turmas) Object.assign(t, { ano: 2026, semestre: 2 });
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.turmas).toEqual({ criadas: 0, existentes: 2 });
    const turmaA = repo.dados.turmas.find((t) => t.sigla === T_A)!;
    const turmaB = repo.dados.turmas.find((t) => t.sigla === T_B)!;
    expect([turmaA.ano, turmaA.semestre]).toEqual([2024, 1]);
    expect([turmaB.ano ?? null, turmaB.semestre ?? null]).toEqual([null, null]);
  });

  it("JSON sem ano/semestre continua válido", () => {
    const c = parse(contratoBruto());
    expect(c.turmas[0].ano).toBeUndefined();
    expect(c.turmas[0].semestre).toBeUndefined();
    expect(parse({ versao: 1, turmas: [{ sigla: T_A, ano: null, semestre: null }], estudantes: [] }).turmas[0].ano).toBeNull();
    expect(parse({ versao: 1, turmas: [{ sigla: T_A, ano: null, semestre: null }], estudantes: [] }).turmas[0].semestre).toBeNull();
    expect(() => parse({ versao: 1, turmas: [{ sigla: T_A, ano: "x" }], estudantes: [] })).toThrow();
  });

  it("contrato rejeita ano/semestre fora da faixa ou não inteiros", () => {
    const com = (extra: Bruto) => () => parse({ versao: 1, turmas: [{ sigla: T_A, ...extra }], estudantes: [] });
    expect(com({ semestre: 3 })).toThrow();
    expect(com({ semestre: 0 })).toThrow();
    expect(com({ semestre: 1.5 })).toThrow();
    expect(com({ semestre: 40000 })).toThrow();
    expect(com({ ano: 1 })).toThrow();
    expect(com({ ano: 2101 })).toThrow();
    expect(com({ ano: 2026, semestre: 2 })).not.toThrow();
  });

  it("turma ambígua vira erro só dos alunos dela", async () => {
    const cursoId = await repo.criarCurso({ sigla: "OC", nome: "Operador de Computador" });
    const outro = await repo.criarCurso({ sigla: "OC2", nome: "Outro" });
    await repo.criarTurma({ sigla: T_B, descricao: "x", cursoId, modulo: null });
    await repo.criarTurma({ sigla: T_B.toLowerCase(), descricao: "y", cursoId: outro, modulo: null });
    const r = await importarBaseAlunos(repo, parse(contratoBruto()));
    expect(r.erros.some((e) => e.includes("Carla Lima") && e.includes("ambígua"))).toBe(true);
    expect(est(repo, K.carla)).toBeUndefined();
    expect(est(repo, K.ana)).toBeDefined();
    expect(r.estudantes.criados).toBe(3);
  });

  it("registro em uso (outro tenant) recebe sufixo", async () => {
    repo.dados.registrosOcupados.add("BG-100");
    await importarBaseAlunos(repo, parse(contratoBruto()));
    expect(est(repo, K.ana).registro).toBe("BG-100-2");
  });

  it("ID repetido entre alunos diferentes gera registros distintos", async () => {
    const b = contratoBruto();
    b.estudantes[1].id_banco_geral = "100";
    await importarBaseAlunos(repo, parse(b));
    expect(est(repo, K.ana).registro).toBe("BG-100");
    expect(est(repo, K.bruno).registro).toBe("BG-100-2");
  });

  it("e-mail do aluno é acrescentado sem repetir", async () => {
    const b = contratoBruto();
    b.estudantes[0].email = "ana@exemplo.test";
    await importarBaseAlunos(repo, parse(b));
    b.estudantes[0].email = "ANA@exemplo.test";
    await importarBaseAlunos(repo, parse(b));
    expect(repo.dados.emails.filter((e) => e.estudanteId === est(repo, K.ana).id)).toHaveLength(1);
  });

  // ── Review Focus ──
  it("mesmo aluno duas vezes no mesmo JSON não duplica", async () => {
    const b = contratoBruto();
    b.estudantes.push({ ...b.estudantes[0], turmas: [T_B] });
    const r = await importarBaseAlunos(repo, parse(b));
    expect(repo.dados.estudantes.filter((e) => e.chaveImportacao === K.ana)).toHaveLength(1);
    expect(r.estudantes).toEqual({ criados: 4, atualizados: 1 });
    expect(repo.dados.estudanteTurmas.filter((x) => x.estudanteId === est(repo, K.ana).id)).toHaveLength(2);
  });

  it("sigla com caixa diferente entre turmas[] e o aluno resolve para a mesma turma", async () => {
    const b = contratoBruto();
    b.estudantes[0].turmas = [T_A.toLowerCase()];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.erros).toEqual([]);
    expect(repo.dados.turmas).toHaveLength(2);
    expect(est(repo, K.ana).turmaId).toBe(repo.dados.turmas.find((t) => t.sigla === T_A)!.id);
  });

  it("turma fora de turmas[] mas cadastrada é usada; ausente vira erro só do aluno", async () => {
    const cursoId = await repo.criarCurso({ sigla: "RAD", nome: "Radiologia" });
    const radio = await repo.criarTurma({ sigla: "Radio_D_Mód_3_Noturno", descricao: "x", cursoId, modulo: "III" });
    const b = contratoBruto();
    b.estudantes[0].turmas = ["radio_d_mód_3_noturno"];
    b.estudantes[1].turmas = ["Inexistente_X"];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(est(repo, K.ana).turmaId).toBe(radio);
    expect(est(repo, K.bruno)).toBeUndefined();
    expect(r.erros).toEqual([`Aluno "Bruno Souza": turma "Inexistente_X" não encontrada`]);
  });

  it("responsável que ganha e-mail de usuário existente liga o usuário e deriva o vínculo do portal", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    repo.dados.usuarios.push({ id: "user-mae", emailHash: sha256("maria@exemplo.test") });
    const b = contratoBruto();
    b.estudantes = [b.estudantes[0]];
    b.estudantes[0].responsaveis = [respMae({ email: "Maria@Exemplo.test" })];
    await importarBaseAlunos(repo, parse(b));
    const mae = repo.dados.responsaveis.find((r) => r.chaveHash === sha256("cpf:52998224725"))!;
    expect(mae.usuarioId).toBe("user-mae");
    expect(repo.dados.vinculosUsuario.map((v) => v.estudanteId).sort())
      .toEqual([est(repo, K.ana).id, est(repo, K.bruno).id].sort());
  });

  it("aluno existente sem turma válida tem os dados atualizados e recebe erro de turma", async () => {
    await importarBaseAlunos(repo, parse(contratoBruto()));
    const b = contratoBruto();
    Object.assign(b.estudantes[0], { turmas: ["Inexistente_Y"], anee: "SIM" });
    const r = await importarBaseAlunos(repo, parse(b));
    expect(est(repo, K.ana).anee).toBe("SIM");
    expect(r.erros).toEqual([`Aluno "Ana Souza": turma "Inexistente_Y" não encontrada`]);
    expect(r.estudantes.atualizados).toBe(4);
  });

  it("aluno novo sem turma válida não é criado", async () => {
    const b = contratoBruto();
    b.estudantes[2].turmas = [];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(est(repo, K.carla)).toBeUndefined();
    expect(r.erros).toEqual([`Aluno "Carla Lima": nenhuma turma válida`]);
  });

  it("mensagens de erro nunca trazem CPF nem chave", async () => {
    const b = contratoBruto();
    for (const e of b.estudantes) e.turmas = ["Nada"];
    const r = await importarBaseAlunos(repo, parse(b));
    const texto = r.erros.join("\n");
    expect(texto).not.toMatch(/cpf:|52998224725|529\.982|111\.444|\|/);
    expect(r.erros).toHaveLength(4);
  });
});

describe("ligarResponsavelAoUsuario", () => {
  it("liga o responsável com o mesmo e-mail e deriva os vínculos dos irmãos", async () => {
    const repo = criarRepositorioMemoria();
    const b = contratoBruto();
    for (const e of b.estudantes.slice(0, 2)) e.responsaveis = [respMae({ email: "maria@exemplo.test" })];
    await importarBaseAlunos(repo, parse(b));
    const n = await ligarResponsavelAoUsuario(repo, sha256("maria@exemplo.test"), "user-novo");
    expect(n).toBe(1);
    expect(repo.dados.vinculosUsuario).toHaveLength(2);
    expect(repo.dados.vinculosUsuario.every((v) => v.usuarioId === "user-novo")).toBe(true);
  });

  it("não faz nada sem responsável com aquele e-mail", async () => {
    const repo = criarRepositorioMemoria();
    expect(await ligarResponsavelAoUsuario(repo, sha256("x@y.test"), "u")).toBe(0);
  });
});

describe("correções da revisão final", () => {
  it("erro de banco não vaza parâmetros (dados pessoais) na lista de erros", async () => {
    const repo = criarRepositorioMemoria();
    repo.adicionarEmailProprio = async () => {
      throw new Error("Failed query: insert into estudante_emails\nparams: ana@exemplo.test,61 90000-0100");
    };
    const b = contratoBruto();
    b.estudantes[0].email = "ana@exemplo.test";
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.erros).toEqual([`Aluno "Ana Souza": erro ao gravar`]);
    expect(r.erros.join()).not.toMatch(/params|exemplo|90000/);
  });

  it("erro de banco com código mostra o código e a regra, sem dados pessoais", async () => {
    const repo = criarRepositorioMemoria();
    repo.adicionarEmailProprio = async () => {
      throw Object.assign(new Error("Failed query: insert into estudante_emails\nparams: ana@exemplo.test"), {
        cause: { code: "23514", constraint: "ck_email_formato", detail: "Failing row contains (ana@exemplo.test)." },
      });
    };
    const b = contratoBruto();
    b.estudantes[0].email = "ana@exemplo.test";
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.erros).toEqual([`Aluno "Ana Souza": erro ao gravar (23514: viola a regra ck_email_formato)`]);
    expect(r.erros.join()).not.toMatch(/params|exemplo/);
  });

  it("e-mail de usuário já ligado a outro contato não bloqueia o aluno", async () => {
    const repo = criarRepositorioMemoria();
    repo.dados.usuarios.push({ id: "user-familia", emailHash: sha256("familia@exemplo.test") });
    const b = contratoBruto();
    b.estudantes[0].responsaveis = [respMae({ email: "familia@exemplo.test" })];
    b.estudantes[2].responsaveis = [{ chave: `aluno:${K.carla}|Pai`, parentesco: "Pai", nome: "Pai Carla", cpf: null, telefones: null, email: "familia@exemplo.test", legal: true }];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.erros).toEqual([]);
    expect(est(repo, K.carla)).toBeDefined();
    expect(repo.dados.responsaveis.filter((x) => x.usuarioId === "user-familia")).toHaveLength(1);
    expect(repo.dados.vinculosUsuario.map((v) => v.estudanteId)).toContain(est(repo, K.carla).id);
  });

  it("falha ao buscar a turma vira erro só daquele aluno", async () => {
    const repo = criarRepositorioMemoria();
    const original = repo.buscarTurmasPorSigla.bind(repo);
    repo.buscarTurmasPorSigla = async (sigla) => {
      if (sigla === "Quebrada") throw new Error("Failed query: params: segredo");
      return original(sigla);
    };
    const b = contratoBruto();
    b.estudantes[1].turmas = ["Quebrada"];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.erros).toEqual([`Aluno "Bruno Souza": turma "Quebrada" erro ao consultar`]);
    expect(r.estudantes.criados).toBe(3);
  });

  it("contagens só incluem o que foi efetivado", async () => {
    const repo = criarRepositorioMemoria();
    repo.criarCurso = async () => { throw new ErroImportacao("curso já existe em outra escola"); };
    const b = contratoBruto();
    b.estudantes = [b.estudantes[0]];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.turnos.criados).toBe(0);
    expect(repo.dados.turnos).toHaveLength(0);
    expect(r.erros).toContain(`Turma "${T_A}": curso já existe em outra escola`);
  });

  it("responsável criado e depois desfeito não é contado", async () => {
    const repo = criarRepositorioMemoria();
    repo.garantirVinculo = async () => { throw new Error("falha"); };
    const b = contratoBruto();
    b.estudantes = [b.estudantes[0]];
    const r = await importarBaseAlunos(repo, parse(b));
    expect(r.responsaveis.criados).toBe(0);
    expect(r.estudantes.criados).toBe(0);
    expect(repo.dados.responsaveis).toHaveLength(0);
  });
});
