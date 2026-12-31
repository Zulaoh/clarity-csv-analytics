import test from "node:test";
import assert from "node:assert/strict";

import { parseCsv, parseNumber, profileData, serializeCsv } from "../../publico/regras/csv.js";
import { compare, compareDepots, countCoverable, detectRoles, filterRecords, findSurplus, restockReport, stockLevels } from "../../publico/estoque/stock.js";
import { demoCsv } from "../../publico/estoque/demo.js";

const open = (text) => {
  const data = parseCsv(text);
  const roles = detectRoles(data.headers, profileData(data.headers, data.records, data.decimal).numericColumns);
  return { ...data, roles, levels: stockLevels(data.records, roles, data.decimal) };
};
const small = open(`produto;deposito;quantidade;estoque_minimo;preco_unitario
Fita;Sul;45;120;3,20
Fita;Norte;1.310;120;3,20
Luva;Sul;80;80;12,75
Caixa;Sul;;10;4,50
Caixa;Norte;10;0;4,50`);

test("1.500 é milhar em arquivo com vírgula decimal e decimal em arquivo com ponto", () => {
  assert.equal(parseCsv("a;b\n1.500;4,50").decimal, ",");
  assert.equal(parseCsv('a,b\n"1,500",4.50').decimal, ".");
  assert.equal(parseCsv("a;b\n1.500;x").decimal, ",");
  assert.equal(parseCsv("a,b\n10,x").decimal, undefined);
  assert.equal(parseNumber("1.500", ","), 1500);
  assert.equal(parseNumber("-1.500", ","), -1500);
  assert.equal(parseNumber("38.5", ","), 38.5);
  assert.equal(parseNumber("1,500", "."), 1500);
  assert.equal(parseNumber("1.500", "."), 1.5);
});

test("encontra as colunas de estoque com nomes diferentes", () => {
  assert.deepEqual(small.roles, { minimum: "estoque_minimo", quantity: "quantidade", price: "preco_unitario", item: "produto", depot: "deposito" });
  const english = ["SKU", "Name", "Warehouse", "On hand", "Reorder point", "Unit cost"];
  assert.deepEqual(detectRoles(english, english.slice(3)), { minimum: "Reorder point", quantity: "On hand", price: "Unit cost", item: "Name", depot: "Warehouse" });
  assert.equal(detectRoles(["Cliente", "Receita"], ["Receita"]).quantity, "");
});

test("ordena pela cobertura e ignora linhas sem saldo ou sem mínimo", () => {
  assert.deepEqual(small.levels.map((level) => [level.record.produto, level.record.deposito, level.missing]), [["Fita", "Sul", 75], ["Luva", "Sul", 0], ["Fita", "Norte", 0]]);
  assert.equal(small.levels[0].cost, 240);
});

test("aponta a sobra do mesmo item em outro depósito", () => {
  const surplusOf = findSurplus(small.levels, small.roles);
  assert.deepEqual(surplusOf(small.levels[0]), [{ depot: "Norte", extra: 1190 }]);
});

test("a mesma sobra não cobre duas faltas", () => {
  const { levels, roles } = open("produto;deposito;quantidade;minimo\nFita;A;0;10\nFita;B;0;8\nFita;C;22;10");
  assert.equal(countCoverable(levels.filter((level) => level.missing), roles, findSurplus(levels, roles)), 1);
});

test("compara depósitos pela proporção de itens em falta", () => {
  assert.deepEqual(compareDepots(small.levels, "deposito"), [
    { name: "Sul", items: 2, short: 1, missing: 75, cost: 240 },
    { name: "Norte", items: 1, short: 0, missing: 0, cost: 0 },
  ]);
});

test("o relatório de reposição abre de novo no Clarity com os mesmos números", () => {
  const report = restockReport(small.levels, small.roles, findSurplus(small.levels, small.roles), small.decimal);
  const again = parseCsv(serializeCsv(report.headers, report.records, small.delimiter));
  assert.equal(again.records.length, 1);
  assert.equal(parseNumber(again.records[0].custo_reposicao, again.decimal), 240);
  assert.equal(again.records[0].sobra_em_outro_deposito, "Norte: 1190");
});

test("filtros combinam colunas, faixa numérica, vazio e busca", () => {
  const { records, headers, decimal } = small;
  const find = (filters, search) => filterRecords(records, headers, { filters: new Map(filters), search, decimal }).length;
  assert.equal(find([["deposito", { values: new Set(["Sul"]) }]]), 3);
  assert.equal(find([["deposito", { values: new Set(["Sul"]) }], ["quantidade", { min: 50 }]]), 1);
  assert.equal(find([["quantidade", { min: 1000 }]]), 1);
  assert.equal(find([["quantidade", { values: new Set([""]) }]]), 1);
  assert.equal(find([["deposito", { values: new Set(["Sul", "Norte"]) }]], "fita"), 2);
});

test("a comparação junta séries excedentes sem perder valor", () => {
  const records = ["A", "B", "C", "D", "E"].map((loja, i) => ({ loja, grupo: "x", n: 10 - i }));
  const result = compare(records, "grupo", "loja", (record) => record.n);
  assert.deepEqual(result.series, ["A", "B", "C", "Outros"]);
  assert.deepEqual(result.rows[0].values, [10, 9, 8, 13]);
  assert.deepEqual(compare(records.slice(0, 4), "grupo", "loja", (record) => record.n).series, ["A", "B", "C", "D"]);
});

test("a demonstração tem faltas, sobras e campos vazios para mostrar", () => {
  const demo = open(demoCsv);
  assert.equal(demo.records.length, 27);
  assert.equal(demo.levels.filter((level) => level.missing > 0).length, 8);
});
