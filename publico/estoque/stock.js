// Regras de estoque, filtros e comparação. Sem DOM: tudo aqui roda nos testes.
import { parseNumber } from "../regras/csv.js";

const plain = (header) => header.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const ROLES = {
  minimum: { numeric: true, patterns: [/\bmin(imo|ima|imum)?\b/, /ponto de (pedido|reposicao)/, /reorder/] },
  quantity: { numeric: true, patterns: [/^(quantidade|qtde?|quantity|qty)\b/, /\bsaldo\b/, /estoque( atual)?$/, /\b(stock|on hand)\b/, /\b(quantidade|qtde?)\b/] },
  price: { numeric: true, patterns: [/\b(preco|custo)\b/, /valor unit/, /\b(price|cost)\b/] },
  item: { patterns: [/^(produto|item|material|product)\b/, /^(descricao|nome|description|name)\b/, /^(sku|codigo|code)\b/] },
  depot: { patterns: [/\b(deposito|centro de distribuicao|centro distribuicao|armazem|warehouse)\b/, /^(cd|filial|loja|unidade|local)\b/] },
};

/** Descobre qual coluna faz cada papel. Papel não encontrado fica como "". */
export function detectRoles(headers, numericColumns) {
  const roles = {};
  const taken = new Set();
  for (const [role, { numeric, patterns }] of Object.entries(ROLES)) {
    const free = headers.filter((header) => !taken.has(header) && (!numeric || numericColumns.includes(header)));
    roles[role] = patterns.map((pattern) => free.find((header) => pattern.test(plain(header)))).find(Boolean) ?? "";
    if (roles[role]) taken.add(roles[role]);
  }
  return roles;
}

/** Cada linha comparada ao seu mínimo, da mais crítica para a mais folgada. */
export function stockLevels(records, roles, decimal) {
  if (!roles.quantity || !roles.minimum) return [];
  const levels = [];
  for (const record of records) {
    const quantity = parseNumber(record[roles.quantity], decimal);
    const minimum = parseNumber(record[roles.minimum], decimal);
    if (quantity === null || minimum === null || minimum <= 0) continue;
    const missing = Math.max(0, minimum - quantity);
    const price = roles.price ? parseNumber(record[roles.price], decimal) : null;
    levels.push({ record, quantity, minimum, missing, coverage: quantity / minimum, cost: price === null ? null : missing * price });
  }
  return levels.sort((a, b) => a.coverage - b.coverage || b.missing - a.missing);
}

/** Para um item em falta, os outros depósitos que têm o mesmo item acima do mínimo. */
export function findSurplus(levels, roles) {
  const byItem = new Map();
  if (!roles.item || !roles.depot) return () => [];
  for (const level of levels) {
    if (level.quantity <= level.minimum) continue;
    const key = level.record[roles.item];
    if (!byItem.has(key)) byItem.set(key, []);
    byItem.get(key).push({ depot: level.record[roles.depot], extra: level.quantity - level.minimum });
  }
  return (level) => (byItem.get(level.record[roles.item]) ?? [])
    .filter(({ depot }) => depot !== level.record[roles.depot])
    .sort((a, b) => b.extra - a.extra);
}

/** Quantas faltas a sobra de outros depósitos cobre por inteiro, sem contar a mesma sobra duas vezes. */
export function countCoverable(short, roles, surplusOf) {
  const left = new Map();
  let count = 0;
  for (const level of [...short].sort((a, b) => a.missing - b.missing)) {
    const item = level.record[roles.item];
    const pool = left.get(item) ?? surplusOf(level).reduce((sum, { extra }) => sum + extra, 0);
    if (pool >= level.missing) count += 1;
    left.set(item, pool >= level.missing ? pool - level.missing : pool);
  }
  return count;
}

export function compareDepots(levels, depotColumn) {
  const depots = new Map();
  for (const level of levels) {
    const name = level.record[depotColumn] ?? "";
    const row = depots.get(name) ?? { name, items: 0, short: 0, missing: 0, cost: 0 };
    row.items += 1;
    if (level.missing > 0) {
      row.short += 1;
      row.missing += level.missing;
      row.cost += level.cost ?? 0;
    }
    depots.set(name, row);
  }
  return [...depots.values()].sort((a, b) => b.short / b.items - a.short / a.items || b.cost - a.cost);
}

/** Relatório de reposição pronto para virar CSV, com números no formato do arquivo de origem. */
export function restockReport(levels, roles, surplusOf, decimal) {
  const number = (value) => {
    if (value === null) return "";
    const text = String(Math.round(value * 100) / 100);
    return decimal === "," ? text.replace(".", ",") : text;
  };
  const kept = [roles.item, roles.depot].filter(Boolean);
  const headers = [...kept, "saldo", "minimo", "faltam", "custo_reposicao", "sobra_em_outro_deposito"];
  const records = levels.filter((level) => level.missing > 0).map((level) => ({
    ...Object.fromEntries(kept.map((header) => [header, level.record[header]])),
    saldo: number(level.quantity),
    minimo: number(level.minimum),
    faltam: number(level.missing),
    custo_reposicao: number(level.cost),
    sobra_em_outro_deposito: surplusOf(level).map(({ depot, extra }) => `${depot}: ${number(extra)}`).join(" | "),
  }));
  return { headers, records };
}

/** Todos os filtros valem juntos. Dentro de uma coluna, basta um dos valores escolhidos. */
export function filterRecords(records, headers, { search = "", filters = new Map(), decimal } = {}) {
  const query = search.trim().toLocaleLowerCase("pt-BR");
  return records.filter((record) => {
    for (const [header, filter] of filters) {
      if (filter.values) {
        if (!filter.values.has(record[header] ?? "")) return false;
      } else {
        const value = parseNumber(record[header], decimal);
        if (value === null || value < (filter.min ?? -Infinity) || value > (filter.max ?? Infinity)) return false;
      }
    }
    return !query || headers.some((header) => String(record[header] ?? "").toLocaleLowerCase("pt-BR").includes(query));
  });
}

/** Soma `measure(record)` por categoria e, se pedido, por uma segunda coluna. */
export function compare(records, dimension, split, measure, { groups = 10, series = 3 } = {}) {
  const totals = new Map();
  const splits = new Map();
  for (const record of records) {
    const value = measure(record);
    if (value === null) continue;
    const label = record[dimension] || "Sem categoria";
    const part = split ? record[split] || "Sem categoria" : "";
    const group = totals.get(label) ?? { label, total: 0, parts: new Map() };
    group.total += value;
    group.parts.set(part, (group.parts.get(part) ?? 0) + value);
    totals.set(label, group);
    splits.set(part, (splits.get(part) ?? 0) + value);
  }
  const ranked = [...splits].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  // Se só sobrar uma série fora, ela aparece com o próprio nome em vez de "Outros".
  const named = ranked.length <= series + 1 ? ranked : ranked.slice(0, series);
  const rest = ranked.slice(named.length);
  const rows = [...totals.values()].sort((a, b) => b.total - a.total);
  return {
    series: rest.length ? [...named, "Outros"] : named,
    hidden: Math.max(0, rows.length - groups),
    rows: rows.slice(0, groups).map(({ label, total, parts }) => ({
      label,
      total,
      values: [...named.map((name) => parts.get(name) ?? 0), ...(rest.length ? [rest.reduce((sum, name) => sum + (parts.get(name) ?? 0), 0)] : [])],
    })),
  };
}
