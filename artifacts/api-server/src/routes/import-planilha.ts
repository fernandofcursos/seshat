// artifacts/api-server/src/routes/import-planilha.ts
import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import {
  parsePlanilha,
  extrairCursos,
  extrairTurmas,
  extrairDisciplinas,
  extrairProfessores,
} from "../lib/planilha-parser.js";
import {
  importarCursos,
  importarTurmas,
  importarDisciplinas,
  importarProfessores,
} from "../lib/planilha-importar.js";

const router = Router();
router.use(requireAuth);
router.use(requirePermissao("import:execute"));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      file.originalname.toLowerCase().endsWith(".xlsx");
    cb(null, ok);
  },
});

router.post(
  "/planilha-docentes",
  upload.single("file"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Arquivo .xlsx obrigatório." });
    }

    const dry = req.query["dry"] === "true";

    let linhas;
    try {
      linhas = parsePlanilha(req.file.buffer);
    } catch (err) {
      return res.status(400).json({ error: `Arquivo inválido: ${String(err)}` });
    }

    if (linhas.length === 0) {
      return res.status(422).json({ error: "Nenhuma linha válida encontrada." });
    }

    const cursos       = extrairCursos(linhas);
    const turmas       = extrairTurmas(linhas);
    const disciplinas  = extrairDisciplinas(linhas);
    const professores  = extrairProfessores(linhas);
    const semEmail     = linhas.filter(l => !l.email).length;

    // Sequential: each step depends on the previous (FK ordering)
    const rCursos      = await importarCursos(cursos, dry, req.escolaId);
    const rTurmas      = await importarTurmas(turmas, dry, req.escolaId);
    const rDisciplinas = await importarDisciplinas(disciplinas, dry, req.escolaId);
    const rProfessores = await importarProfessores(professores, semEmail, dry, req.escolaId);

    return res.json({
      dry,
      cursos:      rCursos,
      turmas:      rTurmas,
      disciplinas: rDisciplinas,
      professores: rProfessores,
    });
  },
);

export default router;
