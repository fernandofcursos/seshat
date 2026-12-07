/**
 * Quem referencia turno usa só turnos da escola: rotas rejeitam turnoId de outra escola (400)
 * e importadores resolvem/criam turno confinados à escola do contexto.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const tabela = (nome: string) => new Proxy({ __nome: nome } as Record<string, unknown>, {
  get: (t, k) => (k in t ? t[k as string] : `${nome}.${String(k)}`),
});

// tabelas não listadas explicitamente viram proxies "<nome>.<coluna>"
const withTabelas = (mod: Record<string, unknown>) => new Proxy(mod, {
  get: (t, k) => (k in t ? t[k as string] : typeof k === "string" && k.endsWith("Table") ? tabela(k) : undefined),
});

const mockDb = {
  select: vi.fn(() => makeQuery()),
  insert: vi.fn(() => makeQuery()),
  update: vi.fn(() => makeQuery()),
  delete: vi.fn(() => makeQuery()),
};
// eq/and registram os argumentos para podermos afirmar o filtro de escola
const eq = (a: unknown, b: unknown) => ["eq", a, b];
const and = (...a: unknown[]) => ["and", ...a];
const sqlTag = (..._a: unknown[]) => ["sql"];

vi.mock("@workspace/db", () => withTabelas({
  db: mockDb,
  turnosTable: tabela("turnos"), turmasTable: tabela("turmas"), turmaTurnosTable: tabela("turma_turnos"),
  cursosTable: tabela("cursos"), disciplinasTable: tabela("disciplinas"), disciplinaOfertasTable: tabela("disciplina_ofertas"),
  matriculasTable: tabela("matriculas"), rolesTable: tabela("roles"), usuariosRolesTable: tabela("usuarios_roles"),
  usuariosTable: tabela("usuarios"), estudantesTable: tabela("estudantes"),
  usuarioDisciplinasTable: tabela("usuario_disciplinas"),
  rolesPermissoesTable: tabela("roles_permissoes"), rolesPermissoesEscolaTable: tabela("roles_permissoes_escola"),
  permissoesTable: tabela("permissoes"),
  eq, and, sql: Object.assign(sqlTag, { join: sqlTag, raw: sqlTag }),
  isNull: () => ["isNull"], inArray: (a: unknown, b: unknown) => ["inArray", a, b], ne: () => ["ne"],
  or: (...a: unknown[]) => ["or", ...a], desc: (c: unknown) => c, asc: (c: unknown) => c,
  isNotNull: () => ["isNotNull"],
  servidoresTable: tabela("servidores"), servidorVinculosTable: tabela("servidor_vinculos"),
  servidorJornadaTable: tabela("servidor_jornada"), horariosAulasTable: tabela("horarios_aulas"),
  coordenadorCursosTable: tabela("coordenador_cursos"),
}));

vi.mock("@workspace/db/schema", () => ({
  insertTurmaSchema: {
    parse: (b: Record<string, unknown>) => ({ sigla: b.sigla, cursoId: b.cursoId, turnoIds: b.turnoIds }),
  },
  insertDisciplinaSchema: { parse: (b: unknown) => b },
}));

vi.mock("../lib/audit.js", () => ({ registrarAuditoria: vi.fn() }));
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas: vi.fn() }));
vi.mock("../routes/carteiras.js", () => ({ emitirCarteirasParaMatricula: vi.fn() }));
vi.mock("pino-http", () => ({ default: () => (_q: unknown, _s: unknown, next: () => void) => next() }));

// withTenant: executa direto sobre o tx falso do teste
let txFalso: unknown;
vi.mock("../middleware/tenant.js", () => ({
  withTenant: (_e: string, fn: (tx: unknown) => Promise<unknown>) => fn(txFalso),
  requireTenant: (_q: unknown, _s: unknown, next: () => void) => next(),
}));

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const TURNO_OUTRA_ESCOLA = "99999999-9999-4999-8999-999999999999";
const PERM = (recurso: string) => [{ roleId: "r1", recurso, acao: "manage" }];

function contem(arvore: unknown, par: [unknown, unknown]): boolean {
  if (!Array.isArray(arvore)) return false;
  if (arvore[0] === "eq" && arvore[1] === par[0] && arvore[2] === par[1]) return true;
  return arvore.some((x) => contem(x, par));
}

async function cookie(escolaId = "escola-1") {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("u1", ["admin"], escolaId)}`;
}

/** requirePermissao com escola = 2 selects (base + ajustes). */
function permissao(recurso: string) {
  mockDb.select.mockReturnValueOnce(makeQuery(PERM(recurso)));
  mockDb.select.mockReturnValueOnce(makeQuery([]));
}

