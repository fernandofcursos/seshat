// Contrato v1 do JSON gerado pela automação importar_professores_seshat
// (repositório automacao_etsm, design seção 7). Campos desconhecidos são ignorados;
// texto vazio vira null; listas null viram vazias.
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

const lista = <T extends z.ZodTypeAny>(item: T) => z.array(item).nullish().transform((v) => v ?? []);

const hora = z.string().trim().regex(/^\d{2}:\d{2}$/, "hora no formato HH:MM");
const dia = z.number().int().min(1).max(5);

const servidorSchema = z.object({
  chave: textoObrigatorio,
  nome: textoObrigatorio,
  email: textoOpcional,
  perfis: listaTexto,
  funcoes: listaTexto,
  cursos: listaTexto, // siglas de curso que o coordenador coordena (opcional)
  abas: listaTexto,
  cargas_texto: textoOpcional,
  carga_horaria: z.number().int().nullish().transform((v) => v ?? null),
  grade_completa: z.boolean().nullish().transform((v) => v ?? false),
});

const disciplinaSchema = z.object({ chave: textoObrigatorio, nome: textoObrigatorio });

const vinculoSchema = z.object({
  servidor: textoObrigatorio,
  turma: textoObrigatorio,
  disciplina: textoObrigatorio,
  turno: textoObrigatorio,
  turma_arquivo_emails: textoOpcional,
});

const aulaSchema = z.object({
  servidor: textoObrigatorio,
  turma: textoObrigatorio,
  disciplina: textoObrigatorio,
  dia_semana: dia,
  hora_inicio: hora,
  hora_fim: hora,
  celula: textoOpcional,
});

const jornadaSchema = z.object({
  servidor: textoObrigatorio,
  dia_semana: dia,
  hora_inicio: hora,
  hora_fim: hora.nullish().transform((v) => v ?? null),
  atividade: textoObrigatorio,
  texto: textoOpcional,
});

export const contratoProfessoresV1Schema = z.object({
  versao: z.literal(1),
  ano: z.number().int().min(2000).max(2100),
  semestre: z.union([z.literal(1), z.literal(2)]),
  servidores: z.array(servidorSchema),
  disciplinas: lista(disciplinaSchema),
  vinculos: lista(vinculoSchema),
  aulas: lista(aulaSchema),
  jornada: lista(jornadaSchema),
});

export type ContratoProfessoresV1 = z.infer<typeof contratoProfessoresV1Schema>;
export type ServidorJson = z.infer<typeof servidorSchema>;
export type DisciplinaJson = z.infer<typeof disciplinaSchema>;
export type VinculoJson = z.infer<typeof vinculoSchema>;
export type AulaJson = z.infer<typeof aulaSchema>;
export type JornadaJson = z.infer<typeof jornadaSchema>;
