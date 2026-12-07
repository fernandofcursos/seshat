/**
 * GET /api/carometro e /api/carometro/escopo — escopo por papel aplicado no servidor.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";
import { limparCachePermissoes } from "../lib/permissions.js";

const col = vi.hoisted(() => (nome: string, colunas: string[]) => Object.fromEntries(colunas.map((c) => [c, `${nome}.${c}`])));
const mockDb = vi.hoisted(() => ({ select: vi.fn() }));

vi.mock("@workspace/db", () => ({
  db: mockDb,
  estudantesTable: col("estudantes", ["id", "nome", "registro", "dataNascimento", "turmaId", "deletadoEm", "fotoId", "fotoStorageKey"]),
  turmasTable: col("turmas", ["id", "escolaId", "cursoId", "sigla", "descricao"]),
  turmaTurnosTable: col("turma_turnos", ["turmaId", "turnoId"]),
  cursosTable: col("cursos", ["id", "nome"]),
  turnosTable: col("turnos", ["id", "nome"]),
  usuariosTable: {}, usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" }, rolesTable: {},
  permissoesTable: { id: "id", recurso: "recurso", acao: "acao" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  usuarioDisciplinasTable: {}, disciplinaOfertasTable: {}, disciplinasTable: {}, coordenadorCursosTable: {},
  eq: vi.fn((c: string, v: string) => `eq(${c},${v})`),
  isNull: vi.fn((c: string) => `isNull(${c})`),
  isNotNull: vi.fn(() => "isNotNull"),
  and: vi.fn((...a: unknown[]) => `and(${a.filter(Boolean).join(",")})`),
  or: vi.fn((...a: unknown[]) => `or(${a.filter(Boolean).join(",")})`),
  ilike: vi.fn((c: string) => `ilike(${c})`),
  inArray: vi.fn((c: string, v: string[]) => `in(${c},[${v.join("|")}])`),
}));

const resolverEscopo = vi.hoisted(() => vi.fn());
vi.mock("../lib/escopo-carometro.js", () => ({ resolverEscopo }));
vi.mock("../lib/escopo-carometro-repositorio.js", () => ({ criarRepositorioEscopo: vi.fn(() => ({})) }));

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const PERM = [{ recurso: "carometro", acao: "view" }];
const TOTAL = { tipo: "total", cursoIds: [], turmaTurnos: [] };

/** Consulta que registra o argumento de where() para o teste inspecionar. */
function consulta(rows: unknown[] = []) {
  const q = makeQuery(rows) as Record<string, unknown> & { where: ReturnType<typeof vi.fn> };
  q.where = vi.fn(() => q);
  return q;
}

