import test from "node:test";
import assert from "node:assert/strict";

import { lerPedidos, lerProdutos } from "../../publico/regras/importacao.js";

const cabecalho = "numero_pedido;fornecedor;sku;descricao;unidade;quantidade\n";

test("agrupa linhas em pedidos e mantém os zeros à esquerda do SKU", () => {
  const { pedidos, erros } = lerPedidos(`${cabecalho}4501;Sul;00123;Caixa A;un;1.500\n4501;Sul;B-2;Cola;kg;2,5\n4502;Sul;00123;Caixa A;un;3\n`);
  assert.deepEqual(erros, []);
  assert.deepEqual(pedidos.map((pedido) => [pedido.numero, pedido.itens.map((item) => [item.sku, item.quantidade])]), [
    ["4501", [["00123", 1_500_000], ["B-2", 2500]]],
    ["4502", [["00123", 3000]]],
  ]);
});

test("aceita nomes de coluna com acento e vírgula como separador", () => {
  const { pedidos } = lerPedidos("Número Pedido,Fornecedor,Código,Descrição,Unidade,Qtd\n1,Sul,A,Caixa,UN,4\n");
  assert.equal(pedidos[0].itens[0].quantidade, 4000);
});

test("aponta a coluna que falta e mostra as que existem", () => {
  assert.throws(() => lerPedidos("pedido;sku\n1;A\n"), /Falta a coluna fornecedor, descricao, unidade, quantidade\. O arquivo tem: pedido, sku/);
});

test("mostra a linha certa de cada erro, mesmo com linhas vazias e quebras dentro de aspas", () => {
  const { erros } = lerPedidos(`${cabecalho}\n4501;Sul;A;"Caixa\ngrande";un;10\n4501;Sul;A;Caixa;un;5\n4501;Sul;B;Fita;un;zero\n4501;Sul;C;Fita\n`);
  assert.deepEqual(erros.map((erro) => erro.linha), [5, 6, 7, 7]);
  assert.match(erros[0].mensagem, /já está no pedido 4501, na linha 3/);
  assert.match(erros[1].mensagem, /"zero" não é uma quantidade/);
  assert.match(erros[2].mensagem, /4 colunas e o cabeçalho tem 6/);
});

test("recusa SKU que o Excel converteu para notação científica", () => {
  const { erros } = lerProdutos("sku;descricao;unidade\n7,89123E+12;Caixa;un\n");
  assert.match(erros[0].mensagem, /alterado pelo Excel/);
});

test("produto repetido no arquivo é erro", () => {
  const { erros } = lerProdutos("sku;descricao;unidade\na1;Caixa;un\nA1;Caixa;un\n");
  assert.match(erros[0].mensagem, /já apareceu na linha 2/);
});

test("só a coluna de quantidade define o separador decimal, e valor ambíguo é recusado", () => {
  const { pedidos } = lerPedidos(`${cabecalho}1;Sul;A;Etiqueta 10.5;kg;1.500\n`);
  assert.equal(pedidos[0].itens[0].quantidade, 1_500_000);
  const { erros } = lerPedidos(`${cabecalho.replaceAll(";", ",")}1,Sul,A,Cola,kg,2.125\n`);
  assert.match(erros[0].mensagem, /ambíguo/);
});
