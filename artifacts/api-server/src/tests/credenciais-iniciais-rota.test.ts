/**
 * /api/credenciais-iniciais — guards, validação, tenant do token e auditoria sem dado pessoal.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { makeQuery } from "./helpers/db-mock.js";

const mockDb = {
  select: vi.fn(() => makeQuery()),
  insert: vi.fn(() => makeQuery()),
  update: vi.fn(() => makeQuery()),
  delete: vi.fn(() => makeQuery()),
};

vi.mock("@workspace/db", () => ({
  db: mockDb,
  usuariosTable: {}, rolesTable: {}, enviosCredenciaisIniciaisTable: {},
  usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesPermissoesTable: { roleId: "roleId", permissaoId: "permissaoId" },
  rolesPermissoesEscolaTable: { escolaId: "escolaId", roleId: "roleId", permissaoId: "permissaoId", efeito: "efeito" },
  permissoesTable: { id: "id", recurso: "recurso", acao: "acao" },
  isNull: vi.fn(() => "isNull"), eq: vi.fn(() => "eq"), and: vi.fn(() => "and"),
  inArray: vi.fn(() => "inArray"), sql: vi.fn(() => "sql"), desc: vi.fn(() => "desc"),
}));

const registrarAuditoria = vi.fn();
vi.mock("../lib/audit.js", () => ({ registrarAuditoria }));

const RESULTADO = { enviados: 2, ignorados: 1, restantes: 0, falhas: [{ usuarioId: "u3", motivo: "envio_falhou" }] };
const enviarCredenciais = vi.fn(async () => RESULTADO);
vi.mock("../lib/credenciais-iniciais.js", () => ({ enviarCredenciais, LIMITE_ENVIO: 500 }));

const listar = vi.fn(async () => ({ itens: [], total: 0, perfis: ["professor"] }));
vi.mock("../lib/credenciais-iniciais-repositorio.js", () => ({
  criarRepositorioCredenciais: vi.fn(() => ({ listar })),
}));

async function buildApp() {
  const { default: router } = await import("../routes/credenciais-iniciais.js");
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/credenciais-iniciais", router);
  return app;
}

async function cookie(escolaId?: string) {
  const { signToken } = await import("../lib/auth.js");
  return `token=${signToken("admin-1", ["administrador_escola"], escolaId)}`;
}

const PERM = [{ recurso: "credenciais", acao: "enviar" }];
const URL = "/api/credenciais-iniciais";

describe("/api/credenciais-iniciais", () => {
  let app: express.Express;
  beforeEach(async () => {
    vi.clearAllMocks();
    const { limparCachePermissoes } = await import("../lib/permissions.js");
    limparCachePermissoes();
    app = await buildApp();
  });
  const comPerm = () => mockDb.select.mockReturnValueOnce(makeQuery(PERM));

  it("401 sem cookie", async () => {
    expect((await request(app).get(URL)).status).toBe(401);
    expect((await request(app).post(`${URL}/enviar`).send({ perfil: "professor" })).status).toBe(401);
  });

  it("403 sem credenciais:enviar", async () => {
    mockDb.select.mockReturnValueOnce(makeQuery([{ recurso: "import", acao: "execute" }]));
    const res = await request(app).get(URL).set("Cookie", await cookie("escola-1"));
    expect(res.status).toBe(403);
  });

  it("400 sem escola no token", async () => {
    comPerm();
    const res = await request(app).get(URL).set("Cookie", await cookie());
    expect(res.status).toBe(400);
    expect(listar).not.toHaveBeenCalled();
  });

  it("POST sem usuarioIds nem perfil → 400", async () => {
    comPerm();
    const res = await request(app).post(`${URL}/enviar`).set("Cookie", await cookie("escola-1")).send({});
    expect(res.status).toBe(400);
    expect(enviarCredenciais).not.toHaveBeenCalled();
  });

  it("POST com mais de 500 usuarioIds → 400", async () => {
    comPerm();
    const ids = Array.from({ length: 501 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const res = await request(app).post(`${URL}/enviar`).set("Cookie", await cookie("escola-1")).send({ usuarioIds: ids });
    expect(res.status).toBe(400);
  });

  it("POST com perfil acima de 64 caracteres → 400", async () => {
    comPerm();
    const res = await request(app).post(`${URL}/enviar`).set("Cookie", await cookie("escola-1")).send({ perfil: "x".repeat(65) });
    expect(res.status).toBe(400);
  });

  it("POST válido usa escola e admin do token (ignora escolaId do corpo) e audita sem dado pessoal", async () => {
    comPerm();
    const res = await request(app).post(`${URL}/enviar`).set("Cookie", await cookie("escola-1"))
      .send({ perfil: "professor", somenteNaoEnviados: true, escolaId: "escola-outra" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(RESULTADO);

    const [, p] = enviarCredenciais.mock.calls[0] as unknown as [unknown, { escolaId: string; adminId: string; selecao: unknown }];
    expect(p).toEqual({ escolaId: "escola-1", adminId: "admin-1", selecao: { perfil: "professor", somenteNaoEnviados: true } });

    expect(registrarAuditoria).toHaveBeenCalledTimes(1);
    const a = registrarAuditoria.mock.calls[0][0] as Record<string, unknown>;
    expect(a).toMatchObject({
      tabela: "envios_credenciais_iniciais", operacao: "INSERT", usuarioId: "admin-1",
      endpoint: "POST /api/credenciais-iniciais/enviar",
      dadosDepois: { enviados: 2, falhas: 1, ignorados: 1 },
    });
    expect(JSON.stringify(a)).not.toMatch(/senha|@/i);
  });

  it("POST sem pendentes → 200 com zeros", async () => {
    comPerm();
    enviarCredenciais.mockResolvedValueOnce({ enviados: 0, ignorados: 0, restantes: 0, falhas: [] });
    const res = await request(app).post(`${URL}/enviar`).set("Cookie", await cookie("escola-1")).send({ perfil: "estudante" });
    expect(res.status).toBe(200);
    expect(res.body.enviados).toBe(0);
  });

  it("POST aceita usuarioIds (uuid)", async () => {
    comPerm();
    const id = "00000000-0000-4000-8000-000000000001";
    const res = await request(app).post(`${URL}/enviar`).set("Cookie", await cookie("escola-1")).send({ usuarioIds: [id] });
    expect(res.status).toBe(200);
    expect((enviarCredenciais.mock.calls[0] as unknown as [unknown, { selecao: unknown }])[1].selecao).toEqual({ usuarioIds: [id] });
  });

  it("GET repassa filtros e usa a escola do token", async () => {
    comPerm();
    const res = await request(app).get(`${URL}?perfil=professor&status=nunca&busca=ana&pagina=2&porPagina=10`)
      .set("Cookie", await cookie("escola-1"));
    expect(res.status).toBe(200);
    expect(listar).toHaveBeenCalledWith("escola-1", { perfil: "professor", status: "nunca", busca: "ana", pagina: 2, porPagina: 10 });
    expect(res.body).toMatchObject({ itens: [], total: 0, pagina: 2, porPagina: 10, perfis: ["professor"] });
  });

  it("GET com pagina/porPagina inválidos usa 1 e 50; porPagina limitado a 100", async () => {
    comPerm();
    await request(app).get(`${URL}?pagina=0&porPagina=abc`).set("Cookie", await cookie("escola-1"));
    expect(listar).toHaveBeenLastCalledWith("escola-1", { pagina: 1, porPagina: 50 });
    comPerm();
    await request(app).get(`${URL}?pagina=-3&porPagina=9999`).set("Cookie", await cookie("escola-1"));
    expect(listar).toHaveBeenLastCalledWith("escola-1", { pagina: 1, porPagina: 100 });
  });

  it("GET com status inválido ignora o filtro", async () => {
    comPerm();
    await request(app).get(`${URL}?status=qualquer`).set("Cookie", await cookie("escola-1"));
    expect(listar).toHaveBeenLastCalledWith("escola-1", { pagina: 1, porPagina: 50 });
  });
});
