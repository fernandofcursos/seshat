/**
 * POST /api/admin/escolas/:id/admin — cria (ou vincula) o administrador da escola.
 * Regressão: usuarios_roles.escola_id é obrigatório; sem ele a rota dava erro 500 e deixava um usuário órfão.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";

const ESCOLA = "00000000-0000-0000-0000-000000000001";

const filas: { selects: unknown[][]; erroNoPapel: boolean } = { selects: [], erroNoPapel: false };
const inserts: { tabela: string; valores: Record<string, unknown> }[] = [];

function selecao() {
  const rows = filas.selects.shift() ?? [];
  const q: Record<string, unknown> = {};
  q.from = () => q;
  q.where = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(rows).then(res);
  return q;
}

const tx = {
  select: vi.fn(() => selecao()),
  insert: vi.fn((tabela: { __nome: string }) => ({
    values: (valores: Record<string, unknown>) => {
      inserts.push({ tabela: tabela.__nome, valores });
      if (tabela.__nome === "usuarios") return { returning: async () => [{ id: "usuario-novo" }] };
      return {
        onConflictDoNothing: async () => {
          if (filas.erroNoPapel) throw new Error('null value in column "escola_id"');
        },
      };
    },
  })),
};

vi.mock("@workspace/db", () => ({
  db: {},
  escolasTable: { __nome: "escolas", id: "id", nome: "nome" },
  rolesTable: { __nome: "roles", id: "id", nome: "nome" },
  usuariosTable: { __nome: "usuarios", id: "id", emailHash: "emailHash" },
  usuariosRolesTable: { __nome: "usuarios_roles" },
  eq: vi.fn(() => "eq"),
}));
vi.mock("../middleware/tenant.js", () => ({
  withSuperAdmin: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  withTenant: vi.fn(),
}));
vi.mock("../lib/auth.js", () => ({
  requireAuth: (req: { usuarioId?: string }, _res: unknown, next: () => void) => { req.usuarioId = "super-1"; next(); },
}));
vi.mock("../lib/permissions.js", () => ({ requirePermissao: () => (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../lib/token.js", () => ({ cifrarChavePrivada: vi.fn() }));
vi.mock("../lib/crypto.js", () => ({ criptografarEmail: vi.fn((e: string) => `cifrado:${e}`) }));
const enviarEmailBoasVindas = vi.fn(async () => undefined);
vi.mock("../lib/mailer.js", () => ({ enviarEmailBoasVindas }));

async function buildApp() {
  const { default: router } = await import("../routes/admin-escolas.js");
  const app = express();
  app.use(express.json());
  app.use("/api/admin/escolas", router);
  return app;
}

const escola = [{ id: ESCOLA, nome: "Escola Teste" }];
const papel = [{ id: "role-admin-escola" }];

beforeEach(() => {
  filas.selects = [];
  filas.erroNoPapel = false;
  inserts.length = 0;
  enviarEmailBoasVindas.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/admin/escolas/:id/admin", () => {
  it("usuário novo: grava o papel COM escola_id, devolve as credenciais e envia o e-mail", async () => {
    filas.selects = [escola, papel, []];
    const res = await request(await buildApp()).post(`/api/admin/escolas/${ESCOLA}/admin`).send({ email: "admin@escola.edu.br", nome: "Maria" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ usuarioId: "usuario-novo", criado: true });
    expect(res.body.senhaGerada).toHaveLength(10);
    expect(res.body.codigoAcesso).toHaveLength(8);

    const usuario = inserts.find((i) => i.tabela === "usuarios")!;
    expect(usuario.valores).toMatchObject({ escolaId: ESCOLA, primeiroAcesso: true });
    const vinculo = inserts.find((i) => i.tabela === "usuarios_roles")!;
    expect(vinculo.valores).toMatchObject({ usuarioId: "usuario-novo", roleId: "role-admin-escola", escolaId: ESCOLA });
    expect(enviarEmailBoasVindas).toHaveBeenCalledTimes(1);
  });

  it("usuário já existente: só vincula o papel, também com escola_id, sem criar nem enviar e-mail", async () => {
    filas.selects = [escola, papel, [{ id: "usuario-existente" }]];
    const res = await request(await buildApp()).post(`/api/admin/escolas/${ESCOLA}/admin`).send({ email: "admin@escola.edu.br" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ usuarioId: "usuario-existente", criado: false });
    expect(res.body.senhaGerada).toBeUndefined();
    expect(inserts.some((i) => i.tabela === "usuarios")).toBe(false);
    expect(inserts.find((i) => i.tabela === "usuarios_roles")!.valores).toMatchObject({ escolaId: ESCOLA });
    expect(enviarEmailBoasVindas).not.toHaveBeenCalled();
  });

  it("falha ao gravar o papel: responde 500 em JSON, sem expor a senha e sem enviar e-mail", async () => {
    filas.selects = [escola, papel, []];
    filas.erroNoPapel = true;
    const res = await request(await buildApp()).post(`/api/admin/escolas/${ESCOLA}/admin`).send({ email: "admin@escola.edu.br" });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Erro ao criar administrador da escola." });
    expect(enviarEmailBoasVindas).not.toHaveBeenCalled();
  });

  it("usuário e papel são gravados na mesma transação (um único withSuperAdmin para as duas escritas)", async () => {
    filas.selects = [escola, papel, []];
    const { withSuperAdmin } = await import("../middleware/tenant.js");
    (withSuperAdmin as unknown as ReturnType<typeof vi.fn>).mockClear();
    await request(await buildApp()).post(`/api/admin/escolas/${ESCOLA}/admin`).send({ email: "admin@escola.edu.br" });
    // 3 leituras (escola, papel, existentes) + 1 transação com as duas escritas
    expect((withSuperAdmin as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(4);
  });
});
