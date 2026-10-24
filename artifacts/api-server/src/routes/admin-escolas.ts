import { Router } from "express";
import { z } from "zod";
import { createHash, randomBytes, createCipheriv } from "crypto";
import bcrypt from "bcryptjs";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import { db, escolasTable, rolesTable, usuariosTable, usuariosRolesTable, eq } from "@workspace/db";
import { withSuperAdmin, withTenant } from "../middleware/tenant.js";
import { cifrarChavePrivada } from "../lib/token.js";
import { enviarEmailBoasVindas } from "../lib/mailer.js";

function encryptEmail(email: string, secret: string): string {
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(16);
  const c = createCipheriv("aes-256-cbc", key, iv);
  return iv.toString("hex") + ":" + Buffer.concat([c.update(email, "utf8"), c.final()]).toString("hex");
}

const router = Router();
router.use(requireAuth, requirePermissao("admin-escolas:manage"));

const escolaSchema = z.object({
  nome: z.string().min(2).max(300),
  sigla: z.string().min(1).max(20),
  inep: z.string().length(8).optional().or(z.literal("")).transform((v) => v || undefined),
  cnpj: z.string().length(14).optional().or(z.literal("")).transform((v) => v || undefined),
  cidade: z.string().max(100).optional().or(z.literal("")).transform((v) => v || undefined),
  uf: z.string().length(2).optional().or(z.literal("")).transform((v) => v || undefined),
  email: z.string().email().optional().or(z.literal("")).transform((v) => v || undefined),
  telefone: z.string().max(20).optional().or(z.literal("")).transform((v) => v || undefined),
  plano: z.enum(["basico", "pro", "enterprise"]).optional(),
  config: z.record(z.unknown()).optional(),
});

// GET /api/admin/escolas
router.get("/", async (_req, res) => {
  try {
    const escolas = await withSuperAdmin(async (tx) =>
      tx.select().from(escolasTable).orderBy(escolasTable.nome)
    );
    res.json(escolas);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar escolas" });
  }
});

// POST /api/admin/escolas
router.post("/", async (req, res) => {
  const parsed = escolaSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", issues: parsed.error.issues });

  try {
    const [escola] = await withSuperAdmin(async (tx) =>
      tx.insert(escolasTable).values(parsed.data).returning()
    );
    res.status(201).json(escola);
  } catch (err) {
    res.status(500).json({ error: "Erro ao criar escola" });
  }
});

// GET /api/admin/escolas/:id
router.get("/:id", async (req, res) => {
  try {
    const [escola] = await withSuperAdmin(async (tx) =>
      tx.select().from(escolasTable).where(eq(escolasTable.id, req.params.id))
    );
    if (!escola) return res.status(404).json({ error: "Escola não encontrada" });
    res.json(escola);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar escola" });
  }
});

// PUT /api/admin/escolas/:id
router.put("/:id", async (req, res) => {
  const parsed = escolaSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", issues: parsed.error.issues });

  try {
    const [escola] = await withSuperAdmin(async (tx) =>
      tx.update(escolasTable)
        .set({ ...parsed.data, atualizadoEm: new Date() })
        .where(eq(escolasTable.id, req.params.id))
        .returning()
    );
    if (!escola) return res.status(404).json({ error: "Escola não encontrada" });
    res.json(escola);
  } catch (err) {
    res.status(500).json({ error: "Erro ao atualizar escola" });
  }
});

// DELETE /api/admin/escolas/:id — desativa (soft delete via ativo=false)
router.delete("/:id", async (req, res) => {
  try {
    const result = await withSuperAdmin(async (tx) =>
      tx.update(escolasTable)
        .set({ ativo: false, atualizadoEm: new Date() })
        .where(eq(escolasTable.id, req.params.id))
        .returning({ id: escolasTable.id })
    );
    if (!result || result.length === 0) return res.status(404).json({ error: "Escola não encontrada" });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao desativar escola" });
  }
});

