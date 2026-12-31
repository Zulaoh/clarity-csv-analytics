import test from "node:test";
import assert from "node:assert/strict";
import { chave, contar, exemplo, ligar, pedidoLiberado } from "./apoio.js";

const PRODUTO_D = { descricao: "Produto D", unidade: "un" };
const situacoes = (conferencia) => Object.fromEntries(conferencia.itens.map((item) => [item.sku, `${item.situacao} ${item.diferenca / 1000}`]));

test("exemplo completo: contagem, revisão, troca confirmada, decisão e relatório", async (t) => {
  const { entrar } = await ligar(t);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  const pedido = await pedidoLiberado(bruno);
  let conferencia = await contar(bruno, pedido, [["cx-a", "14"], ["CX-B", "22"], ["PR-D", "1", PRODUTO_D], ["FT-C", "100"]]);
  assert.deepEqual(situacoes(conferencia), { "CX-A": "falta -1", "CX-B": "sobra 2", "FT-C": "correto 0", "PR-D": "nao_solicitado 1" });
  assert.equal(conferencia.sugestoes.length, 1);

  conferencia = (await bruno("POST", `/conferencias/${conferencia.id}/encerrar`, { versao: conferencia.versao, observacoes: "Caixa B veio em dois paletes" })).corpo;
  assert.equal(conferencia.status, "em_revisao");
  assert.equal((await bruno("POST", `/conferencias/${conferencia.id}/decidir`, { versao: conferencia.versao, decisao: "aprovada", motivo: "ok" })).status, 403);

  const [troca] = conferencia.sugestoes;
  conferencia = (await bruno("POST", `/conferencias/${conferencia.id}/trocas`, { ...troca, quantidade: "1", motivo: "Etiqueta da Caixa A no produto D" })).corpo;
  assert.equal(conferencia.trocas.length, 1);
  assert.equal(situacoes(conferencia)["CX-A"], "falta -1", "a troca não apaga a falta");

  assert.match((await ana("POST", `/conferencias/${conferencia.id}/decidir`, { versao: conferencia.versao, decisao: "aprovada" })).corpo.mensagem, /motivo/);
  conferencia = (await ana("POST", `/conferencias/${conferencia.id}/decidir`, { versao: conferencia.versao, decisao: "aprovada", motivo: "Fornecedor vai creditar" })).corpo;
  assert.equal(conferencia.status, "aprovada");
  assert.equal(conferencia.resultado, "com_divergencia", "a divergência continua visível depois da aprovação");
  assert.equal(conferencia.decididaPor, "Ana");
  assert.equal(conferencia.responsavel, "Bruno");
  assert.equal(situacoes(conferencia)["CX-B"], "sobra 2");
  assert.equal((await ana("GET", `/pedidos/${pedido.id}`)).corpo.status, "concluido");

  const csv = (await ana("GET", `/conferencias/${conferencia.id}/relatorio.csv`)).corpo;
  assert.match(csv, /"CX-A";"Caixa A";"un";"15";"14";"-1";"Falta";"1 de PR-D no lugar de CX-A";"Fornecedor vai creditar";"Caixa B veio em dois paletes"/);

  const historico = conferencia.historico.map((linha) => `${linha.usuario}: ${linha.descricao}`);
  assert.equal(historico.at(-1), "Bruno: Iniciou a conferência 1 do pedido 4501");
  assert.equal(historico[0], "Ana: Aprovou com divergência. Motivo: Fornecedor vai creditar");
  assert.ok(historico.includes("Bruno: Lançou 22 un de CX-B"));
});

test("pedido correto é aprovado ao encerrar e não aceita mais lançamentos", async (t) => {
  const { entrar } = await ligar(t);
  const bruno = await entrar("bruno");
  const pedido = await pedidoLiberado(bruno);
  const aberta = await contar(bruno, pedido, [["CX-A", "15"], ["CX-B", "20"], ["FT-C", "100"]]);
  const { corpo } = await bruno("POST", `/conferencias/${aberta.id}/encerrar`, { versao: aberta.versao });
  assert.equal(corpo.status, "aprovada");
  assert.equal(corpo.resultado, "sem_divergencia");
  const depois = await bruno("POST", `/conferencias/${aberta.id}/lancamentos`, { sku: "CX-A", quantidade: "1", chave: chave() });
  assert.equal(depois.status, 409);
  assert.match(depois.corpo.mensagem, /já foi encerrada/);
  assert.equal((await bruno("POST", `/conferencias/${aberta.id}/estornos`, { lancamentoId: corpo.lancamentos[0].id, chave: chave() })).status, 409);
});

