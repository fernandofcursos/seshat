// Cards somente leitura da ficha: dados vindos do Banco Geral e contatos (responsáveis).
import { Card, CardContent } from "@/components/ui/card";
import { Database, Phone, Users } from "lucide-react";

export type ContatoEstudante = {
  id: string;
  nome: string | null;
  parentesco: string | null;
  legal: boolean;
  telefones: string[];
  temUsuario: boolean;
};

export type DadosBancoGeralEstudante = {
  nomeMae?: string | null;
  filiacao2?: string | null;
  sexo?: string | null;
  cpf?: string | null;
  telefones?: string[];
  anee?: string | null;
  dataMatricula?: string | null;
  idBancoGeral?: string | null;
  turmas?: { id: string; sigla: string }[];
  contatos?: ContatoEstudante[];
};

const dataBr = (d: string | null | undefined) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR") : null;

function Campo({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{rotulo}</p>
      <p className="text-sm">{valor && valor.trim() ? valor : "—"}</p>
    </div>
  );
}

export function DadosBancoGeralCards({ dados }: { dados: DadosBancoGeralEstudante }) {
  const contatos = dados.contatos ?? [];
  const turmas = dados.turmas ?? [];
  return (
    <>
      <Card className="border-border/50 shadow-sm bg-card">
        <CardContent className="pt-6 space-y-4">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <Database className="w-4 h-4 text-sky-700 dark:text-sky-400" />Dados do Banco Geral
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Campo rotulo="Filiação 1 (mãe)" valor={dados.nomeMae} />
            <Campo rotulo="Filiação 2" valor={dados.filiacao2} />
            <Campo rotulo="Sexo" valor={dados.sexo} />
            <Campo rotulo="CPF" valor={dados.cpf} />
            <Campo rotulo="ANEE" valor={dados.anee} />
            <Campo rotulo="Data de matrícula" valor={dataBr(dados.dataMatricula)} />
            <Campo rotulo="ID no Banco Geral" valor={dados.idBancoGeral} />
            <Campo rotulo="Telefones" valor={(dados.telefones ?? []).join(" · ")} />
          </div>
          {turmas.length > 1 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Turmas</p>
              <div className="flex flex-wrap gap-1">
                {turmas.map((t) => (
                  <span key={t.id} className="text-xs bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100 px-2 rounded-full">{t.sigla}</span>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/50 shadow-sm bg-card">
        <CardContent className="pt-6 space-y-3">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <Users className="w-4 h-4 text-orange-700 dark:text-orange-400" />Contatos / Responsáveis
          </p>
          {contatos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem contatos cadastrados.</p>
          ) : (
            <ul className="space-y-2">
              {contatos.map((c) => (
                <li key={c.id} className="text-sm">
                  <span className="font-medium">{c.nome ?? "Nome a completar"}</span>
                  {c.parentesco && <span className="text-muted-foreground"> · {c.parentesco}</span>}
                  {c.legal && <span className="ml-2 text-xs bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100 px-2 rounded-full">legal</span>}
                  {c.temUsuario && <span className="ml-2 text-xs bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100 px-2 rounded-full">usuário</span>}
                  {c.telefones.length > 0 && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Phone className="w-3 h-3" />{c.telefones.join(" · ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