// POST /api/admin/escolas/:id/gerar-chave — gera par Ed25519 para a escola
// Na rotação, preserva a chave pública anterior para grace period
router.post("/:id/gerar-chave", async (req, res) => {
  const [escola] = await db.select({
    id: escolasTable.id,
    signingPublicKey: escolasTable.signingPublicKey,
  }).from(escolasTable)
    .where(eq(escolasTable.id, req.params.id))
    .limit(1);

  if (!escola) return res.status(404).json({ erro: "Escola não encontrada." });

  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: "Ed25519" }, true, ["sign", "verify"],
  ) as CryptoKeyPair;

  const pubRaw   = Buffer.from(await crypto.subtle.exportKey("raw", publicKey)).toString("base64");
  const privRaw  = Buffer.from(await crypto.subtle.exportKey("pkcs8", privateKey)).toString("base64");
  const privCifrada = cifrarChavePrivada(privRaw, process.env.SESSION_SECRET!);

  await db.update(escolasTable).set({
    signingPublicKeyAnterior: escola.signingPublicKey ?? null,
    signingPublicKey:         pubRaw,
    signingPrivateKey:        privCifrada,
    atualizadoEm:             new Date(),
  }).where(eq(escolasTable.id, req.params.id));

  return res.json({ escolaId: req.params.id, publicKey: pubRaw, algoritmo: "Ed25519" });
});

// POST /api/admin/escolas/:id/admin — cria (ou vincula) o primeiro usuário administrador_escola
router.post("/:id/admin", async (req, res) => {
  const parsed = z.object({
    email: z.string().email(),
    nome: z.string().min(1).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", issues: parsed.error.issues });

  const { email, nome } = parsed.data;
  const escolaId = req.params.id;
  const secret = process.env["SESSION_SECRET"] ?? "default-dev-secret-change-in-production";

  // Verificar que a escola existe
  const escolaRows = await withSuperAdmin((tx) =>
    tx.select({ id: escolasTable.id, nome: escolasTable.nome })
      .from(escolasTable)
      .where(eq(escolasTable.id, escolaId))
  ) as { id: string; nome: string }[];
  if (!escolaRows[0]) return res.status(404).json({ error: "Escola não encontrada." });
  const escolaEncontrada = escolaRows[0];

  // Buscar o role administrador_escola
  const roleRows = await withSuperAdmin((tx) =>
    tx.select({ id: rolesTable.id })
      .from(rolesTable)
      .where(eq(rolesTable.nome, "administrador_escola"))
  ) as { id: string }[];
  if (!roleRows[0]) return res.status(500).json({ error: "Role 'administrador_escola' não encontrado. Execute a migration migrate-admin-escola.sql." });
  const roleAdmin = roleRows[0];

  const emailHash = createHash("sha256").update(email.toLowerCase()).digest("hex");

  // Verificar se já existe usuário com esse email (super admin bypass — sem RLS)
  const existentes = await withSuperAdmin((tx) =>
    tx.select({ id: usuariosTable.id })
      .from(usuariosTable)
      .where(eq(usuariosTable.emailHash, emailHash))
  ) as { id: string }[];

  let usuarioId: string;
  let senhaGerada: string | null = null;
  let codigoAcesso: string | null = null;

  if (existentes.length > 0) {
    // Usuário já existe — apenas garante o role
    usuarioId = existentes[0].id;
  } else {
    // Criar novo usuário vinculado à escola
    const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    codigoAcesso = Array.from({ length: 8 }, () => charset[Math.floor(Math.random() * charset.length)]).join("");
    senhaGerada = randomBytes(8).toString("base64url").slice(0, 10);
    const senhaHash = await bcrypt.hash(senhaGerada, 12);

    const criados = await withSuperAdmin((tx) =>
      tx.insert(usuariosTable).values({
        nome: nome ?? null,
        emailEncrypted: encryptEmail(email, secret),
        emailHash,
        codigoAcesso,
        senhaHash,
        primeiroAcesso: true,
        escolaId,
      }).returning({ id: usuariosTable.id })
    ) as { id: string }[];
    usuarioId = criados[0].id;
  }

  // Vincular role administrador_escola (idempotente)
  await withSuperAdmin((tx) =>
    tx.insert(usuariosRolesTable)
      .values({ usuarioId, roleId: roleAdmin.id, concedidoPor: req.usuarioId })
      .onConflictDoNothing()
  );

  // Enviar boas-vindas se conta foi criada agora
  if (senhaGerada && codigoAcesso) {
    enviarEmailBoasVindas(email, codigoAcesso, senhaGerada, nome).catch(() => {});
  }

  return res.status(existentes.length > 0 ? 200 : 201).json({
    usuarioId,
    criado: existentes.length === 0,
    escola: { id: escolaEncontrada.id, nome: escolaEncontrada.nome },
    ...(senhaGerada ? { senhaGerada, codigoAcesso } : {}),
  });
});

export default router;