async function buildApp() {
  const { default: router } = await import("../routes/seshat.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/carometro", router);
  return app;
}
async function cookie(escolaId: string | undefined = "escola-1") {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("user-1", ["x"], escolaId)}`;
}

describe("carômetro com escopo", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReset();
    mockDb.select.mockImplementation(() => makeQuery([]));
    resolverEscopo.mockResolvedValue(TOTAL);
    limparCachePermissoes();
    app = await buildApp();
  });
  // O cache de permissões (60 s) pularia a consulta na 2ª requisição do mesmo teste.
  const comPerm = () => { limparCachePermissoes(); mockDb.select.mockReturnValueOnce(makeQuery(PERM)).mockReturnValueOnce(makeQuery([])); };
  const comConsulta = (rows: unknown[] = []) => { const q = consulta(rows); mockDb.select.mockReturnValueOnce(q); return q; };

  it("bloqueado (estudante/responsável): 403 em / e em /escopo, sem consultar estudantes", async () => {
    resolverEscopo.mockResolvedValue({ tipo: "bloqueado", cursoIds: [], turmaTurnos: [] });
    comPerm();
    expect((await request(app).get("/api/carometro").set("Cookie", await cookie())).status).toBe(403);
    comPerm();
    expect((await request(app).get("/api/carometro/escopo").set("Cookie", await cookie())).status).toBe(403);
    expect(mockDb.select).toHaveBeenCalledTimes(4); // só as 2 checagens de permissão (base + ajustes cada)
  });

  it("/escopo devolve tipo e cursos do coordenador", async () => {
    resolverEscopo.mockResolvedValue({ tipo: "coordenador", cursoIds: [C1, C2], turmaTurnos: [] });
    comPerm();
    const res = await request(app).get("/api/carometro/escopo").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tipo: "coordenador", cursoIds: [C1, C2] });
  });

  it("usa a escola e o usuário do token ao resolver o escopo", async () => {
    comPerm();
    await request(app).get("/api/carometro/escopo").set("Cookie", await cookie("escola-9"));
    expect(resolverEscopo).toHaveBeenCalledWith(expect.anything(), "user-1", "escola-9");
  });

  it("professor: restringe aos pares turma/turno do vínculo", async () => {
    resolverEscopo.mockResolvedValue({ tipo: "professor", cursoIds: [], turmaTurnos: [{ turmaId: "t1", turnoId: "m" }, { turmaId: "t2", turnoId: "v" }] });
    comPerm();
    const q = comConsulta();
    const res = await request(app).get("/api/carometro").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    const onde = String(q.where.mock.calls[0][0]);
    expect(onde).toContain("or(and(eq(estudantes.turmaId,t1),eq(turma_turnos.turnoId,m)),and(eq(estudantes.turmaId,t2),eq(turma_turnos.turnoId,v)))");
  });

  it("professor pedindo turmaId de fora: o filtro do vínculo continua junto (AND), nunca é substituído", async () => {
    resolverEscopo.mockResolvedValue({ tipo: "professor", cursoIds: [], turmaTurnos: [{ turmaId: "t1", turnoId: "m" }] });
    comPerm();
    const q = comConsulta();
    await request(app).get("/api/carometro?turmaId=OUTRA").set("Cookie", await cookie());
    const onde = String(q.where.mock.calls[0][0]);
    expect(onde).toContain("eq(estudantes.turmaId,OUTRA)");
    expect(onde).toContain("or(and(eq(estudantes.turmaId,t1),eq(turma_turnos.turnoId,m)))");
  });

  it("professor sem vínculo: [] sem consultar estudantes (nunca 'tudo')", async () => {
    resolverEscopo.mockResolvedValue({ tipo: "professor", cursoIds: [], turmaTurnos: [] });
    comPerm();
    const res = await request(app).get("/api/carometro").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(mockDb.select).toHaveBeenCalledTimes(2); // só a permissão (base + ajustes)
  });

  it("coordenador e total não recebem restrição de pares", async () => {
    for (const escopo of [{ tipo: "coordenador", cursoIds: [C1], turmaTurnos: [] }, TOTAL]) {
      resolverEscopo.mockResolvedValue(escopo);
      comPerm();
      const q = comConsulta();
      await request(app).get("/api/carometro").set("Cookie", await cookie());
      expect(String(q.where.mock.calls[0][0])).not.toContain("or(");
    }
  });

  it("cursoId aceita lista separada por vírgulas ('Meus cursos') e um só valor", async () => {
    comPerm();
    let q = comConsulta();
    await request(app).get(`/api/carometro?cursoId=${C1},${C2}`).set("Cookie", await cookie());
    expect(String(q.where.mock.calls[0][0])).toContain(`in(turmas.cursoId,[${C1}|${C2}])`);
    comPerm();
    q = comConsulta();
    await request(app).get(`/api/carometro?cursoId=${C1}`).set("Cookie", await cookie());
    expect(String(q.where.mock.calls[0][0])).toContain(`eq(turmas.cursoId,${C1})`);
  });

  it("cursoId inválido na lista: 400 (não vira 'sem filtro')", async () => {
    comPerm();
    const res = await request(app).get(`/api/carometro?cursoId=${C1},nao-e-uuid`).set("Cookie", await cookie());
    expect(res.status).toBe(400);
  });

  it("filtro de curso do coordenador em 'Todos' (sem cursoId) devolve tudo da escola", async () => {
    resolverEscopo.mockResolvedValue({ tipo: "coordenador", cursoIds: [C1], turmaTurnos: [] });
    comPerm();
    const q = comConsulta();
    await request(app).get("/api/carometro").set("Cookie", await cookie());
    expect(String(q.where.mock.calls[0][0])).not.toContain("turmas.cursoId");
  });

  it("agrupa por turma como antes (estudante repetido por turno aparece uma vez)", async () => {
    const r = { id: "e1", nome: "Ana", registro: "1", dataNascimento: null, turmaId: "t1", turmaSigla: "T1", turmaDescricao: "d",
      cursoId: "c", cursoNome: "TDS", turnoId: "m", turnoNome: "Matutino", fotoId: null, fotoStorageKey: null };
    comPerm();
    comConsulta([r, { ...r, turnoId: "v", turnoNome: "Vespertino" }]);
    const res = await request(app).get("/api/carometro").set("Cookie", await cookie());
    expect(res.body).toHaveLength(1);
    expect(res.body[0].estudantes).toEqual([{ id: "e1", nome: "Ana", registro: "1", dataNascimento: null, fotoUrl: null }]);
  });

  it("erro 500 não devolve a mensagem do banco", async () => {
    comPerm();
    mockDb.select.mockImplementationOnce(() => { throw new Error('duplicate key "ana@x.com"'); });
    const res = await request(app).get("/api/carometro?busca=ana").set("Cookie", await cookie());
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("ana@x.com");
  });
});
