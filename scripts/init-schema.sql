CREATE TYPE "public"."status_ocorrencia" AS ENUM('ativo', 'inativo');--> statement-breakpoint
CREATE TYPE "public"."operacao_auditoria" AS ENUM('INSERT', 'UPDATE', 'DELETE', 'SELECT', 'SELECT_SENSITIVE');--> statement-breakpoint
CREATE TYPE "public"."base_legal_lgpd" AS ENUM('consentimento', 'obrigacao_legal', 'politicas_publicas', 'pesquisa', 'contrato', 'exercicio_regular', 'protecao_vida', 'tutela_saude', 'interesse_legitimo', 'protecao_credito');--> statement-breakpoint
CREATE TYPE "public"."status_solicitacao_lgpd" AS ENUM('pendente', 'em_analise', 'concluido', 'negado', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."tipo_solicitacao_lgpd" AS ENUM('acesso', 'correcao', 'exclusao', 'portabilidade', 'oposicao', 'anonimizacao', 'revogacao_consentimento');--> statement-breakpoint
CREATE TABLE "fotos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entidade_tipo" varchar(20) NOT NULL,
	"entidade_id" uuid NOT NULL,
	"mime_type" varchar(20) DEFAULT 'image/jpeg' NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"iv" char(24) NOT NULL,
	"hash_integridade" char(64) NOT NULL,
	"dados" "bytea" NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "turnos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "turnos_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "cursos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sigla" varchar(4) NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"modulo_menor" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "cursos_sigla_unique" UNIQUE("sigla"),
	CONSTRAINT "cursos_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "turmas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"sigla" varchar(30) NOT NULL,
	"descricao" text NOT NULL,
	"curso_id" uuid NOT NULL,
	"modulo" varchar(4),
	"ano" integer,
	"semestre" smallint,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "ck_turma_modulo" CHECK ("turmas"."modulo" IN ('I','II','III','IV','V','VI'))
);
--> statement-breakpoint
CREATE TABLE "turma_turnos" (
	"turma_id" uuid NOT NULL,
	"turno_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estudante_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estudante_id" uuid NOT NULL,
	"email" text NOT NULL,
	"tipo" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "estudantes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"nome" text NOT NULL,
	"registro" text NOT NULL,
	"observacao" text,
	"turma_id" uuid NOT NULL,
	"foto_storage_key" varchar(200),
	"foto_iv" char(24),
	"foto_mime_type" varchar(20),
	"foto_tamanho_bytes" integer,
	"foto_hash_integridade" char(64),
	"foto_dados" "bytea",
	"foto_id" uuid,
	"data_nascimento" date,
	"usuario_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "estudantes_registro_unique" UNIQUE("registro"),
	CONSTRAINT "estudantes_usuario_id_unique" UNIQUE("usuario_id")
);
--> statement-breakpoint
CREATE TABLE "estudante_necessidades_especiais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estudante_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"descricao" text,
	"laudo_referencia" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"registrado_por" uuid NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tipos_ocorrencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"descricao" text NOT NULL,
	"status" "status_ocorrencia" DEFAULT 'ativo' NOT NULL,
	"slug" varchar(60),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tipos_ocorrencias_descricao_unique" UNIQUE("descricao")
);
--> statement-breakpoint
CREATE TABLE "ocorrencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"estudante_id" uuid NOT NULL,
	"tipo_ocorrencia_id" uuid NOT NULL,
	"disciplina_id" uuid,
	"turno_id" uuid,
	"registrado_por_id" uuid,
	"data_ocorrencia" date NOT NULL,
	"observacao" varchar(300),
	"ciente_em" timestamp with time zone,
	"ciente_por_id" uuid,
	"notificacao_pais_enviada_em" timestamp with time zone,
	"notificacao_estudante_enviada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "disciplinas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"sigla" varchar(20) NOT NULL,
	"codigo_modulacao" varchar(50) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "disciplinas_nome_unique" UNIQUE("nome"),
	CONSTRAINT "disciplinas_sigla_unique" UNIQUE("sigla")
);
--> statement-breakpoint
CREATE TABLE "disciplina_ofertas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"disciplina_id" uuid NOT NULL,
	"curso_id" uuid NOT NULL,
	"turno_id" uuid NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuario_disciplinas" (
	"usuario_id" uuid NOT NULL,
	"disciplina_oferta_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuario_disciplinas_usuario_id_disciplina_oferta_id_pk" PRIMARY KEY("usuario_id","disciplina_oferta_id")
);
--> statement-breakpoint
CREATE TABLE "matriculas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"usuario_id" uuid NOT NULL,
	"turma_id" uuid NOT NULL,
	"turno_id" uuid,
	"registro" varchar(20) NOT NULL,
	"ano" integer NOT NULL,
	"semestre" smallint NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "ck_semestre" CHECK ("matriculas"."semestre" IN (1, 2))
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"nome" text,
	"data_nascimento" date,
	"email_encrypted" "bytea" NOT NULL,
	"email_hash" char(64) NOT NULL,
	"email_verificado" boolean DEFAULT false NOT NULL,
	"senha_hash" text NOT NULL,
	"codigo_acesso" text NOT NULL,
	"primeiro_acesso" boolean DEFAULT true NOT NULL,
	"tentativas_login_falhas" smallint DEFAULT 0 NOT NULL,
	"bloqueado_ate" timestamp with time zone,
	"ultimo_login_em" timestamp with time zone,
	"foto_id" uuid,
	"foto_storage_key" varchar(200),
	"foto_iv" char(24),
	"foto_mime_type" varchar(20),
	"foto_tamanho_bytes" integer,
	"foto_hash_integridade" char(64),
	"foto_dados" "bytea",
	"recuperacao_token_hash" char(64),
	"recuperacao_expires_at" timestamp with time zone,
	"biometria_facial_descriptor" "bytea",
	"biometria_facial_iv" char(24),
	"biometria_facial_ativada" boolean DEFAULT false NOT NULL,
	"biometria_facial_cadastrada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "usuarios_email_hash_unique" UNIQUE("email_hash"),
	CONSTRAINT "usuarios_codigo_acesso_unique" UNIQUE("codigo_acesso")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "permissoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recurso" text NOT NULL,
	"acao" text NOT NULL,
	"descricao" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles_permissoes" (
	"role_id" uuid NOT NULL,
	"permissao_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_permissoes_role_id_permissao_id_pk" PRIMARY KEY("role_id","permissao_id")
);
--> statement-breakpoint
CREATE TABLE "usuarios_roles" (
	"usuario_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"concedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concedido_por" uuid,
	"expira_em" timestamp with time zone,
	CONSTRAINT "usuarios_roles_usuario_id_role_id_pk" PRIMARY KEY("usuario_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "auditoria_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid,
	"tabela" text NOT NULL,
	"operacao" "operacao_auditoria" NOT NULL,
	"registro_id" uuid,
	"dados_antes" jsonb,
	"dados_depois" jsonb,
	"ip_origem" text,
	"user_agent" text,
	"trace_id" text,
	"span_id" text,
	"servico_origem" text,
	"ambiente" text,
	"versao_app" text,
	"metodo_http" text,
	"endpoint" text,
	"status_http" smallint,
	"duracao_ms" integer,
	"criado_em" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tokens_sessao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" char(64) NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogado" boolean DEFAULT false NOT NULL,
	"ip_origem" text,
	"user_agent" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tokens_sessao_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "consentimentos_lgpd" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"finalidade" text NOT NULL,
	"versao_politica" text NOT NULL,
	"consentido" boolean NOT NULL,
	"ip_origem" text,
	"user_agent" text,
	"base_legal" "base_legal_lgpd" NOT NULL,
	"consentido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"revogado_em" timestamp with time zone,
	"revogado_motivo" text
);
--> statement-breakpoint
CREATE TABLE "solicitacoes_lgpd" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"tipo" "tipo_solicitacao_lgpd" NOT NULL,
	"status" "status_solicitacao_lgpd" DEFAULT 'pendente' NOT NULL,
	"motivo" text,
	"resposta_dpo" text,
	"prazo_legal" timestamp with time zone,
	"concluido_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webauthn_credenciais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" "bytea" NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"device_type" text,
	"backed_up" boolean DEFAULT false,
	"nome_dispositivo" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_uso_em" timestamp with time zone,
	CONSTRAINT "webauthn_credenciais_credential_id_unique" UNIQUE("credential_id")
);
--> statement-breakpoint
CREATE TABLE "textos_padrao_ocorrencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo_ocorrencia_id" uuid NOT NULL,
	"titulo" varchar(200) NOT NULL,
	"corpo" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "coordenador_cursos" (
	"usuario_id" uuid NOT NULL,
	"curso_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coordenador_cursos_usuario_id_curso_id_pk" PRIMARY KEY("usuario_id","curso_id")
);
--> statement-breakpoint
CREATE TABLE "carteiras" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"matricula_id" uuid,
	"tipo" varchar(20) DEFAULT 'carteira' NOT NULL,
	"ano" integer NOT NULL,
	"semestre" smallint NOT NULL,
	"horario_saida" time,
	"status" varchar(20) DEFAULT 'ativa' NOT NULL,
	"token" text NOT NULL,
	"token_hash" varchar(64),
	"lido_em" timestamp with time zone,
	"lido_por_id" uuid,
	"cancelado_em" timestamp with time zone,
	"cancelado_por_id" uuid,
	"revogado_em" timestamp with time zone,
	"revogado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_carteira_semestre" CHECK ("carteiras"."semestre" IN (1, 2)),
	CONSTRAINT "ck_carteira_tipo" CHECK ("carteiras"."tipo" IN ('carteira', 'cartao-semestral')),
	CONSTRAINT "ck_carteira_status" CHECK ("carteiras"."status" IN ('ativa', 'cancelada', 'revogada'))
);
--> statement-breakpoint
CREATE TABLE "responsaveis_estudantes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por_id" uuid,
	CONSTRAINT "uq_responsavel_estudante" UNIQUE("usuario_id","estudante_id")
);
--> statement-breakpoint
CREATE TABLE "cartoes_saida" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estudante_id" uuid NOT NULL,
	"responsavel_id" uuid NOT NULL,
	"data_saida" date NOT NULL,
	"horario_saida" time,
	"motivo" varchar(300),
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"aprovado_por_id" uuid,
	"aprovado_em" timestamp with time zone,
	"observacao_aprovador" varchar(300),
	"token" varchar(400),
	"lido_em" timestamp with time zone,
	"lido_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_cartao_saida_status" CHECK ("cartoes_saida"."status" IN ('pendente', 'aprovado', 'recusado'))
);
--> statement-breakpoint
CREATE TABLE "atestados_medicos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estudante_id" uuid NOT NULL,
	"responsavel_id" uuid NOT NULL,
	"data_inicio" date NOT NULL,
	"data_fim" date,
	"nome_arquivo" varchar(200) NOT NULL,
	"mime_type" varchar(60) DEFAULT 'application/pdf' NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"iv" char(24) NOT NULL,
	"hash_integridade" char(64) NOT NULL,
	"dados" "bytea" NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendario_dias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data" date NOT NULL,
	"categoria" varchar(30) DEFAULT 'letivo' NOT NULL,
	"titulo" varchar(200),
	"descricao" text,
	"cor_override" varchar(7),
	"icone" varchar(10),
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendario_semestres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ano" integer NOT NULL,
	"semestre" smallint NOT NULL,
	"inicio" date NOT NULL,
	"fim" date NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "horarios_aulas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"turma_id" uuid NOT NULL,
	"disciplina_oferta_id" uuid,
	"dia_semana" smallint NOT NULL,
	"hora_inicio" time NOT NULL,
	"hora_fim" time NOT NULL,
	"sala" varchar(50),
	"ano" integer NOT NULL,
	"semestre" smallint NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "avisos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"titulo" varchar(200) NOT NULL,
	"conteudo" text NOT NULL,
	"tipo" varchar(20) DEFAULT 'aviso' NOT NULL,
	"publico_alvo" varchar(30) DEFAULT 'todos' NOT NULL,
	"turma_id" uuid,
	"autor_id" uuid,
	"publicado" boolean DEFAULT false NOT NULL,
	"data_inicio" date,
	"data_fim" date,
	"tipo_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tipos_avisos_informes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" varchar(100) NOT NULL,
	"descricao" text,
	"categoria" varchar(10) NOT NULL,
	"eh_cardapio" boolean DEFAULT false NOT NULL,
	"perfis_destino" text[] DEFAULT '{}' NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "tipos_avisos_informes_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "avisos_anexos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aviso_id" uuid NOT NULL,
	"nome_original" varchar(255) NOT NULL,
	"nome_arquivo" varchar(100) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"tamanho" integer NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "avisos_publicos_alvo" (
	"aviso_id" uuid NOT NULL,
	"perfil" varchar(30) NOT NULL,
	CONSTRAINT "avisos_publicos_alvo_aviso_id_perfil_pk" PRIMARY KEY("aviso_id","perfil")
);
--> statement-breakpoint
CREATE TABLE "requerimento_assinaturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requerimento_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"papel" varchar(20) NOT NULL,
	"metodo" varchar(30) NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"assinado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_origem" varchar(45)
);
--> statement-breakpoint
CREATE TABLE "requerimento_assuntos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo_id" uuid NOT NULL,
	"nome" varchar(200) NOT NULL,
	"descricao" text,
	"slug" varchar(50),
	"requer_motivos" boolean DEFAULT false NOT NULL,
	"requer_data_hora" boolean DEFAULT false NOT NULL,
	"ordem" smallint DEFAULT 0 NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requerimento_tipo_analisadores" (
	"tipo_id" uuid NOT NULL,
	"role_nome" varchar(50) NOT NULL,
	CONSTRAINT "requerimento_tipo_analisadores_tipo_id_role_nome_pk" PRIMARY KEY("tipo_id","role_nome")
);
--> statement-breakpoint
CREATE TABLE "requerimento_tipos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" varchar(100) NOT NULL,
	"ordem" smallint DEFAULT 0 NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requerimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" varchar(20) NOT NULL,
	"estudante_id" uuid NOT NULL,
	"requerente_id" uuid NOT NULL,
	"tipo_requerente" varchar(20) NOT NULL,
	"assunto_id" uuid NOT NULL,
	"matricula_id" uuid,
	"exposicao_motivos" text,
	"data_solicitacao" date,
	"hora_solicitacao" time,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"parecer" text,
	"analisado_por_id" uuid,
	"analisado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requerimentos_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "requerimentos_textos_padrao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo_id" uuid NOT NULL,
	"titulo" varchar(200) NOT NULL,
	"corpo" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "escolas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" varchar(300) NOT NULL,
	"sigla" varchar(20) NOT NULL,
	"inep" varchar(8),
	"cnpj" varchar(14),
	"logradouro" varchar(300),
	"numero" varchar(20),
	"complemento" varchar(100),
	"bairro" varchar(100),
	"cidade" varchar(100) DEFAULT 'Brasília' NOT NULL,
	"uf" char(2) DEFAULT 'DF' NOT NULL,
	"cep" varchar(8),
	"email" varchar(300),
	"telefone" varchar(20),
	"site" varchar(300),
	"plano" varchar(20) DEFAULT 'basico' NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"signing_public_key" text,
	"signing_private_key" text,
	"signing_public_key_anterior" text,
	CONSTRAINT "escolas_sigla_unique" UNIQUE("sigla"),
	CONSTRAINT "escolas_inep_unique" UNIQUE("inep")
);
--> statement-breakpoint
CREATE TABLE "ia_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"hash_query" varchar(64) NOT NULL,
	"resposta" text NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ia_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"documento_id" uuid NOT NULL,
	"conteudo" text NOT NULL,
	"posicao" integer NOT NULL,
	"tokens" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ia_conversas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"titulo" varchar(300),
	"contexto" varchar(50) DEFAULT 'geral' NOT NULL,
	"tokens_totais" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ia_documentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"titulo" varchar(300) NOT NULL,
	"tipo" varchar(50) NOT NULL,
	"fonte" varchar(500),
	"conteudo_raw" text,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"indexado_em" timestamp with time zone,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ia_mensagens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"conversa_id" uuid NOT NULL,
	"papel" varchar(10) NOT NULL,
	"conteudo" text NOT NULL,
	"tokens" integer,
	"modelo" varchar(100),
	"latencia_ms" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eeaa_auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"acao" varchar(50) NOT NULL,
	"usuario_id" uuid NOT NULL,
	"estudante_id" uuid,
	"recurso_id" uuid,
	"ip_origem" varchar(45),
	"user_agent" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eeaa_estudantes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"necessidades" text,
	"cid10" varchar(10),
	"profissional_id" uuid,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "eeaa_evolucoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"meta_id" uuid NOT NULL,
	"profissional_id" uuid,
	"periodo_ref" varchar(7) NOT NULL,
	"observacao" text NOT NULL,
	"percentual" smallint,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eeaa_laudos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_aee_id" uuid NOT NULL,
	"tipo" varchar(50) NOT NULL,
	"titulo" varchar(200) NOT NULL,
	"conteudo_enc" text NOT NULL,
	"chave_ref" varchar(64) NOT NULL,
	"profissional_ext" varchar(200),
	"data_laudo" date,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "eeaa_liberacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_aee_id" uuid NOT NULL,
	"professor_id" uuid NOT NULL,
	"ver_adaptacoes" boolean DEFAULT true NOT NULL,
	"ver_metas" boolean DEFAULT false NOT NULL,
	"ver_resumo_ia" boolean DEFAULT false NOT NULL,
	"concedido_por_id" uuid,
	"concedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"revogado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "eeaa_metas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plano_id" uuid NOT NULL,
	"descricao" text NOT NULL,
	"indicador" text,
	"prazo" date,
	"status" varchar(30) DEFAULT 'nao_iniciada' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eeaa_plano_adaptacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plano_id" uuid NOT NULL,
	"descricao" text NOT NULL,
	"area" varchar(50) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eeaa_plano_assinaturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plano_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"papel" varchar(30) NOT NULL,
	"metodo" varchar(30) NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"assinado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_origem" varchar(45)
);
--> statement-breakpoint
CREATE TABLE "eeaa_planos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_aee_id" uuid NOT NULL,
	"numero" varchar(20) NOT NULL,
	"versao" smallint DEFAULT 1 NOT NULL,
	"status" varchar(30) DEFAULT 'rascunho' NOT NULL,
	"periodo_inicio" date,
	"periodo_fim" date,
	"objetivos_gerais" text,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone,
	CONSTRAINT "eeaa_planos_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "eeaa_sessoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_aee_id" uuid NOT NULL,
	"profissional_id" uuid,
	"data_sessao" date NOT NULL,
	"duracao_min" smallint,
	"local" varchar(100),
	"observacoes" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "soe_acoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"tipo" varchar(15) NOT NULL,
	"titulo" varchar(200) NOT NULL,
	"descricao" text,
	"responsavel_id" uuid NOT NULL,
	"estudante_id" uuid,
	"atendimento_id" uuid,
	"prazo" date,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "soe_atendimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"orientadora_id" uuid NOT NULL,
	"encaminhamento_id" uuid,
	"data_atendimento" date NOT NULL,
	"tipo" varchar(20) NOT NULL,
	"motivo" text NOT NULL,
	"registro_enc" text,
	"chave_ref" varchar(64),
	"status" varchar(30) DEFAULT 'aberto' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "soe_auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"acao" varchar(50) NOT NULL,
	"usuario_id" uuid NOT NULL,
	"estudante_id" uuid,
	"recurso_id" uuid,
	"ip_origem" varchar(45),
	"user_agent" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "soe_encaminhamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"encaminhado_por_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"prioridade" varchar(10) DEFAULT 'normal' NOT NULL,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"observacao_enc" text,
	"chave_ref" varchar(64),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "soe_estudos_de_caso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"data_reuniao" date NOT NULL,
	"participantes" text,
	"deliberacoes" text,
	"proximos_passos" text,
	"status" varchar(15) DEFAULT 'agendado' NOT NULL,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "encaminhamentos_eventos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid,
	"origem_modulo" varchar(30) NOT NULL,
	"destino_modulo" varchar(30) NOT NULL,
	"estudante_id" uuid,
	"referencia_id" uuid,
	"referencia_tipo" varchar(50),
	"mensagem" text,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"criado_por_id" uuid,
	"recebido_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"tipo_demanda" varchar(100),
	"cids" text[],
	"resolucao" text,
	"pai_id" uuid
);
--> statement-breakpoint
CREATE TABLE "sr_atendimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"data_atendimento" date NOT NULL,
	"duracao_min" smallint,
	"tipo" varchar(30) NOT NULL,
	"narrativa" text,
	"registrado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sr_encaminhamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"descricao" text NOT NULL,
	"destinatario_id" uuid,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"prazo" date,
	"resposta" text,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sr_estudantes_enee" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"laudo" varchar(20) NOT NULL,
	"data_laudo" date,
	"instituicao_laudo" varchar(200),
	"observacoes" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"deletado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sr_estudos_caso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"data_realizacao" date NOT NULL,
	"participantes" text,
	"sintese" text NOT NULL,
	"encaminhamentos_resultantes" text,
	"status" varchar(20) DEFAULT 'aberto' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sr_esv" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"nome" varchar(200) NOT NULL,
	"contato" varchar(200),
	"periodo_inicio" date NOT NULL,
	"periodo_fim" date,
	"observacoes" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sr_planos_aee" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escola_id" uuid NOT NULL,
	"estudante_id" uuid NOT NULL,
	"objetivos" text NOT NULL,
	"estrategias" text NOT NULL,
	"avaliacao" text NOT NULL,
	"prazo" date NOT NULL,
	"observacoes" text,
	"status" varchar(20) DEFAULT 'rascunho' NOT NULL,
	"elaborado_por_id" uuid,
	"ano" integer NOT NULL,
	"semestre" smallint NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_categorias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" varchar(100) NOT NULL,
	"descricao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "almoxarifado_categorias_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_emprestimos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"solicitacao_item_id" uuid NOT NULL,
	"data_prazo_devolucao" date NOT NULL,
	"data_retirada" timestamp with time zone,
	"data_devolucao" timestamp with time zone,
	"status" varchar(20) DEFAULT 'pendente' NOT NULL,
	"registrado_por_id" uuid,
	"observacao" text,
	"notificacao_atraso_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_fornecedores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" varchar(150) NOT NULL,
	"cnpj" varchar(14),
	"contato" varchar(100),
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"categoria_id" uuid,
	"nome" varchar(150) NOT NULL,
	"descricao" text,
	"unidade_medida" varchar(20) NOT NULL,
	"tipo" varchar(20) NOT NULL,
	"prazo_padrao_dias" integer,
	"estoque_minimo" numeric(10, 2) DEFAULT '0' NOT NULL,
	"ponto_reposicao" numeric(10, 2) DEFAULT '0' NOT NULL,
	"controla_lote" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_movimentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"tipo" varchar(20) NOT NULL,
	"quantidade" numeric(10, 2) NOT NULL,
	"motivo" varchar(60) NOT NULL,
	"referencia_tipo" varchar(30),
	"referencia_id" uuid,
	"lote" varchar(60),
	"validade" date,
	"fornecedor_id" uuid,
	"estorno_de_id" uuid,
	"idempotencia_key" varchar(100),
	"registrado_por_id" uuid NOT NULL,
	"observacao" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "almoxarifado_movimentos_idempotencia_key_unique" UNIQUE("idempotencia_key")
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_reservas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"solicitacao_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantidade" numeric(10, 2) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_saldos" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"quantidade_fisica" numeric(10, 2) DEFAULT '0' NOT NULL,
	"quantidade_reservada" numeric(10, 2) DEFAULT '0' NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_solicitacao_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"solicitacao_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantidade_solicitada" numeric(10, 2) NOT NULL,
	"quantidade_aprovada" numeric(10, 2),
	"observacao_item" text
);
--> statement-breakpoint
CREATE TABLE "almoxarifado_solicitacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"solicitante_id" uuid NOT NULL,
	"status" varchar(30) DEFAULT 'rascunho' NOT NULL,
	"observacao" text,
	"parecer" text,
	"aprovado_por_id" uuid,
	"aprovado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_curso_id_cursos_id_fk" FOREIGN KEY ("curso_id") REFERENCES "public"."cursos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turma_turnos" ADD CONSTRAINT "turma_turnos_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turma_turnos" ADD CONSTRAINT "turma_turnos_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudante_emails" ADD CONSTRAINT "estudante_emails_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudantes" ADD CONSTRAINT "estudantes_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudantes" ADD CONSTRAINT "estudantes_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudantes" ADD CONSTRAINT "estudantes_foto_id_fotos_id_fk" FOREIGN KEY ("foto_id") REFERENCES "public"."fotos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudantes" ADD CONSTRAINT "estudantes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudante_necessidades_especiais" ADD CONSTRAINT "estudante_necessidades_especiais_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudante_necessidades_especiais" ADD CONSTRAINT "estudante_necessidades_especiais_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_tipo_ocorrencia_id_tipos_ocorrencias_id_fk" FOREIGN KEY ("tipo_ocorrencia_id") REFERENCES "public"."tipos_ocorrencias"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_disciplina_id_disciplinas_id_fk" FOREIGN KEY ("disciplina_id") REFERENCES "public"."disciplinas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_registrado_por_id_usuarios_id_fk" FOREIGN KEY ("registrado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocorrencias" ADD CONSTRAINT "ocorrencias_ciente_por_id_usuarios_id_fk" FOREIGN KEY ("ciente_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disciplina_ofertas" ADD CONSTRAINT "disciplina_ofertas_disciplina_id_disciplinas_id_fk" FOREIGN KEY ("disciplina_id") REFERENCES "public"."disciplinas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disciplina_ofertas" ADD CONSTRAINT "disciplina_ofertas_curso_id_cursos_id_fk" FOREIGN KEY ("curso_id") REFERENCES "public"."cursos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disciplina_ofertas" ADD CONSTRAINT "disciplina_ofertas_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario_disciplinas" ADD CONSTRAINT "usuario_disciplinas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario_disciplinas" ADD CONSTRAINT "usuario_disciplinas_disciplina_oferta_id_disciplina_ofertas_id_fk" FOREIGN KEY ("disciplina_oferta_id") REFERENCES "public"."disciplina_ofertas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_turno_id_turnos_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_foto_id_fotos_id_fk" FOREIGN KEY ("foto_id") REFERENCES "public"."fotos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles_permissoes" ADD CONSTRAINT "roles_permissoes_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles_permissoes" ADD CONSTRAINT "roles_permissoes_permissao_id_permissoes_id_fk" FOREIGN KEY ("permissao_id") REFERENCES "public"."permissoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_roles" ADD CONSTRAINT "usuarios_roles_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_roles" ADD CONSTRAINT "usuarios_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tokens_sessao" ADD CONSTRAINT "tokens_sessao_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimentos_lgpd" ADD CONSTRAINT "consentimentos_lgpd_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitacoes_lgpd" ADD CONSTRAINT "solicitacoes_lgpd_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webauthn_credenciais" ADD CONSTRAINT "webauthn_credenciais_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "textos_padrao_ocorrencias" ADD CONSTRAINT "textos_padrao_ocorrencias_tipo_ocorrencia_id_tipos_ocorrencias_id_fk" FOREIGN KEY ("tipo_ocorrencia_id") REFERENCES "public"."tipos_ocorrencias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coordenador_cursos" ADD CONSTRAINT "coordenador_cursos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coordenador_cursos" ADD CONSTRAINT "coordenador_cursos_curso_id_cursos_id_fk" FOREIGN KEY ("curso_id") REFERENCES "public"."cursos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carteiras" ADD CONSTRAINT "carteiras_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carteiras" ADD CONSTRAINT "carteiras_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carteiras" ADD CONSTRAINT "carteiras_lido_por_id_usuarios_id_fk" FOREIGN KEY ("lido_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carteiras" ADD CONSTRAINT "carteiras_cancelado_por_id_usuarios_id_fk" FOREIGN KEY ("cancelado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carteiras" ADD CONSTRAINT "carteiras_revogado_por_id_usuarios_id_fk" FOREIGN KEY ("revogado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "responsaveis_estudantes" ADD CONSTRAINT "responsaveis_estudantes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "responsaveis_estudantes" ADD CONSTRAINT "responsaveis_estudantes_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "responsaveis_estudantes" ADD CONSTRAINT "responsaveis_estudantes_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cartoes_saida" ADD CONSTRAINT "cartoes_saida_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cartoes_saida" ADD CONSTRAINT "cartoes_saida_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cartoes_saida" ADD CONSTRAINT "cartoes_saida_aprovado_por_id_usuarios_id_fk" FOREIGN KEY ("aprovado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cartoes_saida" ADD CONSTRAINT "cartoes_saida_lido_por_id_usuarios_id_fk" FOREIGN KEY ("lido_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atestados_medicos" ADD CONSTRAINT "atestados_medicos_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atestados_medicos" ADD CONSTRAINT "atestados_medicos_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendario_dias" ADD CONSTRAINT "calendario_dias_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horarios_aulas" ADD CONSTRAINT "horarios_aulas_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horarios_aulas" ADD CONSTRAINT "horarios_aulas_disciplina_oferta_id_disciplina_ofertas_id_fk" FOREIGN KEY ("disciplina_oferta_id") REFERENCES "public"."disciplina_ofertas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos" ADD CONSTRAINT "avisos_tipo_id_tipos_avisos_informes_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."tipos_avisos_informes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_anexos" ADD CONSTRAINT "avisos_anexos_aviso_id_avisos_id_fk" FOREIGN KEY ("aviso_id") REFERENCES "public"."avisos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avisos_publicos_alvo" ADD CONSTRAINT "avisos_publicos_alvo_aviso_id_avisos_id_fk" FOREIGN KEY ("aviso_id") REFERENCES "public"."avisos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimento_assinaturas" ADD CONSTRAINT "requerimento_assinaturas_requerimento_id_requerimentos_id_fk" FOREIGN KEY ("requerimento_id") REFERENCES "public"."requerimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimento_assinaturas" ADD CONSTRAINT "requerimento_assinaturas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimento_assuntos" ADD CONSTRAINT "requerimento_assuntos_tipo_id_requerimento_tipos_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."requerimento_tipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimento_tipo_analisadores" ADD CONSTRAINT "requerimento_tipo_analisadores_tipo_id_requerimento_tipos_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."requerimento_tipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimentos" ADD CONSTRAINT "requerimentos_estudante_id_estudantes_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."estudantes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimentos" ADD CONSTRAINT "requerimentos_requerente_id_usuarios_id_fk" FOREIGN KEY ("requerente_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimentos" ADD CONSTRAINT "requerimentos_assunto_id_requerimento_assuntos_id_fk" FOREIGN KEY ("assunto_id") REFERENCES "public"."requerimento_assuntos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimentos" ADD CONSTRAINT "requerimentos_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimentos" ADD CONSTRAINT "requerimentos_analisado_por_id_usuarios_id_fk" FOREIGN KEY ("analisado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requerimentos_textos_padrao" ADD CONSTRAINT "requerimentos_textos_padrao_tipo_id_requerimento_tipos_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."requerimento_tipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_cache" ADD CONSTRAINT "ia_cache_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_chunks" ADD CONSTRAINT "ia_chunks_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_chunks" ADD CONSTRAINT "ia_chunks_documento_id_ia_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."ia_documentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_conversas" ADD CONSTRAINT "ia_conversas_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_conversas" ADD CONSTRAINT "ia_conversas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_documentos" ADD CONSTRAINT "ia_documentos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_documentos" ADD CONSTRAINT "ia_documentos_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_mensagens" ADD CONSTRAINT "ia_mensagens_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_mensagens" ADD CONSTRAINT "ia_mensagens_conversa_id_ia_conversas_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."ia_conversas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_auditoria" ADD CONSTRAINT "eeaa_auditoria_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_estudantes" ADD CONSTRAINT "eeaa_estudantes_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_estudantes" ADD CONSTRAINT "eeaa_estudantes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_estudantes" ADD CONSTRAINT "eeaa_estudantes_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_evolucoes" ADD CONSTRAINT "eeaa_evolucoes_meta_id_eeaa_metas_id_fk" FOREIGN KEY ("meta_id") REFERENCES "public"."eeaa_metas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_evolucoes" ADD CONSTRAINT "eeaa_evolucoes_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_laudos" ADD CONSTRAINT "eeaa_laudos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_laudos" ADD CONSTRAINT "eeaa_laudos_estudante_aee_id_eeaa_estudantes_id_fk" FOREIGN KEY ("estudante_aee_id") REFERENCES "public"."eeaa_estudantes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_laudos" ADD CONSTRAINT "eeaa_laudos_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_liberacoes" ADD CONSTRAINT "eeaa_liberacoes_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_liberacoes" ADD CONSTRAINT "eeaa_liberacoes_estudante_aee_id_eeaa_estudantes_id_fk" FOREIGN KEY ("estudante_aee_id") REFERENCES "public"."eeaa_estudantes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_liberacoes" ADD CONSTRAINT "eeaa_liberacoes_professor_id_usuarios_id_fk" FOREIGN KEY ("professor_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_liberacoes" ADD CONSTRAINT "eeaa_liberacoes_concedido_por_id_usuarios_id_fk" FOREIGN KEY ("concedido_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_metas" ADD CONSTRAINT "eeaa_metas_plano_id_eeaa_planos_id_fk" FOREIGN KEY ("plano_id") REFERENCES "public"."eeaa_planos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_plano_adaptacoes" ADD CONSTRAINT "eeaa_plano_adaptacoes_plano_id_eeaa_planos_id_fk" FOREIGN KEY ("plano_id") REFERENCES "public"."eeaa_planos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_plano_assinaturas" ADD CONSTRAINT "eeaa_plano_assinaturas_plano_id_eeaa_planos_id_fk" FOREIGN KEY ("plano_id") REFERENCES "public"."eeaa_planos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_plano_assinaturas" ADD CONSTRAINT "eeaa_plano_assinaturas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_planos" ADD CONSTRAINT "eeaa_planos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_planos" ADD CONSTRAINT "eeaa_planos_estudante_aee_id_eeaa_estudantes_id_fk" FOREIGN KEY ("estudante_aee_id") REFERENCES "public"."eeaa_estudantes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_planos" ADD CONSTRAINT "eeaa_planos_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_sessoes" ADD CONSTRAINT "eeaa_sessoes_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_sessoes" ADD CONSTRAINT "eeaa_sessoes_estudante_aee_id_eeaa_estudantes_id_fk" FOREIGN KEY ("estudante_aee_id") REFERENCES "public"."eeaa_estudantes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eeaa_sessoes" ADD CONSTRAINT "eeaa_sessoes_profissional_id_usuarios_id_fk" FOREIGN KEY ("profissional_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_acoes" ADD CONSTRAINT "soe_acoes_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_acoes" ADD CONSTRAINT "soe_acoes_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_acoes" ADD CONSTRAINT "soe_acoes_estudante_id_usuarios_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_acoes" ADD CONSTRAINT "soe_acoes_atendimento_id_soe_atendimentos_id_fk" FOREIGN KEY ("atendimento_id") REFERENCES "public"."soe_atendimentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_acoes" ADD CONSTRAINT "soe_acoes_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_atendimentos" ADD CONSTRAINT "soe_atendimentos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_atendimentos" ADD CONSTRAINT "soe_atendimentos_estudante_id_usuarios_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_atendimentos" ADD CONSTRAINT "soe_atendimentos_orientadora_id_usuarios_id_fk" FOREIGN KEY ("orientadora_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_auditoria" ADD CONSTRAINT "soe_auditoria_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_encaminhamentos" ADD CONSTRAINT "soe_encaminhamentos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_encaminhamentos" ADD CONSTRAINT "soe_encaminhamentos_estudante_id_usuarios_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_encaminhamentos" ADD CONSTRAINT "soe_encaminhamentos_encaminhado_por_id_usuarios_id_fk" FOREIGN KEY ("encaminhado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_estudos_de_caso" ADD CONSTRAINT "soe_estudos_de_caso_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_estudos_de_caso" ADD CONSTRAINT "soe_estudos_de_caso_estudante_id_usuarios_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soe_estudos_de_caso" ADD CONSTRAINT "soe_estudos_de_caso_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encaminhamentos_eventos" ADD CONSTRAINT "encaminhamentos_eventos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encaminhamentos_eventos" ADD CONSTRAINT "encaminhamentos_eventos_estudante_id_usuarios_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encaminhamentos_eventos" ADD CONSTRAINT "encaminhamentos_eventos_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encaminhamentos_eventos" ADD CONSTRAINT "encaminhamentos_eventos_recebido_por_id_usuarios_id_fk" FOREIGN KEY ("recebido_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encaminhamentos_eventos" ADD CONSTRAINT "encaminhamentos_eventos_pai_id_encaminhamentos_eventos_id_fk" FOREIGN KEY ("pai_id") REFERENCES "public"."encaminhamentos_eventos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_atendimentos" ADD CONSTRAINT "sr_atendimentos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_atendimentos" ADD CONSTRAINT "sr_atendimentos_estudante_id_sr_estudantes_enee_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."sr_estudantes_enee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_atendimentos" ADD CONSTRAINT "sr_atendimentos_registrado_por_id_usuarios_id_fk" FOREIGN KEY ("registrado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_encaminhamentos" ADD CONSTRAINT "sr_encaminhamentos_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_encaminhamentos" ADD CONSTRAINT "sr_encaminhamentos_estudante_id_sr_estudantes_enee_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."sr_estudantes_enee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_encaminhamentos" ADD CONSTRAINT "sr_encaminhamentos_destinatario_id_usuarios_id_fk" FOREIGN KEY ("destinatario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_encaminhamentos" ADD CONSTRAINT "sr_encaminhamentos_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_estudantes_enee" ADD CONSTRAINT "sr_estudantes_enee_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_estudantes_enee" ADD CONSTRAINT "sr_estudantes_enee_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_estudos_caso" ADD CONSTRAINT "sr_estudos_caso_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_estudos_caso" ADD CONSTRAINT "sr_estudos_caso_estudante_id_sr_estudantes_enee_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."sr_estudantes_enee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_esv" ADD CONSTRAINT "sr_esv_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_esv" ADD CONSTRAINT "sr_esv_estudante_id_sr_estudantes_enee_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."sr_estudantes_enee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_planos_aee" ADD CONSTRAINT "sr_planos_aee_escola_id_escolas_id_fk" FOREIGN KEY ("escola_id") REFERENCES "public"."escolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_planos_aee" ADD CONSTRAINT "sr_planos_aee_estudante_id_sr_estudantes_enee_id_fk" FOREIGN KEY ("estudante_id") REFERENCES "public"."sr_estudantes_enee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_planos_aee" ADD CONSTRAINT "sr_planos_aee_elaborado_por_id_usuarios_id_fk" FOREIGN KEY ("elaborado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_emprestimos" ADD CONSTRAINT "almoxarifado_emprestimos_solicitacao_item_id_almoxarifado_solicitacao_itens_id_fk" FOREIGN KEY ("solicitacao_item_id") REFERENCES "public"."almoxarifado_solicitacao_itens"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_emprestimos" ADD CONSTRAINT "almoxarifado_emprestimos_registrado_por_id_usuarios_id_fk" FOREIGN KEY ("registrado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_itens" ADD CONSTRAINT "almoxarifado_itens_categoria_id_almoxarifado_categorias_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."almoxarifado_categorias"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_movimentos" ADD CONSTRAINT "almoxarifado_movimentos_item_id_almoxarifado_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."almoxarifado_itens"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_movimentos" ADD CONSTRAINT "almoxarifado_movimentos_fornecedor_id_almoxarifado_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."almoxarifado_fornecedores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_movimentos" ADD CONSTRAINT "almoxarifado_movimentos_estorno_de_id_almoxarifado_movimentos_id_fk" FOREIGN KEY ("estorno_de_id") REFERENCES "public"."almoxarifado_movimentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_movimentos" ADD CONSTRAINT "almoxarifado_movimentos_registrado_por_id_usuarios_id_fk" FOREIGN KEY ("registrado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_reservas" ADD CONSTRAINT "almoxarifado_reservas_solicitacao_id_almoxarifado_solicitacoes_id_fk" FOREIGN KEY ("solicitacao_id") REFERENCES "public"."almoxarifado_solicitacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_reservas" ADD CONSTRAINT "almoxarifado_reservas_item_id_almoxarifado_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."almoxarifado_itens"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_saldos" ADD CONSTRAINT "almoxarifado_saldos_item_id_almoxarifado_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."almoxarifado_itens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_solicitacao_itens" ADD CONSTRAINT "almoxarifado_solicitacao_itens_solicitacao_id_almoxarifado_solicitacoes_id_fk" FOREIGN KEY ("solicitacao_id") REFERENCES "public"."almoxarifado_solicitacoes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_solicitacao_itens" ADD CONSTRAINT "almoxarifado_solicitacao_itens_item_id_almoxarifado_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."almoxarifado_itens"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_solicitacoes" ADD CONSTRAINT "almoxarifado_solicitacoes_solicitante_id_usuarios_id_fk" FOREIGN KEY ("solicitante_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "almoxarifado_solicitacoes" ADD CONSTRAINT "almoxarifado_solicitacoes_aprovado_por_id_usuarios_id_fk" FOREIGN KEY ("aprovado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fotos_entidade" ON "fotos" USING btree ("entidade_tipo","entidade_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_turmas_sigla_curso" ON "turmas" USING btree ("sigla","curso_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_turma_turno" ON "turma_turnos" USING btree ("turma_id","turno_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_disciplina_oferta" ON "disciplina_ofertas" USING btree ("disciplina_id","curso_id","turno_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_matricula_usuario_turma" ON "matriculas" USING btree ("usuario_id","turma_id") WHERE "matriculas"."deletado_em" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_permissoes_recurso_acao" ON "permissoes" USING btree ("recurso","acao");--> statement-breakpoint
CREATE INDEX "idx_calendario_dias_data" ON "calendario_dias" USING btree ("data");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_calendario_ano_semestre" ON "calendario_semestres" USING btree ("ano","semestre");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_slot_turma" ON "horarios_aulas" USING btree ("turma_id","dia_semana","hora_inicio","ano","semestre");--> statement-breakpoint
CREATE INDEX "idx_horarios_turma" ON "horarios_aulas" USING btree ("turma_id","ano","semestre");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assinatura_req_usuario_papel" ON "requerimento_assinaturas" USING btree ("requerimento_id","usuario_id","papel");--> statement-breakpoint
CREATE INDEX "idx_assinaturas_requerimento" ON "requerimento_assinaturas" USING btree ("requerimento_id");--> statement-breakpoint
CREATE INDEX "idx_req_assuntos_tipo" ON "requerimento_assuntos" USING btree ("tipo_id");--> statement-breakpoint
CREATE INDEX "idx_requerimentos_estudante" ON "requerimentos" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_requerimentos_requerente" ON "requerimentos" USING btree ("requerente_id");--> statement-breakpoint
CREATE INDEX "idx_requerimentos_status" ON "requerimentos" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_eeaa_auditoria_usuario" ON "eeaa_auditoria" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_auditoria_estudante" ON "eeaa_auditoria" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_auditoria_criado" ON "eeaa_auditoria" USING btree ("criado_em");--> statement-breakpoint
CREATE INDEX "idx_eeaa_estudantes_escola" ON "eeaa_estudantes" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_estudantes_usuario" ON "eeaa_estudantes" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_laudos_estudante" ON "eeaa_laudos" USING btree ("estudante_aee_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_liberacoes_estudante" ON "eeaa_liberacoes" USING btree ("estudante_aee_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_liberacoes_professor" ON "eeaa_liberacoes" USING btree ("professor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_eeaa_assinatura" ON "eeaa_plano_assinaturas" USING btree ("plano_id","usuario_id","papel");--> statement-breakpoint
CREATE INDEX "idx_eeaa_planos_estudante" ON "eeaa_planos" USING btree ("estudante_aee_id");--> statement-breakpoint
CREATE INDEX "idx_eeaa_sessoes_estudante" ON "eeaa_sessoes" USING btree ("estudante_aee_id");--> statement-breakpoint
CREATE INDEX "idx_soe_acoes_escola" ON "soe_acoes" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_soe_acoes_responsavel" ON "soe_acoes" USING btree ("responsavel_id");--> statement-breakpoint
CREATE INDEX "idx_soe_acoes_estudante" ON "soe_acoes" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_soe_atendimentos_escola" ON "soe_atendimentos" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_soe_atendimentos_estudante" ON "soe_atendimentos" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_soe_auditoria_usuario" ON "soe_auditoria" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "idx_soe_auditoria_estudante" ON "soe_auditoria" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_soe_auditoria_criado" ON "soe_auditoria" USING btree ("criado_em");--> statement-breakpoint
CREATE INDEX "idx_soe_encaminhamentos_escola" ON "soe_encaminhamentos" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_soe_encaminhamentos_estudante" ON "soe_encaminhamentos" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_soe_encaminhamentos_por" ON "soe_encaminhamentos" USING btree ("encaminhado_por_id");--> statement-breakpoint
CREATE INDEX "idx_soe_estudos_escola" ON "soe_estudos_de_caso" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_soe_estudos_estudante" ON "soe_estudos_de_caso" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_enc_eventos_escola" ON "encaminhamentos_eventos" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_enc_eventos_destino" ON "encaminhamentos_eventos" USING btree ("destino_modulo","status");--> statement-breakpoint
CREATE INDEX "idx_enc_eventos_pai" ON "encaminhamentos_eventos" USING btree ("pai_id");--> statement-breakpoint
CREATE INDEX "idx_sr_atendimentos_escola" ON "sr_atendimentos" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_sr_atendimentos_estudante" ON "sr_atendimentos" USING btree ("estudante_id");--> statement-breakpoint
CREATE INDEX "idx_sr_encaminhamentos_escola" ON "sr_encaminhamentos" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_sr_enee_escola" ON "sr_estudantes_enee" USING btree ("escola_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sr_enee_usuario_escola" ON "sr_estudantes_enee" USING btree ("escola_id","usuario_id") WHERE "sr_estudantes_enee"."deletado_em" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_sr_estudos_caso_escola" ON "sr_estudos_caso" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_sr_esv_escola" ON "sr_esv" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_sr_planos_escola" ON "sr_planos_aee" USING btree ("escola_id");--> statement-breakpoint
CREATE INDEX "idx_sr_planos_estudante" ON "sr_planos_aee" USING btree ("estudante_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_reserva_solicitacao_item" ON "almoxarifado_reservas" USING btree ("solicitacao_id","item_id");