test("não encerra com item sem lançamento até alguém confirmar que não veio", async (t) => {
  const { entrar } = await ligar(t);
  const bruno = await entrar("bruno");
  const aberta = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "15"]]);
  const recusa = await bruno("POST", `/conferencias/${aberta.id}/encerrar`, { versao: aberta.versao });
  assert.equal(recusa.status, 422);
  assert.deepEqual(recusa.corpo.itens.map((item) => item.sku), ["CX-B", "FT-C"]);
  assert.equal((await bruno("GET", `/conferencias/${aberta.id}`)).corpo.status, "em_andamento");
  const { corpo } = await bruno("POST", `/conferencias/${aberta.id}/encerrar`, { versao: aberta.versao, ausentes: recusa.corpo.itens.map((item) => item.produtoId) });
  assert.equal(corpo.status, "em_revisao");
  assert.equal(situacoes(corpo)["FT-C"], "falta -100");
});

test("recebimento parcial: a segunda conferência só espera o saldo", async (t) => {
  const { entrar } = await ligar(t);
  const ana = await entrar("ana");
  let pedido = await pedidoLiberado(ana, "10", [{ sku: "FT-C", descricao: "Fita C", unidade: "un", quantidade: "100" }]);
  const conferirCom = async (quantidade, decisao) => {
    let atual = await contar(ana, pedido, [["FT-C", quantidade]]);
    atual = (await ana("POST", `/conferencias/${atual.id}/encerrar`, { versao: atual.versao })).corpo;
    if (decisao) atual = (await ana("POST", `/conferencias/${atual.id}/decidir`, { versao: atual.versao, decisao, motivo: "teste" })).corpo;
    pedido = (await ana("GET", `/pedidos/${pedido.id}`)).corpo;
    return atual;
  };
  await conferirCom("60", "parcial");
  assert.equal(pedido.status, "parcialmente_recebido");
  const recusada = await conferirCom("30", "reprovada");
  assert.equal(recusada.itens[0].esperado, 40_000);
  assert.equal(pedido.itens[0].recebido, 60_000, "carga reprovada não abate o saldo");
  const ultima = await conferirCom("40");
  assert.equal(ultima.status, "aprovada");
  assert.equal(ultima.numero, 3);
  assert.equal(pedido.status, "concluido");
  assert.equal((await ana("POST", `/pedidos/${pedido.id}/conferencias`, { versao: pedido.versao })).status, 409);
});

test("lançamento reenviado conta uma vez; lançamento novo soma e avisa", async (t) => {
  const { entrar } = await ligar(t);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  const { id } = await contar(bruno, await pedidoLiberado(bruno), []);
  const envio = { sku: "CX-A", quantidade: "10", chave: chave() };
  await bruno("POST", `/conferencias/${id}/lancamentos`, envio);
  const reenvio = (await bruno("POST", `/conferencias/${id}/lancamentos`, envio)).corpo;
  assert.equal(reenvio.lancamentos.length, 1);
  assert.match(reenvio.aviso, /Não contei de novo/);
  const soma = (await ana("POST", `/conferencias/${id}/lancamentos`, { ...envio, quantidade: "5", chave: chave() })).corpo;
  assert.equal(soma.itens.find((item) => item.sku === "CX-A").recebido, 15_000);
  assert.match(soma.aviso, /já tinha 10 un, o último lançamento de Bruno/);
});

test("estorno mantém o registro original, não se repete e desfaz a troca", async (t) => {
  const { entrar } = await ligar(t);
  const bruno = await entrar("bruno");
  let atual = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "14"], ["PR-D", "1", PRODUTO_D]]);
  await bruno("POST", `/conferencias/${atual.id}/trocas`, { ...atual.sugestoes[0], quantidade: "1", motivo: "Mesma etiqueta" });
  const lancamentoId = atual.lancamentos[0].id;
  atual = (await bruno("POST", `/conferencias/${atual.id}/estornos`, { lancamentoId, chave: chave() })).corpo;
  assert.equal(atual.itens.some((item) => item.sku === "PR-D"), false);
  assert.equal(atual.lancamentos.length, 3);
  assert.deepEqual(atual.trocas, []);
  assert.equal((await bruno("POST", `/conferencias/${atual.id}/estornos`, { lancamentoId, chave: chave() })).status, 409);
});

