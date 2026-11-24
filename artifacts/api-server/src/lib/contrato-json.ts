// Tipos Zod comuns aos contratos JSON das automações (base de alunos, professores e grade):
// texto vazio vira null, para nunca sobrescrever dados com vazio.
import { z } from "zod";

export const textoOpcional = z
  .string()
  .nullish()
  .transform((v) => {
    const t = (v ?? "").trim();
    return t === "" ? null : t;
  });

export const textoObrigatorio = z.string().trim().min(1);

export const listaTexto = z
  .array(z.string())
  .nullish()
  .transform((v) => {
    const l = (v ?? []).map((s) => s.trim()).filter((s) => s !== "");
    return l.length ? l : null;
  });
