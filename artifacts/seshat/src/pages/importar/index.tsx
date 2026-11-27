import { CardImportacao } from "./card-importacao";
import { jsonAlunos, jsonProfessores } from "./formatos-json";
import { planilhaDocentes } from "./formato-planilha";
import { csvCursos, csvDisciplinas, csvTurmas, csvEstudantes, csvProfessores, TEMPLATES } from "./formatos-csv";

export default function ImportarPage() {
  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-primary">Importar Dados</h1>
        <p className="text-muted-foreground mt-2">
          Ordem sugerida: <strong>Alunos</strong> → <strong>Professores</strong>. Sem o JSON:{" "}
          <strong>Cursos</strong> → <strong>Disciplinas</strong> → <strong>Turmas</strong> → <strong>Alunos</strong> → <strong>Professores</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <CardImportacao
          titulo="Alunos"
          descricao="Importe a base de alunos. O formato é reconhecido pelo arquivo escolhido."
          formatos={[jsonAlunos, csvEstudantes]}
          template={TEMPLATES.estudantes}
          destaque
        />
        <CardImportacao
          titulo="Professores"
          descricao="Importe professores e grade. Importe a base de alunos antes — as turmas vêm dela. O formato é reconhecido pelo arquivo escolhido."
          formatos={[jsonProfessores, planilhaDocentes, csvProfessores]}
          template={TEMPLATES.professores}
          destaque
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <CardImportacao
          titulo="Cursos"
          descricao="Crie os cursos primeiro. Coluna obrigatória: nome."
          formatos={[csvCursos]}
          template={TEMPLATES.cursos}
        />
        <CardImportacao
          titulo="Disciplinas"
          descricao="Requer cursos e turnos já cadastrados."
          formatos={[csvDisciplinas]}
          template={TEMPLATES.disciplinas}
        />
        <CardImportacao
          titulo="Turmas"
          descricao="Requer cursos e turnos já cadastrados."
          formatos={[csvTurmas]}
          template={TEMPLATES.turmas}
        />
      </div>
    </div>
  );
}
