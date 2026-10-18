#!/usr/bin/env python3
"""Gera todas as combinações possíveis da Mega-Sena em um arquivo Markdown.

Regras:
- 60 números (01 a 60), 6 sorteados por jogo;
- não há repetição de números dentro de um jogo nem de jogos entre si
  (cada combinação aparece uma única vez, em ordem crescente);
- cada combinação é numerada sequencialmente.

Total de combinações: C(60, 6) = 50.063.860 (arquivo de ~2,2 GB).

Uso:
    python3 gerar_combinacoes.py                       # todas as combinações
    python3 gerar_combinacoes.py -o saida.md
    python3 gerar_combinacoes.py --limite 1000         # apenas as 1000 primeiras
    python3 gerar_combinacoes.py --total 10 --sorteados 3   # universo reduzido (testes)
"""

import argparse
import itertools
import math
import sys

TOTAL_NUMEROS = 60
NUMEROS_SORTEADOS = 6
TAMANHO_BUFFER = 100_000


def gerar_combinacoes(total=TOTAL_NUMEROS, sorteados=NUMEROS_SORTEADOS):
    """Retorna um iterador com todas as combinações sem repetição."""
    return itertools.combinations(range(1, total + 1), sorteados)


def escrever_markdown(arquivo, total, sorteados, limite=None):
    quantidade = math.comb(total, sorteados)
    if limite is not None:
        quantidade = min(quantidade, limite)

    largura_seq = len(str(quantidade))
    largura_num = len(str(total))

    arquivo.write("# Mega-Sena — Todas as combinações\n\n")
    arquivo.write(f"- Números possíveis: {total}\n")
    arquivo.write(f"- Números por jogo: {sorteados}\n")
    arquivo.write(f"- Total de combinações: {quantidade:,}".replace(",", ".") + "\n\n")

    cabecalho = "| Nº | " + " | ".join(f"{i}ª" for i in range(1, sorteados + 1)) + " |\n"
    separador = "|---:|" + "---:|" * sorteados + "\n"
    arquivo.write(cabecalho)
    arquivo.write(separador)

    combinacoes = gerar_combinacoes(total, sorteados)
    if limite is not None:
        combinacoes = itertools.islice(combinacoes, limite)

    buffer = []
    for seq, jogo in enumerate(combinacoes, start=1):
        dezenas = " | ".join(f"{n:0{largura_num}d}" for n in jogo)
        buffer.append(f"| {seq:0{largura_seq}d} | {dezenas} |\n")
        if len(buffer) >= TAMANHO_BUFFER:
            arquivo.write("".join(buffer))
            buffer.clear()
    arquivo.write("".join(buffer))

    return quantidade


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-o", "--saida", default="mega_sena_combinacoes.md", help="arquivo Markdown de saída")
    parser.add_argument("--limite", type=int, help="gera apenas as N primeiras combinações")
    parser.add_argument("--total", type=int, default=TOTAL_NUMEROS, help="quantidade de números (padrão: 60)")
    parser.add_argument("--sorteados", type=int, default=NUMEROS_SORTEADOS, help="números por jogo (padrão: 6)")
    args = parser.parse_args(argv)

    if not 0 < args.sorteados <= args.total:
        parser.error("--sorteados deve estar entre 1 e --total")

    with open(args.saida, "w", encoding="utf-8") as arquivo:
        quantidade = escrever_markdown(arquivo, args.total, args.sorteados, args.limite)

    print(f"{quantidade} combinações gravadas em {args.saida}", file=sys.stderr)


if __name__ == "__main__":
    main()
