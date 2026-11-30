/** Comparador de textos na ordem alfabética do português (acentos e maiúsculas); use em `.sort(porNome)`. */
export const porNome = (a: string, b: string): number => a.localeCompare(b, "pt-BR");
