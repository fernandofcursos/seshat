// Contrato v1 do JSON gerado pela automação importar_base_dados_alunos_seshat
// (repositório automacao_etsm, design seção 6). Campos desconhecidos são ignorados;
// texto vazio vira null (para nunca sobrescrever com vazio).
import { z } from "zod";

const textoOpcional = z
  .string()
  .nullish()
  .transform((v) => {
    const t = (v ?? "").trim();
    return t === "" ? null : t;
  });

const textoObrigatorio = z.string().trim().min(1);

const listaTexto = z
  .array(z.string())
  .nullish()
  .transform((v) => {
    const l = (v ?? []).map((s) => s.trim()).filter((s) => s !== "");
    return l.length ? l : null;
  });

const turmaSchema = z.object({
  sigla: textoObrigatorio,
  curso: textoOpcional,
  sigla_curso: textoOpcional,
  letra: textoOpcional,
  modulo: textoOpcional,
  periodo: textoOpcional,
  programa: textoOpcional,
  turno: textoOpcional,
});

const responsavelSchema = z.object({
  chave: textoObrigatorio,
  parentesco: textoOpcional,
  nome: textoOpcional,
  cpf: textoOpcional,
  email: textoOpcional,
  telefones: listaTexto,
  legal: z.boolean().nullish().transform((v) => v ?? null),
});

const estudanteSchema = z.object({
  chave: textoObrigatorio,
  nome: textoObrigatorio,
  id_banco_geral: textoOpcional,
  data_nascimento: textoOpcional,
  sexo: textoOpcional,
  cpf: textoOpcional,
  filiacao_1: textoOpcional,
  filiacao_2: textoOpcional,
  email: textoOpcional,
  anee: textoOpcional,
  data_matricula: textoOpcional,
  telefones: listaTexto,
  turmas: z.array(textoObrigatorio).nullish().transform((v) => v ?? []),
  responsaveis: z.array(responsavelSchema).nullish().transform((v) => (v && v.length ? v : null)),
});

export const contratoV1Schema = z.object({
  versao: z.literal(1),
  turmas: z.array(turmaSchema).nullish().transform((v) => v ?? []),
  estudantes: z.array(estudanteSchema),
});

export type ContratoV1 = z.infer<typeof contratoV1Schema>;
export type TurmaJson = z.infer<typeof turmaSchema>;
export type EstudanteJson = z.infer<typeof estudanteSchema>;
export type ResponsavelJson = z.infer<typeof responsavelSchema>;
