import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { aggregateBy, parseCsv, parseNumber } from "../../publico/regras/csv.js";

// Caso de logística: ler o CSV fictício de estoque que acompanha o projeto
// (exemplos/estoque-exemplo.csv) do mesmo jeito que a tela lê um arquivo
// enviado pela pessoa usuária.
const texto = readFileSync(new URL("../../publico/exemplos/estoque-exemplo.csv", import.meta.url), "utf8");

test("lê o CSV de estoque de exemplo (separador ; e decimais com vírgula)", () => {
  const { headers, records } = parseCsv(texto);
  assert.deepEqual(headers, [
    "sku",
    "produto",
    "categoria",
    "quantidade",
    "estoque_minimo",
    "centro_distribuicao",
    "preco_unitario",
  ]);
  assert.equal(records.length, 8);
  assert.equal(records[0].sku, "SKU-001");
  assert.equal(parseNumber(records[0].preco_unitario), 4.5);
});

test("identifica itens abaixo do estoque mínimo e soma por categoria", () => {
  const { records } = parseCsv(texto);
  const abaixoDoMinimo = records.filter(
    (item) => parseNumber(item.quantidade) < parseNumber(item.estoque_minimo),
  );
  assert.deepEqual(abaixoDoMinimo.map((item) => item.sku), ["SKU-002", "SKU-005", "SKU-007"]);
  assert.deepEqual(aggregateBy(records, "categoria", "quantidade")[0], {
    label: "Expedição",
    value: 1518,
  });
});
