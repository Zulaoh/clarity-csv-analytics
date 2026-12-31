import test from "node:test";
import assert from "node:assert/strict";

import {
  aggregateBy,
  detectDelimiter,
  parseCsv,
  parseNumber,
  profileData,
  serializeCsv,
} from "../../publico/regras/csv.js";

test("detects a delimiter without counting delimiters inside quoted headers", () => {
  assert.equal(detectDelimiter('"Produto, nome";Quantidade;Preço'), ";");
  assert.equal(detectDelimiter("Produto\tQuantidade\tPreço"), "\t");
  assert.equal(detectDelimiter("Produto,Quantidade,Preço"), ",");
});

test("parses escaped quotes, embedded newlines, BOM, and duplicate headers", () => {
  const parsed = parseCsv('\uFEFF"Nome";"Nome";"Observação"\r\n"Ana";"Bia";"linha 1\nlinha ""2"""\r\n');
  assert.deepEqual(parsed.headers, ["Nome", "Nome (2)", "Observação"]);
  assert.deepEqual(parsed.records, [{ Nome: "Ana", "Nome (2)": "Bia", Observação: 'linha 1\nlinha "2"' }]);
  assert.deepEqual(parseCsv("Nome,Nome,Nome (2)\na,b,c").headers, ["Nome", "Nome (2)", "Nome (2) (2)"]);
});

test("fills missing headers and fields without discarding extra CSV values", () => {
  const parsed = parseCsv("Produto,Quantidade,\nCaneca,2,azul\n");
  assert.deepEqual(parsed.headers, ["Produto", "Quantidade", "Coluna 3"]);
  assert.deepEqual(parsed.records, [{ Produto: "Caneca", Quantidade: "2", "Coluna 3": "azul" }]);
});

test("reports malformed input and a CSV with no records", () => {
  assert.throws(() => parseCsv('nome,valor\n"Ana,10'), /sem fechamento/);
  assert.throws(() => parseCsv("nome,valor\n"), /ao menos um registro/);
});

test("parses Brazilian and international numbers, currency, and negatives", () => {
  assert.equal(parseNumber("R$ 1.234,56"), 1234.56);
  assert.equal(parseNumber("$1,234.56"), 1234.56);
  assert.equal(parseNumber("(R$ 80,50)"), -80.5);
  assert.equal(parseNumber("Cliente 01"), null);
  assert.equal(parseNumber("USD 72.50"), 72.5);
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("sem dado"), null);
});

test("profiles completeness and infers numeric columns using populated values", () => {
  const headers = ["região", "receita", "comentário"];
  const records = [
    { região: "Sul", receita: "1.250,00", comentário: "" },
    { região: "Norte", receita: "2.000,00", comentário: "ok" },
    { região: "Oeste", receita: "", comentário: "ok" },
  ];
  assert.deepEqual(profileData(headers, records), {
    totalCells: 9,
    missing: 2,
    filled: 7,
    integrity: (7 / 9) * 100,
    numericColumns: ["receita"],
  });
});

test("aggregates numeric measures, groups blank categories, and returns top values", () => {
  const records = [
    { canal: "Busca", receita: "10" },
    { canal: "Busca", receita: "15" },
    { canal: "", receita: "4" },
    { canal: "Social", receita: "12" },
    { canal: "Inválido", receita: "n/a" },
  ];
  assert.deepEqual(aggregateBy(records, "canal", "receita"), [
    { label: "Busca", value: 25 },
    { label: "Social", value: 12 },
    { label: "Sem categoria", value: 4 },
  ]);
});

test("serializes quoted CSV and neutralizes formula-leading values", () => {
  const output = serializeCsv(["cliente", "nota"], [
    { cliente: 'Ana "A"', nota: "=1+1" },
    { cliente: "Bia", nota: "-10" },
  ]);
  assert.match(serializeCsv(["a"], [{ a: "-1+1" }]), /'-1\+1/);
  assert.equal(output, '"cliente","nota"\r\n"Ana ""A""","\'=1+1"\r\n"Bia","-10"');
});
