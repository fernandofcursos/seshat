/**
 * Quadro de horários do portal do professor: uma aula com professor (servidor_id, gravada
 * pela importação de professores e grade) aparece só para aquele professor; uma aula sem
 * professor (cadastro manual ou Urania) continua aparecendo pela oferta da disciplina.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const filtros: { tabela: string; cond: unknown }[] = [];
function consulta(result: unknown[] = []) {
  const q = makeQuery(result) as Record<string, unknown>;
  let tabela = "?";
  q.from = (t: { __nome?: string }) => { tabela = t?.__nome ?? "?"; return q; };
  q.where = (cond: unknown) => { filtros.push({ tabela, cond }); return q; };
  return q;
}

const mockDb = { select: vi.fn(() => consulta()) };

const tabela = (nome: string, colunas: string[]) =>
  Object.fromEntries([["__nome", nome], ...colunas.map((c) => [c, `${nome}.${c}`])]);

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: tabela("usuarios", ["id", "nome", "fotoId", "deletadoEm"]),
  disciplinasTable: tabela("disciplinas", ["id", "nome", "sigla"]),
  disciplinaOfertasTable: tabela("ofertas", ["id", "disciplinaId", "cursoId", "turnoId"]),
  usuarioDisciplinasTable: tabela("usuario_disciplinas", ["usuarioId", "disciplinaOfertaId"]),
  turmasTable: tabela("turmas", ["id", "sigla", "cursoId", "deletadoEm"]),
  cursosTable: tabela("cursos", ["id", "nome"]),
  turnosTable: tabela("turnos", ["id", "nome"]),
  servidoresTable: tabela("servidores", ["id", "usuarioId", "deletadoEm"]),
  horariosAulasTable: tabela("horarios", [
    "diaSemana", "horaInicio", "horaFim", "sala", "disciplinaOfertaId", "turmaId", "ano", "semestre", "servidorId",
  ]),
  avisosTable: tabela("avisos", ["id", "titulo", "conteudo", "tipo", "publicoAlvo", "turmaId", "criadoEm", "autorId", "deletadoEm"]),
  ocorrenciasTable: {}, tiposOcorrenciasTable: {}, estudantesTable: {}, matriculasTable: {},
  eq: vi.fn((c: unknown, v: unknown) => `eq(${String(c)},${String(v)})`),
  isNull: vi.fn((c: unknown) => `isNull(${String(c)})`),
  inArray: vi.fn((c: unknown, v: unknown[]) => `inArray(${String(c)},[${v.join(",")}])`),
  and: vi.fn((...c: unknown[]) => `and(${c.filter(Boolean).join(";")})`),
  or: vi.fn((...c: unknown[]) => `or(${c.filter(Boolean).join(";")})`),
  desc: vi.fn((c: unknown) => c),
}));

async function buildApp() {
  const { default: router } = await import("../routes/portal-professor.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/portal-professor", router);
  return app;
}

async function cookie() {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("user-1", ["professor"], "escola-1")}`;
}

const OFERTA = { ofertaId: "oferta-1", disciplinaId: "d1", disciplinaNome: "Química", disciplinaSigla: "QUI", cursoId: "c1", cursoNome: "Curso", turnoId: "t1", turnoNome: "Manhã" };
const SLOT = { dia: 1, horaInicio: "08:00:00", horaFim: "08:50:00", sala: null, disciplinaNome: "Química", disciplinaSigla: "QUI", cursoId: "c1", cursoNome: "Curso", turnoId: "t1", turnoNome: "Manhã", turmaSigla: "1A" };

const filtroHorarios = () => String(filtros.find((f) => f.tabela === "horarios")?.cond);

describe("portal do professor — quadro de horários", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    filtros.length = 0;
    app = await buildApp();
  });

  it("mostra as aulas do próprio professor e as sem professor da sua oferta", async () => {
    mockDb.select
      .mockReturnValueOnce(consulta([OFERTA]))
      .mockReturnValueOnce(consulta([{ id: "srv-1" }]))
      .mockReturnValueOnce(consulta([SLOT]));
    const res = await request(app).get("/api/portal-professor/dashboard").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body.horariosPorCurso[0].agenda[0].aulas).toHaveLength(1);
    const f = filtroHorarios();
    expect(f).toContain("or(eq(horarios.servidorId,srv-1);and(isNull(horarios.servidorId);inArray(horarios.disciplinaOfertaId,[oferta-1])))");
  });

  it("professor com aulas importadas e sem oferta vinculada ainda vê suas aulas", async () => {
    mockDb.select
      .mockReturnValueOnce(consulta([]))
      .mockReturnValueOnce(consulta([{ id: "srv-1" }]))
      .mockReturnValueOnce(consulta([SLOT]));
    const res = await request(app).get("/api/portal-professor/dashboard").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    expect(res.body.horariosDisponiveis).toBe(true);
    expect(filtroHorarios()).toContain("eq(horarios.servidorId,srv-1)");
    expect(filtroHorarios()).not.toContain("inArray(");
  });

  it("usuário sem cadastro de servidor vê só aulas sem professor da sua oferta", async () => {
    mockDb.select
      .mockReturnValueOnce(consulta([OFERTA]))
      .mockReturnValueOnce(consulta([]))
      .mockReturnValueOnce(consulta([SLOT]));
    const res = await request(app).get("/api/portal-professor/dashboard").set("Cookie", await cookie());
    expect(res.status).toBe(200);
    const f = filtroHorarios();
    expect(f).toContain("and(isNull(horarios.servidorId);inArray(horarios.disciplinaOfertaId,[oferta-1]))");
    expect(f).not.toContain("eq(horarios.servidorId");
  });
});
