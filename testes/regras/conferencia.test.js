import test from "node:test";
import assert from "node:assert/strict";

import { comparar, resumir, statusAoEncerrar, statusDoPedido, sugerirTrocas, validarDecisao, validarTroca } from "../../publico/regras/conferencia.js";
import { lerQuantidade } from "../../publico/regras/quantidade.js";

const item = (sku, quantidade, unidade = "un") => ({ produtoId: sku, sku, descricao: sku, unidade, quantidade: quantidade * 1000 });
const pedido = [item("CX-A", 15), item("CX-B", 20), item("FT-C", 100)];
const situacoes = (linhas) => Object.fromEntries(linhas.map((linha) => [linha.sku, [linha.situacao, linha.diferenca === null ? null : linha.diferenca / 1000]]));

test("exemplo do pedido: falta, sobra, não solicitado e correto", () => {
  const linhas = comparar(pedido, [item("CX-A", 14), item("CX-B", 22), item("PR-D", 1), item("FT-C", 100)]);
  assert.deepEqual(situacoes(linhas), { "CX-A": ["falta", -1], "CX-B": ["sobra", 2], "PR-D": ["nao_solicitado", 1], "FT-C": ["correto", 0] });
  assert.deepEqual(resumir(linhas), { total: 4, corretos: 1, divergencias: 3, pendentes: 0, resultado: "com_divergencia" });
  assert.equal(statusAoEncerrar(resumir(linhas)), "em_revisao");
});

test("pedido totalmente correto é aprovado ao encerrar", () => {
  const resumo = resumir(comparar(pedido, pedido));
  assert.equal(resumo.resultado, "sem_divergencia");
  assert.equal(statusAoEncerrar(resumo), "aprovada");
});

test("total de volumes igual não esconde a troca: 14 de A e 1 de D não são 15 de A", () => {
  const linhas = comparar([item("A", 15)], [item("A", 14), item("D", 1)]);
  assert.equal(resumir(linhas).resultado, "com_divergencia");
  assert.deepEqual(sugerirTrocas(linhas), [{ esperadoId: "A", recebidoId: "D", quantidade: 1000 }]);
});

test("item sem lançamento fica pendente e impede o encerramento; depois de confirmado, vira falta", () => {
  const aberta = comparar(pedido, [item("CX-A", 15)]);
  assert.equal(situacoes(aberta)["CX-B"][0], "pendente");
  assert.throws(() => statusAoEncerrar(resumir(aberta)), /sem lançamento/);
  assert.deepEqual(situacoes(comparar(pedido, [item("CX-A", 15)], { encerrada: true }))["CX-B"], ["falta", -20]);
});

test("conferência sem nenhum produto nunca é aprovada", () => {
  assert.throws(() => statusAoEncerrar(resumir([])));
});

test("saldo zerado some da lista e reaparece como sobra se chegar mais", () => {
  assert.deepEqual(comparar([item("A", 0), item("B", 5)], []).map((linha) => linha.sku), ["B"]);
  assert.deepEqual(situacoes(comparar([item("A", 0)], [item("A", 2)])), { A: ["sobra", 2] });
});

test("troca só é sugerida com mesma unidade e mesma quantidade", () => {
  assert.deepEqual(sugerirTrocas(comparar([item("A", 15)], [item("A", 14), item("D", 1, "kg")])), []);
  assert.deepEqual(sugerirTrocas(comparar([item("A", 15)], [item("A", 14), item("D", 3)])), []);
});

test("troca não passa da falta, nem conta a mesma quantidade duas vezes", () => {
  const linhas = comparar([item("A", 15)], [item("A", 13), item("D", 5)]);
  const troca = (quantidade) => ({ esperadoId: "A", recebidoId: "D", quantidade: quantidade * 1000 });
  validarTroca(linhas, [], troca(2));
  assert.throws(() => validarTroca(linhas, [], troca(3)), /passa da falta/);
  assert.throws(() => validarTroca(linhas, [troca(1)], troca(2)), /passa da falta/);
  assert.throws(() => validarTroca(linhas, [], { esperadoId: "D", recebidoId: "A", quantidade: 1 }), /em falta/);
});

test("decisões exigem motivo e só há parcial quando falta algo", () => {
  const falta = comparar([item("A", 100)], [item("A", 60)]);
  const sobra = comparar([item("A", 100)], [item("A", 110)]);
  const nada = comparar([item("A", 100)], [], { encerrada: true });
  validarDecisao(falta, "parcial", "Restante na sexta");
  assert.throws(() => validarDecisao(falta, "aprovada", " "), /motivo/);
  assert.throws(() => validarDecisao(sobra, "parcial", "x"), /saldo/);
  assert.throws(() => validarDecisao(nada, "aprovada", "x"), /reprovar/);
  assert.throws(() => validarDecisao(falta, "ok", "x"), /Escolha/);
});

test("só a decisão parcial mantém o saldo aberto; reprovar devolve o pedido à fila", () => {
  assert.equal(statusDoPedido("aprovada", false), "concluido");
  assert.equal(statusDoPedido("parcial", false), "parcialmente_recebido");
  assert.equal(statusDoPedido("reprovada", false), "aguardando");
  assert.equal(statusDoPedido("reprovada", true), "parcialmente_recebido");
});

test("quantidades: formato brasileiro, fração só onde existe e valores inválidos", () => {
  assert.equal(lerQuantidade("1.500", "un"), 1_500_000);
  assert.equal(lerQuantidade("2,5", "kg"), 2500);
  assert.equal(lerQuantidade("0.125", "kg"), 125);
  assert.equal(lerQuantidade("0,1", "kg") + lerQuantidade("0,2", "kg"), lerQuantidade("0,3", "kg"));
  for (const [texto, unidade, motivo] of [["", "un", /Informe/], ["abc", "un", /não é uma quantidade/], ["0", "un", /maior que zero/], ["-3", "un", /maior que zero/], ["2,5", "un", /não aceita fração/], ["1,2345", "kg", /três casas/], ["1e9", "un", /não é/], ["10000000", "un", /limite/]]) {
    assert.throws(() => lerQuantidade(texto, unidade), motivo, texto);
  }
});
