import { parseNumber } from "./csv.js";

/** Unidades aceitas. As que não têm fração só recebem números inteiros. */
export const UNIDADES = {
  un: { nome: "unidade" },
  cx: { nome: "caixa" },
  pct: { nome: "pacote" },
  par: { nome: "par" },
  rolo: { nome: "rolo" },
  kg: { nome: "quilo", fracao: true },
  l: { nome: "litro", fracao: true },
  m: { nome: "metro", fracao: true },
};

const MAXIMO = 9_999_999;

/**
 * Converte o que a pessoa digitou em milésimos inteiros: "2,5" vira 2500.
 * Somar inteiros não acumula o erro que 0,1 + 0,2 tem em ponto flutuante.
 */
export function lerQuantidade(texto, unidade, decimal = ",") {
  const digitado = String(texto ?? "").trim();
  if (!digitado) throw new Error("Informe a quantidade.");
  const numero = /^-?[\d.,]+$/.test(digitado) ? parseNumber(digitado, decimal) : null;
  if (numero === null) throw new Error(`"${digitado}" não é uma quantidade.`);
  if (numero <= 0) throw new Error("A quantidade precisa ser maior que zero.");
  if (numero > MAXIMO) throw new Error("A quantidade passa do limite de 9.999.999.");
  const milesimos = Math.round(numero * 1000);
  if (Math.abs(numero * 1000 - milesimos) > 1e-4) throw new Error("Use no máximo três casas decimais.");
  if (!UNIDADES[unidade]?.fracao && milesimos % 1000) throw new Error(`A unidade "${unidade}" não aceita fração.`);
  return milesimos;
}

export const formatarQuantidade = (milesimos) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(milesimos / 1000);

/** SKU é texto: "00123" e "123" são produtos diferentes. */
export const normalizarSku = (texto) => String(texto ?? "").trim().toUpperCase();
