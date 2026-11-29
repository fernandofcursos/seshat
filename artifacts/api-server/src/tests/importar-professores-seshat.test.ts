/**
 * Orquestração da importação de professores e grade sobre o repositório em memória.
 * Dados sintéticos (e-mails @exemplo.com).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { importarProfessoresSeshat } from "../lib/importar-professores-seshat/importar.js";
import { contratoProfessoresV1Schema, type ContratoProfessoresV1 } from "../lib/importar-professores-seshat/contrato.js";
import { hashEmail, sha256, chaveNome } from "../lib/importar-professores-seshat/regras.js";
import { criarRepositorioProfessoresMemoria } from "./helpers/repositorio-professores-memoria.js";
import { ehEmailFicticio } from "../lib/email-ficticio.js";
import { criptografarEmail, descriptografarEmail } from "../lib/crypto.js";

const ANA = "email:ana@exemplo.com";
const BIA = "email:bia@exemplo.com";
const TDS = "TDS_A_Mód_1_Matutino";
const TRC = "TRC_A_Mód_1_Matutino";

type Json = Record<string, any>;

function jsonBase(): Json {
  return {
    versao: 1, ano: 2026, semestre: 2,
    servidores: [
      { chave: ANA, nome: "Ana Souza", email: "ana@exemplo.com", perfis: ["professor"], funcoes: ["INF 01"], grade_completa: true },
      { chave: BIA, nome: "Bia Lima", email: "bia@exemplo.com", perfis: ["coordenador"], funcoes: ["COORD. - TDS"], grade_completa: true },
    ],
    disciplinas: [
      { chave: "MODELAGEM DE DADOS", nome: "Modelagem de Dados" },
      { chave: "COMPORTAMENTO EMPREENDEDOR", nome: "Comportamento Empreendedor" },
    ],
    vinculos: [
      { servidor: ANA, turma: TDS, disciplina: "MODELAGEM DE DADOS", turno: "Matutino", turma_arquivo_emails: "TDS_A_MÓD_1_MAT (2026.2)" },
      { servidor: ANA, turma: TRC, disciplina: "COMPORTAMENTO EMPREENDEDOR", turno: "Matutino" },
    ],
    aulas: [
      { servidor: ANA, turma: TDS, disciplina: "MODELAGEM DE DADOS", dia_semana: 1, hora_inicio: "08:00", hora_fim: "09:00" },
      { servidor: ANA, turma: TDS, disciplina: "MODELAGEM DE DADOS", dia_semana: 1, hora_inicio: "09:00", hora_fim: "10:00" },
      { servidor: ANA, turma: TRC, disciplina: "COMPORTAMENTO EMPREENDEDOR", dia_semana: 2, hora_inicio: "08:00", hora_fim: "09:00" },
    ],
    jornada: [
      { servidor: ANA, dia_semana: 3, hora_inicio: "08:00", hora_fim: "09:00", atividade: "CPIP", texto: "CPIP" },
      { servidor: BIA, dia_semana: 1, hora_inicio: "08:00", hora_fim: "12:00", atividade: "Coordenação", texto: "COOR" },
    ],
  };
}

const contrato = (j: Json): ContratoProfessoresV1 => contratoProfessoresV1Schema.parse(j);

let repo: ReturnType<typeof criarRepositorioProfessoresMemoria>;
let roleProfessor: string;
let roleCoordenador: string;

beforeEach(() => {
  repo = criarRepositorioProfessoresMemoria();
  const d = repo.dados;
  d.turnos.push({ id: "turno-mat", nome: "Matutino" });
  d.turmas.push({ id: "turma-tds", sigla: TDS, cursoId: "curso-tds" }, { id: "turma-trc", sigla: TRC, cursoId: "curso-trc" });
  roleProfessor = "role-prof";
  roleCoordenador = "role-coord";
  d.roles.push({ id: roleProfessor, nome: "professor" }, { id: roleCoordenador, nome: "coordenador" });
});

const servidor = (chave: string) => repo.dados.servidores.find((s) => s.chaveHash === sha256(chave));
const tamanhos = () => {
  const d = repo.dados;
  return {
    servidores: d.servidores.length, usuarios: d.usuarios.length, usuariosRoles: d.usuariosRoles.length,
    disciplinas: d.disciplinas.length, ofertas: d.ofertas.length, vinculos: d.vinculos.length,
    aulas: d.aulas.length, jornada: d.jornada.length, usuarioDisciplinas: d.usuarioDisciplinas.length,
  };
};

describe("servidores e usuários", () => {
  it("professor com e-mail vira servidor, usuário e perfil professor", async () => {
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const ana = servidor(ANA)!;
    expect(ana.usuarioId).toBeTruthy();
    expect(ana.emailHash).toBe(hashEmail("ana@exemplo.com"));
    expect(ana.emailEncrypted).not.toContain("ana@exemplo.com");
    expect(repo.dados.usuariosRoles).toContainEqual({ usuarioId: ana.usuarioId, roleId: roleProfessor });
    expect(r.servidores.criados).toBe(2);
    expect(r.usuarios.criados).toBe(2);
    expect(r.erros).toEqual([]);
  });

  it("coordenador recebe o perfil coordenador", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(repo.dados.usuariosRoles).toContainEqual({ usuarioId: servidor(BIA)!.usuarioId, roleId: roleCoordenador });
  });

  it("outro com e-mail vira usuário sem perfil", async () => {
    const j = jsonBase();
    j.servidores[1].perfis = ["outro"];
    await importarProfessoresSeshat(repo, contrato(j));
    const bia = servidor(BIA)!;
    expect(bia.usuarioId).toBeTruthy();
    expect(repo.dados.usuariosRoles.filter((x) => x.usuarioId === bia.usuarioId)).toEqual([]);
  });

  it("sem e-mail vira cadastro com usuário pendente; com e-mail depois é unido ao mesmo cadastro e usuário", async () => {
    const j1 = jsonBase();
    j1.servidores[0] = { chave: "nome:ANA SOUZA", nome: "Ana Souza", email: null, perfis: ["professor"], grade_completa: true };
    for (const k of ["vinculos", "aulas", "jornada"]) for (const x of j1[k]) if (x.servidor === ANA) x.servidor = "nome:ANA SOUZA";
    await importarProfessoresSeshat(repo, contrato(j1));
    const cadastro = repo.dados.servidores.find((s) => s.nomeHash === sha256(chaveNome("Ana Souza")))!;
    expect(cadastro.emailHash).toBeNull();
    expect(cadastro.usuarioId).toBeTruthy();
    const aulasAntes = repo.dados.aulas.length;

    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(r.servidores.unidos).toBe(1);
    expect(repo.dados.servidores).toHaveLength(2);
    const ana = servidor(ANA)!;
    expect(ana.id).toBe(cadastro.id);
    expect(ana.usuarioId).toBe(cadastro.usuarioId);
    expect(repo.dados.aulas.length).toBe(aulasAntes);
  });

  it("dois cadastros sem e-mail com o mesmo nome não são unidos", async () => {
    const nomeHash = sha256(chaveNome("Ana Souza"));
    for (const chave of ["nome:ANA SOUZA", "nome:ANA SOUZA (2)"]) {
      await repo.criarServidor({
        chaveHash: sha256(chave), nomeHash, nome: "Ana Souza", emailEncrypted: null, emailHash: null, usuarioId: null,
        perfis: null, funcoes: null, abas: null, cargasTexto: null, cargaHoraria: null,
      });
    }
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(r.servidores.unidos).toBe(0);
    expect(repo.dados.servidores).toHaveLength(4);
    expect(r.erros.some((e) => e.includes("nome ambíguo"))).toBe(true);
  });

  it("usuário já existente no tenant é ligado, não duplicado", async () => {
    repo.dados.usuarios.push({ id: "u-ana", nome: "Ana", emailHash: hashEmail("ana@exemplo.com"), escola: "a" });
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(servidor(ANA)!.usuarioId).toBe("u-ana");
    expect(r.usuarios.ligados).toBe(1);
    expect(repo.dados.usuarios.filter((u) => u.emailHash === hashEmail("ana@exemplo.com"))).toHaveLength(1);
  });

  it("e-mail de usuário de outra escola: servidor gravado sem usuário e erro", async () => {
    repo.dados.usuarios.push({ id: "u-outra", nome: "Ana", emailHash: hashEmail("ana@exemplo.com"), escola: "outra" });
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(servidor(ANA)).toBeTruthy();
    expect(servidor(ANA)!.usuarioId).toBeNull();
    expect(r.erros.some((e) => e.includes("Ana Souza") && e.includes("e-mail já usado em outra escola"))).toBe(true);
    expect(servidor(BIA)!.usuarioId).toBeTruthy();
  });

  it("erro de banco ao criar disciplina mostra o código, sem SQL nem valores", async () => {
    repo.criarDisciplina = async () => {
      throw Object.assign(new Error("Failed query: insert into disciplinas params: Lógica"), {
        cause: { code: "22001", detail: "valor longo" },
      });
    };
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const erro = r.erros.find((e) => e.startsWith("Disciplina "));
    expect(erro).toMatch(/: erro ao gravar \(22001: texto longo demais\)$/);
    expect(r.erros.join()).not.toMatch(/Failed query|params/);
  });

  it("perfil sem role cadastrada vira erro e não cria usuário", async () => {
    repo.dados.roles = repo.dados.roles.filter((r) => r.nome !== "coordenador");
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(servidor(BIA)!.usuarioId).toBeNull();
    expect(r.erros.some((e) => e.includes("perfil coordenador não cadastrado"))).toBe(true);
  });

  it("reimportação faz união de perfis e funções e null não sobrescreve", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const j = jsonBase();
    j.servidores[0].perfis = ["coordenador"];
    j.servidores[0].funcoes = null;
    j.servidores[0].cargas_texto = "X = 10h";
    await importarProfessoresSeshat(repo, contrato(j));
    const ana = servidor(ANA)!;
    expect(ana.perfis).toEqual(["professor", "coordenador"]);
    expect(ana.funcoes).toEqual(["INF 01"]);
    expect(ana.cargasTexto).toBe("X = 10h");
  });
});

describe("coordenadores e cursos", () => {
  beforeEach(() => {
    repo.dados.cursos.push({ id: "curso-tds", sigla: "TDS" }, { id: "curso-trc", sigla: "TRC" });
  });
  const ligacoes = () => repo.dados.coordenadorCursos;

  it("coordenador com e-mail é ligado aos cursos pela sigla, sem diferenciar maiúsculas", async () => {
    const j = jsonBase();
    j.servidores[1].cursos = ["tds", "TRC"];
    const r = await importarProfessoresSeshat(repo, contrato(j));
    const bia = servidor(BIA)!.usuarioId;
    expect(ligacoes()).toEqual([{ usuarioId: bia, cursoId: "curso-tds" }, { usuarioId: bia, cursoId: "curso-trc" }]);
    expect(r.coordenacao.ligados).toBe(2);
    expect(r.erros).toEqual([]);
  });

  it("reimportar não duplica, e um curso que saiu do JSON continua ligado", async () => {
    const j = jsonBase();
    j.servidores[1].cursos = ["TDS", "TRC"];
    await importarProfessoresSeshat(repo, contrato(j));
    j.servidores[1].cursos = ["TDS"];
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(ligacoes()).toHaveLength(2);
    expect(r.coordenacao.ligados).toBe(0);
  });

  it("curso não encontrado vira erro do servidor e os outros cursos são ligados", async () => {
    const j = jsonBase();
    j.servidores[1].cursos = ["XYZ", "TDS"];
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(ligacoes()).toEqual([{ usuarioId: servidor(BIA)!.usuarioId, cursoId: "curso-tds" }]);
    expect(r.erros).toEqual(['Servidor "Bia Lima": curso "XYZ" não encontrado; coordenação não ligada']);
  });

  it("só o perfil coordenador é ligado (com ou sem e-mail)", async () => {
    const j = jsonBase();
    j.servidores[0].cursos = ["TDS"];
    j.servidores.push({ chave: "nome:CARLA", nome: "Carla", perfis: ["coordenador"], cursos: ["TRC"] });
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(ligacoes()).toEqual([{ usuarioId: servidor("nome:CARLA")!.usuarioId, cursoId: "curso-trc" }]);
    expect(r.erros).toEqual(['Servidor "Carla": sem e-mail; usuário criado com e-mail pendente (entra pelo código de acesso)']);
  });
});

describe("homônimos no mesmo JSON", () => {
  // A automação emite nome:X quando o mesmo nome tem dois e-mails (duas pessoas).
  function jsonHomonimos(): Json {
    const j = jsonBase();
    const ca = "email:carla.a@exemplo.com";
    const cb = "email:carla.b@exemplo.com";
    j.servidores = [
      { chave: "nome:CARLA DIAS", nome: "Carla Dias", email: null, perfis: ["coordenador"], grade_completa: true },
      { chave: ca, nome: "Carla Dias", email: "carla.a@exemplo.com", perfis: ["professor"], grade_completa: true },
      { chave: cb, nome: "Carla Dias", email: "carla.b@exemplo.com", perfis: ["professor"], grade_completa: true },
    ];
    j.vinculos = [
      { servidor: ca, turma: TDS, disciplina: "MODELAGEM DE DADOS", turno: "Matutino" },
      { servidor: cb, turma: TRC, disciplina: "COMPORTAMENTO EMPREENDEDOR", turno: "Matutino" },
    ];
    j.aulas = [
      { servidor: ca, turma: TDS, disciplina: "MODELAGEM DE DADOS", dia_semana: 1, hora_inicio: "08:00", hora_fim: "09:00" },
      { servidor: cb, turma: TRC, disciplina: "COMPORTAMENTO EMPREENDEDOR", dia_semana: 2, hora_inicio: "08:00", hora_fim: "09:00" },
    ];
    j.jornada = [{ servidor: "nome:CARLA DIAS", dia_semana: 3, hora_inicio: "08:00", hora_fim: "12:00", atividade: "Coordenação", texto: "COOR" }];
    return j;
  }

  it("nome:X, email:a e email:b do mesmo nome ficam três cadastros, cada um com sua grade", async () => {
    const r = await importarProfessoresSeshat(repo, contrato(jsonHomonimos()));
    expect(r.servidores.unidos).toBe(0);
    expect(repo.dados.servidores).toHaveLength(3);
    const ids = ["nome:CARLA DIAS", "email:carla.a@exemplo.com", "email:carla.b@exemplo.com"].map((k) => servidor(k)!.id);
    expect(new Set(ids).size).toBe(3);
    expect(repo.dados.aulas.filter((a) => a.servidorId === ids[1])).toHaveLength(1);
    expect(repo.dados.aulas.filter((a) => a.servidorId === ids[2])).toHaveLength(1);
    expect(repo.dados.jornada.filter((x) => x.servidorId === ids[0])).toHaveLength(1);
  });

  it("reimportar os homônimos não muda as contagens", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonHomonimos()));
    const antes = tamanhos();
    await importarProfessoresSeshat(repo, contrato(jsonHomonimos()));
    expect(tamanhos()).toEqual(antes);
  });
});

describe("idempotência", () => {
  it("importar o mesmo JSON duas vezes não duplica nada", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const antes = tamanhos();
    const r2 = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(tamanhos()).toEqual(antes);
    expect(r2.servidores.criados).toBe(0);
    expect(r2.servidores.atualizados).toBe(2);
    expect(r2.usuarios.criados).toBe(0);
    expect(r2.disciplinas.criadas).toBe(0);
    expect(antes).toMatchObject({ servidores: 2, aulas: 3, jornada: 2, vinculos: 2, usuarioDisciplinas: 2 });
  });
});

describe("grade", () => {
  it("grade_completa true substitui o semestre e mantém outro semestre", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const anaId = servidor(ANA)!.id;
    repo.dados.aulas.push({ servidorId: anaId, turmaId: "turma-tds", ofertaId: null, diaSemana: 5, horaInicio: "08:00", horaFim: "09:00", ano: 2026, semestre: 1 });
    const j = jsonBase();
    j.aulas = j.aulas.slice(1);
    const r = await importarProfessoresSeshat(repo, contrato(j));
    const daAna = repo.dados.aulas.filter((a) => a.servidorId === anaId);
    expect(daAna.filter((a) => a.semestre === 2)).toHaveLength(2);
    expect(daAna.some((a) => a.semestre === 2 && a.diaSemana === 1 && a.horaInicio === "08:00")).toBe(false);
    expect(daAna.filter((a) => a.semestre === 1)).toHaveLength(1);
    expect(r.grade.substituidas).toBe(2);
  });

  it("grade_completa false mantém a grade existente", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const j = jsonBase();
    j.servidores[0].grade_completa = false;
    j.aulas = [];
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(repo.dados.aulas.filter((a) => a.servidorId === servidor(ANA)!.id)).toHaveLength(3);
    expect(r.grade.mantidas).toBe(1);
  });

  it("turma não encontrada mantém a grade daquele servidor e segue com os outros", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const j = jsonBase();
    j.vinculos[1].turma = "INEXISTENTE";
    j.aulas[2].turma = "INEXISTENTE";
    j.jornada[1].hora_fim = "11:00";
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(repo.dados.aulas.filter((a) => a.servidorId === servidor(ANA)!.id)).toHaveLength(3);
    expect(r.erros.some((e) => e.includes("INEXISTENTE") && e.includes("não encontrada"))).toBe(true);
    expect(repo.dados.jornada.find((x) => x.servidorId === servidor(BIA)!.id)!.horaFim).toBe("11:00");
  });

  it("servidor ausente do JSON e horário manual ficam intocados", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    repo.dados.aulas.push({ servidorId: null, turmaId: "turma-tds", ofertaId: null, diaSemana: 1, horaInicio: "08:00", horaFim: "09:00", ano: 2026, semestre: 2 });
    const j = jsonBase();
    j.servidores = [j.servidores[1]];
    j.vinculos = [];
    j.aulas = [];
    j.jornada = [j.jornada[1]];
    await importarProfessoresSeshat(repo, contrato(j));
    expect(repo.dados.aulas.filter((a) => a.servidorId === servidor(ANA)!.id)).toHaveLength(3);
    expect(repo.dados.aulas.filter((a) => a.servidorId === null)).toHaveLength(1);
  });

  it("dois professores na mesma turma, dia e hora geram duas aulas", async () => {
    const j = jsonBase();
    j.servidores[1].perfis = ["professor"];
    j.vinculos.push({ servidor: BIA, turma: TDS, disciplina: "MODELAGEM DE DADOS", turno: "Matutino" });
    j.aulas.push({ servidor: BIA, turma: TDS, disciplina: "MODELAGEM DE DADOS", dia_semana: 1, hora_inicio: "08:00", hora_fim: "09:00" });
    await importarProfessoresSeshat(repo, contrato(j));
    expect(repo.dados.aulas.filter((a) => a.turmaId === "turma-tds" && a.diaSemana === 1 && a.horaInicio === "08:00")).toHaveLength(2);
  });

  it("aula aponta para a oferta disciplina × curso da turma × turno", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const aula = repo.dados.aulas.find((a) => a.turmaId === "turma-trc")!;
    const oferta = repo.dados.ofertas.find((o) => o.id === aula.ofertaId)!;
    expect(oferta).toMatchObject({ cursoId: "curso-trc", turnoId: "turno-mat" });
    expect(repo.dados.disciplinas.find((d) => d.id === oferta.disciplinaId)!.nome).toBe("Comportamento Empreendedor");
  });

  it("referência a servidor fora de servidores[] vira erro", async () => {
    const j = jsonBase();
    j.aulas.push({ servidor: "email:x@exemplo.com", turma: TDS, disciplina: "MODELAGEM DE DADOS", dia_semana: 4, hora_inicio: "08:00", hora_fim: "09:00" });
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(r.erros.some((e) => e.includes("servidor que não está na lista"))).toBe(true);
  });

  it("jornada repetida idêntica entra uma vez", async () => {
    const j = jsonBase();
    j.jornada.push({ ...j.jornada[0] });
    await importarProfessoresSeshat(repo, contrato(j));
    expect(repo.dados.jornada.filter((x) => x.servidorId === servidor(ANA)!.id)).toHaveLength(1);
  });

  it("usuario_disciplinas manual não é removida", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const usuarioId = servidor(ANA)!.usuarioId!;
    repo.dados.usuarioDisciplinas.push({ usuarioId, ofertaId: "oferta-manual" });
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(repo.dados.usuarioDisciplinas).toContainEqual({ usuarioId, ofertaId: "oferta-manual" });
  });
});

describe("disciplinas", () => {
  it("reaproveita disciplina existente com grafia diferente", async () => {
    repo.dados.disciplinas.push({ id: "d-md", nome: "Modelagem de Dados", sigla: "MODDAD", codigoModulacao: "X" });
    const j = jsonBase();
    j.disciplinas[0].nome = "MODELAGEM DE DADOS";
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(r.disciplinas).toEqual({ criadas: 1, existentes: 1 });
    expect(repo.dados.disciplinas.filter((d) => d.nome.toUpperCase() === "MODELAGEM DE DADOS")).toHaveLength(1);
  });

  it("cria com sigla das iniciais e código A DEFINIR; sigla ocupada ganha sufixo", async () => {
    repo.dados.siglasOcultas.add("MD");
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const md = repo.dados.disciplinas.find((d) => d.nome === "Modelagem de Dados")!;
    expect(md.sigla).toBe("MD2");
    expect(md.codigoModulacao).toBe("A DEFINIR");
    expect(repo.dados.disciplinas.find((d) => d.nome === "Comportamento Empreendedor")!.sigla).toBe("CE");
  });

  it("nome de disciplina de outra escola vira erro e a grade de quem a usa é mantida", async () => {
    repo.dados.nomesOcultos.add("Comportamento Empreendedor");
    const r = await importarProfessoresSeshat(repo, contrato(jsonBase()));
    expect(r.erros.some((e) => e.includes("disciplina já existe em outra escola"))).toBe(true);
    expect(repo.dados.aulas.filter((a) => a.servidorId === servidor(ANA)!.id)).toHaveLength(0);
    expect(r.grade.mantidas).toBeGreaterThanOrEqual(1);
  });
});

describe("privacidade", () => {
  it("nenhuma mensagem de erro contém e-mail", async () => {
    repo.dados.usuarios.push({ id: "u-outra", nome: "Ana", emailHash: hashEmail("ana@exemplo.com"), escola: "outra" });
    const j = jsonBase();
    j.vinculos[1].turma = "INEXISTENTE";
    j.aulas.push({ servidor: "email:x@exemplo.com", turma: TDS, disciplina: "MODELAGEM DE DADOS", dia_semana: 4, hora_inicio: "08:00", hora_fim: "09:00" });
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(r.erros.length).toBeGreaterThan(0);
    for (const e of r.erros) expect(e).not.toContain("@");
  });
});

describe("servidores sem e-mail", () => {
  const FERNANDO = "nome:FERNANDO JOSE CORREA DA FONSECA";
  const NOME_FERNANDO = "Fernando Jose Correa da Fonseca";
  const REAL = "fernando@escola.df.gov.br";

  beforeEach(() => {
    repo.dados.cursos.push({ id: "curso-tds", sigla: "TDS" });
  });

  const jsonServidores = (servidores: Json[], extra: Json = {}): Json => ({
    versao: 1, ano: 2026, semestre: 2, servidores, disciplinas: [], vinculos: [], aulas: [], jornada: [], ...extra,
  });
  const fernando = (email: string | null) => ({
    chave: email ? `email:${email}` : FERNANDO, nome: NOME_FERNANDO, email, perfis: ["coordenador"], cursos: ["TDS"],
  });
  const usuario = (id: string | null) => repo.dados.usuarios.find((u) => u.id === id)!;
  const emailDe = (id: string | null) => descriptografarEmail(usuario(id).emailEncrypted!);

  it("coordenador sem e-mail vira usuário com e-mail pendente, papel e coordenação", async () => {
    const r = await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(null)])));
    expect(repo.dados.usuarios).toHaveLength(1);
    const s = servidor(FERNANDO)!;
    expect(s.emailHash).toBeNull();
    expect(s.usuarioId).toBe(repo.dados.usuarios[0].id);
    expect(ehEmailFicticio(emailDe(s.usuarioId))).toBe(true);
    expect(repo.dados.usuariosRoles).toContainEqual({ usuarioId: s.usuarioId, roleId: roleCoordenador });
    expect(repo.dados.coordenadorCursos).toEqual([{ usuarioId: s.usuarioId, cursoId: "curso-tds" }]);
    expect(r.usuarios.semEmail).toBe(1);
    expect(r.usuarios.criados).toBe(1);
    expect(r.erros.some((e) => e.includes(NOME_FERNANDO) && e.includes("e-mail pendente"))).toBe(true);
    for (const e of r.erros) expect(e).not.toContain("@");
  });

  it("reimportação com e-mail real une o servidor e troca o e-mail do mesmo usuário", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(null)])));
    const antes = servidor(FERNANDO)!;
    const r = await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(REAL)])));
    expect(r.servidores.unidos).toBe(1);
    expect(r.usuarios.criados).toBe(0);
    expect(r.usuarios.semEmail).toBe(0);
    expect(repo.dados.servidores).toHaveLength(1);
    expect(repo.dados.usuarios).toHaveLength(1);
    const s = servidor(`email:${REAL}`)!;
    expect(s.id).toBe(antes.id);
    expect(s.usuarioId).toBe(antes.usuarioId);
    expect(usuario(s.usuarioId).emailHash).toBe(hashEmail(REAL));
    expect(emailDe(s.usuarioId)).toBe(REAL);
    expect(r.erros).toEqual([]);
  });

  it("reimportar o mesmo JSON sem e-mail é idempotente: mesmo usuário, mesmo e-mail fictício, coordenação única", async () => {
    const j = jsonServidores([fernando(null)]);
    await importarProfessoresSeshat(repo, contrato(j));
    const idUsuario = servidor(FERNANDO)!.usuarioId;
    const ficticio = emailDe(idUsuario);
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(r.usuarios.criados).toBe(0);
    expect(r.usuarios.semEmail).toBe(0);
    expect(repo.dados.usuarios).toHaveLength(1);
    expect(servidor(FERNANDO)!.usuarioId).toBe(idUsuario);
    expect(emailDe(idUsuario)).toBe(ficticio);
    expect(repo.dados.coordenadorCursos).toEqual([{ usuarioId: idUsuario, cursoId: "curso-tds" }]);
    expect(repo.dados.usuariosRoles.filter((x) => x.usuarioId === idUsuario)).toHaveLength(1);
  });

  it("papel ausente bloqueia o usuário fictício: servidor gravado, aviso e nenhum usuário", async () => {
    repo.dados.roles = repo.dados.roles.filter((x) => x.nome !== "coordenador");
    const r = await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(null)])));
    expect(repo.dados.usuarios).toHaveLength(0);
    expect(servidor(FERNANDO)).toBeDefined();
    expect(servidor(FERNANDO)!.usuarioId).toBeNull();
    expect(r.usuarios.semEmail).toBe(0);
    expect(r.usuarios.criados).toBe(0);
    expect(r.erros.some((e) => e.includes("perfil coordenador não cadastrado no Seshat; usuário não criado"))).toBe(true);
  });

  it("e-mail real já usado por outro usuário: mantém o pendente e avisa", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(null)])));
    repo.dados.usuarios.push({ id: "u-outra", nome: "Outro", emailHash: hashEmail(REAL), escola: "outra" });
    const r = await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(REAL)])));
    const s = servidor(`email:${REAL}`)!;
    expect(ehEmailFicticio(emailDe(s.usuarioId))).toBe(true);
    expect(r.erros).toContain(`Servidor "${NOME_FERNANDO}": e-mail já usado por outro usuário; mantido e-mail pendente`);
  });

  it("linha sem e-mail de quem já foi importado com e-mail usa o cadastro existente", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonBase()));
    const ana = servidor(ANA)!;
    const j = jsonBase();
    j.servidores[0] = { chave: "nome:ANA SOUZA", nome: "Ana Souza", email: null, perfis: ["professor"], grade_completa: true };
    for (const k of ["vinculos", "aulas", "jornada"]) for (const x of j[k]) if (x.servidor === ANA) x.servidor = "nome:ANA SOUZA";
    const usuariosAntes = repo.dados.usuarios.length;
    const r = await importarProfessoresSeshat(repo, contrato(j));
    expect(repo.dados.servidores).toHaveLength(2);
    expect(repo.dados.usuarios).toHaveLength(usuariosAntes);
    expect(r.usuarios.semEmail).toBe(0);
    expect(r.erros).toContain('Servidor "Ana Souza": veio sem e-mail; usado o cadastro existente');
    const depois = servidor(ANA)!;
    expect(depois.id).toBe(ana.id);
    expect(depois.emailHash).toBe(hashEmail("ana@exemplo.com"));
    expect(repo.dados.aulas.filter((a) => a.servidorId === ana.id)).toHaveLength(3);
  });

  it("usuário existente recebe perfil novo numa linha sem e-mail", async () => {
    repo.dados.usuarios.push({ id: "u-fer", nome: NOME_FERNANDO, emailHash: hashEmail(REAL), emailEncrypted: criptografarEmail(REAL), escola: "a" });
    await repo.criarServidor({
      chaveHash: sha256(FERNANDO), nomeHash: sha256(chaveNome(NOME_FERNANDO)), nome: NOME_FERNANDO,
      emailEncrypted: null, emailHash: null, usuarioId: "u-fer",
      perfis: ["professor"], funcoes: null, abas: null, cargasTexto: null, cargaHoraria: null,
    });
    const r = await importarProfessoresSeshat(repo, contrato(jsonServidores([fernando(null)])));
    expect(repo.dados.usuariosRoles).toContainEqual({ usuarioId: "u-fer", roleId: roleCoordenador });
    expect(repo.dados.usuariosRoles).toContainEqual({ usuarioId: "u-fer", roleId: roleProfessor });
    expect(repo.dados.usuarios).toHaveLength(1);
    expect(r.usuarios.semEmail).toBe(0);
    expect(emailDe("u-fer")).toBe(REAL);
  });

  it("homônimos sem e-mail no arquivo não são unidos ao cadastro com e-mail", async () => {
    await importarProfessoresSeshat(repo, contrato(jsonServidores([
      { chave: "email:carla@exemplo.com", nome: "Carla Dias", email: "carla@exemplo.com", perfis: ["professor"] },
    ])));
    const existente = servidor("email:carla@exemplo.com")!;
    const r = await importarProfessoresSeshat(repo, contrato(jsonServidores([
      { chave: "nome:CARLA DIAS", nome: "Carla Dias", email: null, perfis: ["professor"] },
      { chave: "nome:CARLA DIAS (2)", nome: "Carla Dias", email: null, perfis: ["professor"] },
    ])));
    expect(repo.dados.servidores).toHaveLength(3);
    expect(r.servidores.criados).toBe(2);
    expect(r.erros.some((e) => e.includes("veio sem e-mail"))).toBe(false);
    const ids = [servidor("nome:CARLA DIAS")!, servidor("nome:CARLA DIAS (2)")!];
    expect(ids.map((s) => s.id)).not.toContain(existente.id);
    expect(new Set(ids.map((s) => s.usuarioId)).size).toBe(2);
    expect(ids.map((s) => s.usuarioId)).not.toContain(existente.usuarioId);
    expect(r.usuarios.semEmail).toBe(2);
  });
});
