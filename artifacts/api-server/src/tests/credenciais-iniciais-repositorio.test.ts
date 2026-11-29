/**
 * Repositório Drizzle do envio de credenciais: fila (primeiro acesso, e-mail real), filtros,
 * paginação, troca/restauro de hash e registro de envio. O banco é simulado; a verificação
 * contra Postgres real foi feita à mão (ver skill seshat-credenciais-iniciais).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeQuery } from "./helpers/db-mock.js";

type Q = ReturnType<typeof makeQuery> & { for: () => Q };
const consulta = (rows: unknown[] = []): Q => {
  const q = makeQuery(rows) as Q;
  q.for = () => q; // SELECT ... FOR UPDATE
  return q;
};

const tx = {
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
};

vi.mock("@workspace/db", () => ({
  db: {},
  usuariosTable: { id: "id", nome: "nome", codigoAcesso: "codigoAcesso", emailEncrypted: "emailEncrypted", senhaHash: "senhaHash", escolaId: "escolaId", primeiroAcesso: "primeiroAcesso", deletadoEm: "deletadoEm" },
  usuariosRolesTable: { usuarioId: "usuarioId", roleId: "roleId" },
  rolesTable: { id: "id", nome: "nome" },
  enviosCredenciaisIniciaisTable: { usuarioId: "usuarioId", status: "status", criadoEm: "criadoEm" },
  eq: vi.fn(() => "eq"), and: vi.fn(() => "and"), isNull: vi.fn(() => "isNull"),
  inArray: vi.fn(() => "inArray"), desc: vi.fn(() => "desc"),
}));
vi.mock("../middleware/tenant.js", () => ({
  withTenant: vi.fn(async (_escolaId: string, fn: (t: typeof tx) => unknown) => fn(tx)),
}));
// E-mail "cifrado" nos testes já vem em texto: a decifragem real depende de chaves de ambiente.
vi.mock("../lib/crypto.js", () => ({ descriptografarEmail: (s: string) => s }));

import { criarRepositorioCredenciais } from "../lib/credenciais-iniciais-repositorio";

const U = (n: string, email: string) => ({ id: `id-${n}`, nome: n, codigoAcesso: `COD-${n}`, emailEncrypted: email });
const USUARIOS = [
  U("Ana", "ana@escola.com"),
  U("Bia", "pendente.abc@sem-email.invalid"), // fictício: fora da fila
  U("Caio", "caio@escola.com"),
  U("Dora", "dora@escola.com"),
];
const PERFIS = [
  { usuarioId: "id-Ana", nome: "professor" },
  { usuarioId: "id-Ana", nome: "coordenador" },
  { usuarioId: "id-Caio", nome: "professor" },
  { usuarioId: "id-Dora", nome: "estudante" },
];
const ENVIOS = [ // mais recente primeiro (orderBy desc)
  { usuarioId: "id-Caio", status: "enviado", criadoEm: new Date("2026-11-20T12:00:00Z") },
  { usuarioId: "id-Caio", status: "falhou", criadoEm: new Date("2026-11-19T12:00:00Z") },
  { usuarioId: "id-Dora", status: "falhou", criadoEm: new Date("2026-11-21T12:00:00Z") },
];

/** Ordem das consultas em carregarPendentes: usuários, depois perfis e envios (Promise.all). */
function preparar(usuarios = USUARIOS, perfis = PERFIS, envios = ENVIOS) {
  tx.select.mockReset();
  tx.select
    .mockReturnValueOnce(consulta(usuarios))
    .mockReturnValueOnce(consulta(perfis))
    .mockReturnValueOnce(consulta(envios));
}

const F = { pagina: 1, porPagina: 50 };

describe("listar", () => {
  const repo = criarRepositorioCredenciais();
  beforeEach(() => preparar());

  it("exclui e-mail fictício, junta perfis (únicos e ordenados) e usa o envio mais recente", async () => {
    const r = await repo.listar("esc-1", F);
    expect(r.itens.map((i) => i.nome)).toEqual(["Ana", "Caio", "Dora"]);
    expect(r.total).toBe(3);
    expect(r.perfis).toEqual(["coordenador", "estudante", "professor"]);
    const ana = r.itens[0];
    expect(ana).toMatchObject({ usuarioId: "id-Ana", emailMascarado: "a***@escola.com", codigoAcesso: "COD-Ana", status: "nunca", ultimoEnvioEm: null });
    expect(ana.perfis).toEqual(["professor", "coordenador"]);
    expect(r.itens[1]).toMatchObject({ status: "enviado", ultimoEnvioEm: "2026-11-20T12:00:00.000Z" });
    expect(r.itens[2].status).toBe("falhou");
    expect(JSON.stringify(r)).not.toContain("ana@escola.com"); // e-mail inteiro nunca sai
  });

  it("filtra por perfil, status e busca por nome (sem diferenciar maiúsculas)", async () => {
    expect((await repo.listar("esc-1", { ...F, perfil: "professor" })).itens.map((i) => i.nome)).toEqual(["Ana", "Caio"]);
    preparar();
    expect((await repo.listar("esc-1", { ...F, status: "falhou" })).itens.map((i) => i.nome)).toEqual(["Dora"]);
    preparar();
    expect((await repo.listar("esc-1", { ...F, busca: "  CAI " })).itens.map((i) => i.nome)).toEqual(["Caio"]);
  });

  it("os perfis disponíveis não dependem do filtro aplicado", async () => {
    const r = await repo.listar("esc-1", { ...F, perfil: "estudante" });
    expect(r.itens.map((i) => i.nome)).toEqual(["Dora"]);
    expect(r.perfis).toEqual(["coordenador", "estudante", "professor"]);
  });

  it("ordena os perfis disponíveis em ordem alfabética do português (acentos e maiúsculas)", async () => {
    preparar([U("Ana", "ana@escola.com")], [
      { usuarioId: "id-Ana", nome: "zeladoria" },
      { usuarioId: "id-Ana", nome: "Ótica" },
      { usuarioId: "id-Ana", nome: "apoio" },
    ], []);
    expect((await repo.listar("esc-1", F)).perfis).toEqual(["apoio", "Ótica", "zeladoria"]);
  });

  it("pagina sobre o resultado filtrado e mantém o total", async () => {
    const r = await repo.listar("esc-1", { pagina: 2, porPagina: 2 });
    expect(r.itens.map((i) => i.nome)).toEqual(["Dora"]);
    expect(r.total).toBe(3);
  });

  it("sem pendentes (ou só fictícios) devolve vazio sem consultar perfis/envios", async () => {
    preparar([U("Bia", "pendente.abc@sem-email.invalid")]);
    const r = await repo.listar("esc-1", F);
    expect(r).toEqual({ itens: [], total: 0, perfis: [] });
    expect(tx.select).toHaveBeenCalledTimes(1);
  });
});