test("entradas inválidas não gravam nada", async (t) => {
  const { entrar, banco } = await ligar(t);
  const bruno = await entrar("bruno");
  const { id } = await contar(bruno, await pedidoLiberado(bruno), []);
  const lancar = (dados) => bruno("POST", `/conferencias/${id}/lancamentos`, { sku: "CX-A", quantidade: "1", chave: chave(), ...dados });
  for (const quantidade of ["0", "-1", "", "dez", "1,5", null]) assert.equal((await lancar({ quantidade })).status, 422, String(quantidade));
  const desconhecido = await lancar({ sku: "XX-9" });
  assert.equal(desconhecido.corpo.codigo, "sku_desconhecido");
  // Quantidade ruim em produto novo: a transação também desfaz o cadastro.
  await lancar({ sku: "XX-9", ...PRODUTO_D, quantidade: "0" });
  assert.equal(banco().prepare("SELECT COUNT(*) total FROM produtos WHERE sku = 'XX-9'").get().total, 0);
  assert.equal(banco().prepare("SELECT COUNT(*) total FROM lancamentos").get().total, 0);

  assert.match((await bruno("POST", "/pedidos", { numero: "9", fornecedor: "Sul", itens: [exemplo[0], { ...exemplo[0], sku: "cx-a" }] })).corpo.mensagem, /repetido/);
  assert.match((await bruno("POST", "/pedidos", { numero: "4501", fornecedor: "sul", itens: exemplo })).corpo.mensagem, /já existe/);
  assert.match((await bruno("POST", "/pedidos", { numero: "9", fornecedor: "Sul", itens: [] })).corpo.mensagem, /ao menos um produto/);
  assert.equal((await bruno("POST", "/pedidos", { numero: "9", fornecedor: "Sul", itens: [{ ...exemplo[0], quantidade: "0", milesimos: -5 }] })).status, 422);
  assert.equal((await bruno("POST", "/pedidos", { numero: "9", fornecedor: "Sul", itens: [null] })).status, 422);
  assert.equal((await bruno("GET", "/pedidos/999")).status, 404);
  assert.equal((await bruno("POST", "/pedidos/999/conferencias", { versao: 1 })).status, 404);
});

test("contagem refeita: reabrir volta para em andamento e guarda o motivo", async (t) => {
  const { entrar } = await ligar(t);
  const ana = await entrar("ana");
  let atual = await contar(ana, await pedidoLiberado(ana), [["CX-A", "14"], ["CX-B", "20"], ["FT-C", "100"]]);
  atual = (await ana("POST", `/conferencias/${atual.id}/encerrar`, { versao: atual.versao })).corpo;
  atual = (await ana("POST", `/conferencias/${atual.id}/reabrir`, { versao: atual.versao, motivo: "Achamos mais uma caixa" })).corpo;
  assert.equal(atual.status, "em_andamento");
  atual = (await ana("POST", `/conferencias/${atual.id}/lancamentos`, { sku: "CX-A", quantidade: "1", chave: chave() })).corpo;
  atual = (await ana("POST", `/conferencias/${atual.id}/encerrar`, { versao: atual.versao })).corpo;
  assert.equal(atual.status, "aprovada");
  assert.ok(atual.historico.some((linha) => linha.descricao.includes("Achamos mais uma caixa")));
});

test("conferência aberta por engano pode ser cancelada e o pedido volta para a fila", async (t) => {
  const { entrar } = await ligar(t);
  const ana = await entrar("ana");
  const pedido = await pedidoLiberado(ana);
  const aberta = await contar(ana, pedido, [["CX-A", "3"]]);
  assert.equal((await ana("POST", `/conferencias/${aberta.id}/cancelar`, { versao: aberta.versao, motivo: "Pedido errado" })).corpo.status, "cancelada");
  const depois = (await ana("GET", `/pedidos/${pedido.id}`)).corpo;
  assert.equal(depois.status, "aguardando");
  assert.equal(depois.itens[0].recebido, 0);
});
