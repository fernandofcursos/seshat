/**
 * gravarFotoEstudante — gravação compartilhada entre POST /api/estudantes/:id/foto e a troca da própria foto.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeQuery } from "./helpers/db-mock.js";

const gravacoes: { op: string; dados: Record<string, unknown> }[] = [];
const respostas: unknown[][] = [];
function query(op: string) {
  const q = makeQuery(respostas.shift() ?? []) as Record<string, unknown>;
  q.values = (dados: Record<string, unknown>) => { gravacoes.push({ op, dados }); return q; };
  q.set = (dados: Record<string, unknown>) => { gravacoes.push({ op, dados }); return q; };
  return q;
}
const eqMock = vi.fn((...a: unknown[]) => ({ eq: a }));
vi.mock("@workspace/db", () => ({
  db: { select: vi.fn(() => query("select")), insert: vi.fn(() => query("insert")), update: vi.fn(() => query("update")) },
  estudantesTable: { id: "estudantes.id", escolaId: "estudantes.escolaId", usuarioId: "estudantes.usuarioId" },
  eq: (...a: unknown[]) => eqMock(...a), and: vi.fn((...a: unknown[]) => ({ and: a })),
}));
vi.mock("@workspace/db/schema", () => ({ fotosTable: { id: "fotos.id", entidadeTipo: "fotos.entidadeTipo", entidadeId: "fotos.entidadeId" } }));

const FOTO = { dadosCriptografados: Buffer.from("x"), iv: "iv", hash: "h", mimeType: "image/png", tamanhoBytes: 1 };

beforeEach(() => { gravacoes.length = 0; respostas.length = 0; vi.clearAllMocks(); });

describe("gravarFotoEstudante", () => {
  it("faz upsert em fotos como estudante, atualiza estudantes.fotoId e zera as colunas legadas", async () => {
    const { gravarFotoEstudante } = await import("../lib/foto-estudante.js");
    respostas.push([{ id: "e1" }], [{ id: "f1" }], [{ id: "e1", usuarioId: "u1" }]);
    const r = await gravarFotoEstudante("e1", FOTO, "escola-1");
    expect(r).toEqual({ fotoId: "f1", estudante: { id: "e1", usuarioId: "u1" } });
    expect(gravacoes[0]).toMatchObject({ op: "insert", dados: { entidadeTipo: "estudante", entidadeId: "e1", mimeType: "image/png", iv: "iv", hashIntegridade: "h" } });
    expect(gravacoes[1]).toMatchObject({ op: "update", dados: {
      fotoId: "f1", fotoStorageKey: null, fotoIv: null, fotoMimeType: null, fotoTamanhoBytes: null, fotoHashIntegridade: null, fotoDados: null,
    } });
    expect(eqMock).toHaveBeenCalledWith("estudantes.escolaId", "escola-1");
  });

  it("estudante fora da escola → null e nada gravado (nem a linha em fotos)", async () => {
    const { gravarFotoEstudante } = await import("../lib/foto-estudante.js");
    const { db } = await import("@workspace/db");
    respostas.push([]);
    expect(await gravarFotoEstudante("e1", FOTO, "escola-1")).toBeNull();
    expect(gravacoes).toEqual([]);
    expect(db.insert).not.toHaveBeenCalled();
    expect(eqMock).toHaveBeenCalledWith("estudantes.escolaId", "escola-1");
  });

  it("usa o executor recebido (transação) em vez do db", async () => {
    const { gravarFotoEstudante } = await import("../lib/foto-estudante.js");
    const { db } = await import("@workspace/db");
    const tx = { select: vi.fn(() => query("select")), insert: vi.fn(() => query("tx-insert")), update: vi.fn(() => query("tx-update")) };
    respostas.push([{ id: "e1" }], [{ id: "f1" }], [{ id: "e1", usuarioId: null }]);
    await gravarFotoEstudante("e1", FOTO, "escola-1", tx as never);
    expect(gravacoes.map((g) => g.op)).toEqual(["tx-insert", "tx-update"]);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("sem escola não filtra por escola", async () => {
    const { gravarFotoEstudante } = await import("../lib/foto-estudante.js");
    respostas.push([{ id: "e1" }], [{ id: "f1" }], [{ id: "e1", usuarioId: null }]);
    await gravarFotoEstudante("e1", FOTO, undefined);
    expect(eqMock).not.toHaveBeenCalledWith("estudantes.escolaId", expect.anything());
  });
});