describe("buscarAlvos", () => {
  const repo = criarRepositorioCredenciais();
  beforeEach(() => preparar());

  it("devolve e-mail real e respeita o limite, informando o total", async () => {
    const r = await repo.buscarAlvos("esc-1", {}, 2);
    expect(r.alvos).toEqual([
      { usuarioId: "id-Ana", nome: "Ana", email: "ana@escola.com", codigoAcesso: "COD-Ana" },
      { usuarioId: "id-Caio", nome: "Caio", email: "caio@escola.com", codigoAcesso: "COD-Caio" },
    ]);
    expect(r.total).toBe(3);
  });

  it("somenteNaoEnviados pula quem já está 'enviado' (nunca e falhou entram)", async () => {
    const r = await repo.buscarAlvos("esc-1", { perfil: "professor", somenteNaoEnviados: true }, 500);
    expect(r.alvos.map((a) => a.nome)).toEqual(["Ana"]); // Caio já foi enviado
    preparar();
    const todos = await repo.buscarAlvos("esc-1", { somenteNaoEnviados: true }, 500);
    expect(todos.alvos.map((a) => a.nome)).toEqual(["Ana", "Dora"]); // Dora falhou: reenvia
  });

  it("usuarioIds vazio não consulta nada", async () => {
    tx.select.mockReset();
    const r = await repo.buscarAlvos("esc-1", { usuarioIds: [] }, 500);
    expect(r).toEqual({ alvos: [], total: 0 });
    expect(tx.select).not.toHaveBeenCalled();
  });

  it("usuarioIds restringe a consulta ao conjunto informado", async () => {
    const r = await repo.buscarAlvos("esc-1", { usuarioIds: ["id-Ana"] }, 500);
    expect(r.alvos.length).toBeGreaterThan(0);
    const { inArray } = await import("@workspace/db");
    expect(inArray).toHaveBeenCalled();
  });
});

describe("trocarSenhaSePendente", () => {
  const repo = criarRepositorioCredenciais();
  beforeEach(() => { tx.select.mockReset(); tx.update.mockReset(); });

  it("não é pendente (ou outra escola): devolve null e não atualiza", async () => {
    tx.select.mockReturnValueOnce(consulta([]));
    expect(await repo.trocarSenhaSePendente("esc-1", "id-x", "hash-novo")).toBeNull();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("pendente: grava o hash novo, zera bloqueio/tentativas e devolve o hash anterior", async () => {
    tx.select.mockReturnValueOnce(consulta([{ senhaHash: "hash-antigo" }]));
    const set = vi.fn(() => consulta());
    tx.update.mockReturnValueOnce({ set });
    expect(await repo.trocarSenhaSePendente("esc-1", "id-Ana", "hash-novo")).toBe("hash-antigo");
    expect(set).toHaveBeenCalledWith(expect.objectContaining({
      senhaHash: "hash-novo", primeiroAcesso: true, tentativasLoginFalhas: 0, bloqueadoAte: null,
    }));
  });
});

describe("restaurarSenha e registrarEnvio", () => {
  const repo = criarRepositorioCredenciais();
  beforeEach(() => { tx.update.mockReset(); tx.insert.mockReset(); });

  it("restaurarSenha devolve o hash anterior", async () => {
    const set = vi.fn(() => consulta());
    tx.update.mockReturnValueOnce({ set });
    await repo.restaurarSenha("esc-1", "id-Ana", "hash-novo", "hash-antigo");
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ senhaHash: "hash-antigo" }));
  });

  it("registrarEnvio grava só ids, status e código de erro", async () => {
    const values = vi.fn(() => consulta());
    tx.insert.mockReturnValue({ values });
    await repo.registrarEnvio("esc-1", "id-Ana", "adm-1", "falhou", "envio_falhou");
    expect(values).toHaveBeenCalledWith({ escolaId: "esc-1", usuarioId: "id-Ana", enviadoPor: "adm-1", status: "falhou", erroCodigo: "envio_falhou" });
    await repo.registrarEnvio("esc-1", "id-Ana", "adm-1", "enviado");
    expect(values).toHaveBeenLastCalledWith({ escolaId: "esc-1", usuarioId: "id-Ana", enviadoPor: "adm-1", status: "enviado", erroCodigo: null });
  });
});