async function appDe(caminho: string, rota: string) {
  const { default: router } = await import(caminho);
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(rota, router);
  return app;
}

beforeEach(async () => {
  vi.clearAllMocks();
  for (const m of ["select", "insert", "update", "delete"] as const) {
    mockDb[m].mockReset().mockImplementation(() => makeQuery());
  }
  const { limparCachePermissoes } = await import("../lib/permissions.js");
  limparCachePermissoes();
});

describe("rotas rejeitam turnoId de outra escola", () => {
  it("turma com turnoId de outra escola → 400", async () => {
    const app = await appDe("../routes/turmas.js", "/api/turmas");
    permissao("turmas");
    mockDb.select.mockReturnValueOnce(makeQuery([])); // turno não existe na escola
    const res = await request(app).post("/api/turmas").set("Cookie", await cookie())
      .send({ sigla: "T1", cursoId: UUID_A, turnoIds: [TURNO_OUTRA_ESCOLA] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/turnos selecionados não existe/);
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("turma com turno da escola é criada e a validação filtra pela escola", async () => {
    const app = await appDe("../routes/turmas.js", "/api/turmas");
    permissao("turmas");
    const wheres: unknown[] = [];
    const q = makeQuery([{ id: UUID_B }]) as Record<string, unknown>;
    q.where = (w: unknown) => { wheres.push(w); return q; };
    mockDb.select.mockReturnValueOnce(q);
    mockDb.insert.mockReturnValueOnce(makeQuery([{ id: "turma-1" }]));
    const res = await request(app).post("/api/turmas").set("Cookie", await cookie())
      .send({ sigla: "T1", cursoId: UUID_A, turnoIds: [UUID_B] });
    expect(res.status).toBe(201);
    expect(wheres.some((w) => contem(w, ["turnos.escolaId", "escola-1"]))).toBe(true);
  });

  it("PUT de turma com turnoId de outra escola → 400 e nada é alterado", async () => {
    const app = await appDe("../routes/turmas.js", "/api/turmas");
    permissao("turmas");
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const res = await request(app).put(`/api/turmas/${UUID_A}`).set("Cookie", await cookie())
      .send({ sigla: "T1", cursoId: UUID_A, turnoIds: [TURNO_OUTRA_ESCOLA] });
    expect(res.status).toBe(400);
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("oferta de disciplina com turnoId de outra escola → 400", async () => {
    const app = await appDe("../routes/disciplinas.js", "/api/disciplinas");
    permissao("disciplinas");
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: UUID_A }])); // disciplina
    mockDb.select.mockReturnValueOnce(makeQuery([]));               // turno fora da escola
    const res = await request(app).put(`/api/disciplinas/${UUID_A}/ofertas`).set("Cookie", await cookie())
      .send({ ofertas: [{ cursoId: UUID_B, turnoId: TURNO_OUTRA_ESCOLA }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/turno/i);
    expect(mockDb.delete).not.toHaveBeenCalled();
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("matrícula com turnoId de outra escola é rejeitada (POST e PATCH)", async () => {
    const app = await appDe("../routes/matriculas.js", "/api/matriculas");
    permissao("estudantes");
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const post = await request(app).post("/api/matriculas").set("Cookie", await cookie()).send({
      usuarioId: UUID_A, turmaId: UUID_B, turnoId: TURNO_OUTRA_ESCOLA, registro: "123", ano: 2026, semestre: 1,
    });
    expect(post.status).toBe(400);
    expect(post.body.error).toBe("Turno não encontrado.");
    expect(mockDb.insert).not.toHaveBeenCalled();

    mockDb.select.mockReturnValueOnce(makeQuery([])); // permissões já em cache
    const patch = await request(app).patch(`/api/matriculas/${UUID_A}`).set("Cookie", await cookie())
      .send({ turnoId: TURNO_OUTRA_ESCOLA });
    expect(patch.status).toBe(400);
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});

/** Avalia o predicado fake (eq/and acima) contra uma linha; colunas "tabela.campo". */
function avalia(pred: unknown, row: Record<string, unknown>): boolean {
  if (pred === undefined) return true;
  if (!Array.isArray(pred)) return true;
  if (pred[0] === "and") return pred.slice(1).every((p) => avalia(p, row));
  if (pred[0] === "eq") return row[String(pred[1]).split(".").pop()!] === pred[2];
  if (pred[0] === "inArray") return ((pred[2] as { __ids?: unknown[] }).__ids ?? []).includes(row[String(pred[1]).split(".").pop()!]);
  return true;
}

describe("correções da revisão: escrita sem validação e delete entre escolas", () => {
  it("portal-professor: POST e PUT de ocorrência com turnoId de outra escola → 400 sem gravar", async () => {
    const app = await appDe("../routes/portal-professor.js", "/api/portal-professor");
    const corpo = {
      estudanteId: UUID_A, tipoOcorrenciaId: UUID_B, dataOcorrencia: "2026-03-01", turnoId: TURNO_OUTRA_ESCOLA,
    };
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const post = await request(app).post("/api/portal-professor/ocorrencias").set("Cookie", await cookie()).send(corpo);
    expect(post.status).toBe(400);
    expect(post.body.error).toBe("Turno não encontrado.");
    expect(mockDb.insert).not.toHaveBeenCalled();

    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const put = await request(app).put(`/api/portal-professor/ocorrencias/${UUID_A}`).set("Cookie", await cookie())
      .send({ turnoId: TURNO_OUTRA_ESCOLA });
    expect(put.status).toBe(400);
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("disciplinas: PUT de ofertas na escola A não apaga as ofertas da escola B e grava escolaId", async () => {
    const estado: Record<string, unknown>[] = [
      { id: "oB", disciplinaId: UUID_A, escolaId: "escola-2", turnoId: "tB" },
      { id: "oA", disciplinaId: UUID_A, escolaId: "escola-1", turnoId: "tA" },
      { id: "oL", disciplinaId: UUID_A, escolaId: null, turnoId: "tA" }, // legado: escola_id nulo
    ];
    mockDb.delete.mockImplementation(() => {
      const q = makeQuery([]) as Record<string, unknown>;
      q.where = (w: unknown) => {
        for (let i = estado.length - 1; i >= 0; i--) if (avalia(w, estado[i])) estado.splice(i, 1);
        return q;
      };
      return q;
    });
    const inseridos: Record<string, unknown>[] = [];
    mockDb.insert.mockImplementation(() => {
      const q = makeQuery([]) as Record<string, unknown>;
      q.values = (v: Record<string, unknown>[]) => { inseridos.push(...v); estado.push(...v); return q; };
      return q;
    });
    const app = await appDe("../routes/disciplinas.js", "/api/disciplinas");
    permissao("disciplinas");
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: UUID_A }]));
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: UUID_B }])); // turno válido na escola
    // subconsulta dos turnos da escola (usada no delete)
    const turnosDaEscola = makeQuery([]) as Record<string, unknown>;
    turnosDaEscola.__ids = ["tA", UUID_B];
    mockDb.select.mockReturnValueOnce(turnosDaEscola as never);
    const res = await request(app).put(`/api/disciplinas/${UUID_A}/ofertas`).set("Cookie", await cookie())
      .send({ ofertas: [{ cursoId: UUID_A, turnoId: UUID_B }] });
    expect(res.status).toBe(200);
    expect(estado.some((o) => o.id === "oB")).toBe(true);
    expect(estado.some((o) => o.id === "oA")).toBe(false);
    expect(estado.some((o) => o.id === "oL")).toBe(false); // legado sem escola_id também sai
    expect(inseridos[0]).toMatchObject({ turnoId: UUID_B, escolaId: "escola-1" });
  });

  it("matrículas: POST e PATCH com turmaId de outra escola → turma não encontrada, sem gravar", async () => {
    const app = await appDe("../routes/matriculas.js", "/api/matriculas");
    const wheres: unknown[] = [];
    permissao("estudantes");
    mockDb.select.mockImplementation(() => {
      const q = makeQuery([]) as Record<string, unknown>;
      q.where = (w: unknown) => { wheres.push(w); return q; };
      return q;
    });
    const post = await request(app).post("/api/matriculas").set("Cookie", await cookie()).send({
      usuarioId: UUID_A, turmaId: UUID_B, registro: "123", ano: 2026, semestre: 1,
    });
    expect(post.status).toBe(400);
    expect(post.body.error).toBe("Turma não encontrada.");
    expect(wheres.some((w) => contem(w, ["turmas.escolaId", "escola-1"]))).toBe(true);
    expect(mockDb.insert).not.toHaveBeenCalled();

    wheres.length = 0;
    mockDb.select.mockReset().mockImplementation(() => {
      const q = makeQuery([]) as Record<string, unknown>;
      q.where = (w: unknown) => { wheres.push(w); return q; };
      return q;
    });
    mockDb.select.mockReturnValueOnce(makeQuery([{ id: UUID_A, usuarioId: UUID_A, turmaId: UUID_A, cursoId: UUID_A, cursoNome: "C" }]));
    const patch = await request(app).patch(`/api/matriculas/${UUID_A}`).set("Cookie", await cookie())
      .send({ turmaId: UUID_B });
    expect(patch.status).toBe(400);
    expect(patch.body.error).toBe("Turma não encontrada.");
    expect(wheres.some((w) => contem(w, ["turmas.escolaId", "escola-1"]))).toBe(true);
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});

describe("importador da planilha resolve turno pelo nome só na escola informada", () => {
  it("importarTurmas consulta os turnos filtrando por escolaId", async () => {
    const wheres: unknown[] = [];
    mockDb.select.mockImplementation(() => {
      const q = makeQuery([]) as Record<string, unknown>;
      q.where = (w: unknown) => { wheres.push(w); return q; };
      return q;
    });
    const { importarTurmas } = await import("../lib/planilha-importar.js");
    const r = await importarTurmas(
      [{ sigla: "T1", cursoSigla: "INF", turnoNome: "Matutino" } as never], true, "escola-1",
    );
    expect(wheres.some((w) => contem(w, ["turnos.escolaId", "escola-1"]))).toBe(true);
    // curso inexistente aqui; o que importa é o filtro da consulta de turnos
    expect(r.novos).toBe(0);
  });
});

describe("importar-base-alunos grava e resolve turno com escolaId", () => {
  it("criarTurno insere com escolaId e buscarTurno filtra pela escola", async () => {
    const inseridos: Record<string, unknown>[] = [];
    const wheres: unknown[] = [];
    txFalso = {
      select: () => {
        const q = makeQuery([]) as Record<string, unknown>;
        q.where = (w: unknown) => { wheres.push(w); return q; };
        return q;
      },
      insert: () => {
        const q = makeQuery([{ id: "t-novo" }]) as Record<string, unknown>;
        q.values = (v: Record<string, unknown>) => { inseridos.push(v); return q; };
        return q;
      },
    };
    const { criarRepositorioDrizzle } = await import("../lib/importar-base-alunos/repositorio-drizzle.js");
    const repo = criarRepositorioDrizzle("escola-1");
    await repo.buscarTurno("Matutino");
    const id = await repo.criarTurno("Matutino");
    expect(id).toBe("t-novo");
    expect(inseridos).toEqual([{ nome: "Matutino", escolaId: "escola-1" }]);
    expect(wheres.some((w) => contem(w, ["turnos.escolaId", "escola-1"]))).toBe(true);
  });
});

describe("importar-professores-seshat lista só turnos da escola", () => {
  it("listarTurnos filtra por escolaId", async () => {
    const wheres: unknown[] = [];
    txFalso = {
      select: () => {
        const q = makeQuery([]) as Record<string, unknown>;
        q.where = (w: unknown) => { wheres.push(w); return q; };
        return q;
      },
    };
    const { criarRepositorioProfessoresDrizzle } = await import("../lib/importar-professores-seshat/repositorio-drizzle.js");
    await criarRepositorioProfessoresDrizzle("escola-1").listarTurnos();
    expect(wheres.some((w) => contem(w, ["turnos.escolaId", "escola-1"]))).toBe(true);
  });
});

describe("importadores não casam curso/turma de outra escola", () => {
  function capturaWheres(wheres: unknown[], linhas: unknown[] = []) {
    mockDb.select.mockImplementation(() => {
      const q = makeQuery(linhas) as Record<string, unknown>;
      q.where = (w: unknown) => { wheres.push(w); return q; };
      return q;
    });
  }

  it("planilha: importarCursos e importarTurmas filtram curso e turma por escola e gravam escolaId", async () => {
    const wheres: unknown[] = [];
    const inseridos: { t: string; v: Record<string, unknown> }[] = [];
    capturaWheres(wheres, []);
    mockDb.insert.mockImplementation((t: { __nome: string }) => {
      const q = makeQuery([{ id: "novo" }]) as Record<string, unknown>;
      q.values = (v: Record<string, unknown>) => { inseridos.push({ t: t.__nome, v }); return q; };
      return q;
    });
    const { importarCursos, importarTurmas } = await import("../lib/planilha-importar.js");
    await importarCursos([{ sigla: "INF" } as never], false, "escola-1");
    expect(wheres.some((w) => contem(w, ["cursos.escolaId", "escola-1"]))).toBe(true);
    expect(inseridos.find((i) => i.t === "cursos")!.v.escolaId).toBe("escola-1");

    wheres.length = 0;
    mockDb.select.mockReset();
    let n = 0;
    mockDb.select.mockImplementation(() => {
      const idx = n++; // 0 turnos, 1 cursos, 2 turma existente
      const linhas = idx === 0 ? [{ id: "t1", nome: "Matutino" }] : idx === 1 ? [{ id: "c1", sigla: "INF" }] : [];
      const q = makeQuery(linhas) as Record<string, unknown>;
      q.where = (w: unknown) => { wheres.push(w); return q; };
      return q;
    });
    inseridos.length = 0;
    await importarTurmas([{ sigla: "T1", cursoSigla: "INF", turnoNome: "Matutino" } as never], false, "escola-1");
    expect(wheres.filter((w) => contem(w, ["cursos.escolaId", "escola-1"]))).toHaveLength(1);
    expect(wheres.filter((w) => contem(w, ["turmas.escolaId", "escola-1"]))).toHaveLength(1);
    expect(inseridos.find((i) => i.t === "turmas")!.v.escolaId).toBe("escola-1");
  });

  it("POST /api/import/turmas filtra cursos por escola e grava a turma com escolaId", async () => {
    const wheres: unknown[] = [];
    const inseridos: { t: string; v: Record<string, unknown> }[] = [];
    capturaWheres(wheres, []);
    mockDb.insert.mockImplementation((t: { __nome: string }) => {
      const q = makeQuery([{ id: "novo" }]) as Record<string, unknown>;
      q.values = (v: Record<string, unknown>) => { inseridos.push({ t: t.__nome, v }); return q; };
      return q;
    });
    mockDb.select.mockReturnValueOnce(makeQuery([{ roleId: "r1", recurso: "import", acao: "execute" }]));
    mockDb.select.mockReturnValueOnce(makeQuery([]));
    const app = await appDe("../routes/import.js", "/api/import");
    // cursos (vazio) + turnos (vazio): linha só gera erro, mas o filtro precisa estar nos wheres
    const res = await request(app).post("/api/import/turmas").set("Cookie", await cookie())
      .send({ rows: [{ data: { sigla: "T1", curso: "Informática", turno: "Matutino" } }] });
    expect(res.status).toBe(200);
    expect(wheres.some((w) => contem(w, ["cursos.escolaId", "escola-1"]))).toBe(true);
  });

  it("POST /api/import/cursos conta importados e mantém os erros na ordem das linhas", async () => {
    const inseridos: Record<string, unknown>[] = [];
    let n = 0;
    mockDb.insert.mockImplementation(() => {
      const idx = n++; // 1ª linha insere, 2ª já existe
      const q = makeQuery(idx === 0 ? [{ id: "novo" }] : []) as Record<string, unknown>;
      q.values = (v: Record<string, unknown>) => { inseridos.push(v); return q; };
      return q;
    });
    mockDb.select.mockReturnValueOnce(makeQuery([{ roleId: "r1", recurso: "import", acao: "execute" }]));
    const app = await appDe("../routes/import.js", "/api/import");
    const res = await request(app).post("/api/import/cursos").set("Cookie", await cookie())
      .send({ rows: [
        { data: { sigla: "INF", nome: "Informática" } },
        { data: { nome: "Sem sigla" } },
        { data: { sigla: "INF", nome: "Informática" } },
      ] });
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(1);
    expect(res.body.errors).toEqual([
      '"Sem sigla": sigla é obrigatória',
      '"INF/Informática": já existe um curso com essa sigla ou nome nesta escola',
    ]);
    expect(inseridos.every((v) => v.escolaId === "escola-1")).toBe(true);
  });
});
