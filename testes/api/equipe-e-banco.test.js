import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBanco, transacao } from "../../servidor/banco.js";
import { criarDemonstracao } from "../../servidor/demonstracao.js";
import { chave, contar, exemplo, ligar, pedidoLiberado } from "./apoio.js";

test("duas pessoas logadas veem e contam a mesma conferência", async (t) => {
  const { entrar } = await ligar(t);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  const { id } = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "10"]]);
  assert.equal((await ana("GET", `/conferencias/${id}`)).corpo.lancamentos[0].usuario, "Bruno");
  await Promise.all([ana, bruno].map((quem) => quem("POST", `/conferencias/${id}/lancamentos`, { sku: "CX-B", quantidade: "10", chave: chave() })));
  for (const quem of [ana, bruno]) assert.equal((await quem("GET", `/conferencias/${id}`)).corpo.itens.find((item) => item.sku === "CX-B").recebido, 20_000);
});

test("edição com versão antiga é recusada e diz quem mudou", async (t) => {
  const { entrar } = await ligar(t);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  const { corpo: visto } = await bruno("POST", "/pedidos", { numero: "1", fornecedor: "Sul", itens: exemplo });
  assert.equal((await ana("PUT", `/pedidos/${visto.id}`, { ...visto, observacoes: "da Ana", itens: exemplo })).status, 200);
  const conflito = await bruno("PUT", `/pedidos/${visto.id}`, { ...visto, observacoes: "do Bruno", itens: exemplo });
  assert.equal(conflito.status, 409);
  assert.match(conflito.corpo.mensagem, /Ana alterou este pedido/);
  assert.equal((await ana("GET", `/pedidos/${visto.id}`)).corpo.observacoes, "da Ana");
});

test("encerrar com contagem que mudou é conflito, não aprovação", async (t) => {
  const { entrar } = await ligar(t);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  const vista = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "15"], ["CX-B", "20"], ["FT-C", "100"]]);
  await ana("POST", `/conferencias/${vista.id}/lancamentos`, { sku: "CX-A", quantidade: "1", chave: chave() });
  const resposta = await bruno("POST", `/conferencias/${vista.id}/encerrar`, { versao: vista.versao });
  assert.equal(resposta.status, 409);
  assert.match(resposta.corpo.mensagem, /Ana alterou esta conferência/);
});

test("só uma conferência é aberta quando duas pessoas clicam juntas", async (t) => {
  const { entrar, banco } = await ligar(t);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  const pedido = await pedidoLiberado(ana);
  const respostas = await Promise.all([ana, bruno].map((quem) => quem("POST", `/pedidos/${pedido.id}/conferencias`, { versao: pedido.versao })));
  assert.deepEqual(respostas.map((resposta) => resposta.status).sort(), [201, 409]);
  assert.throws(() => banco().prepare("INSERT INTO conferencias (pedido_id, numero, responsavel_id, iniciada_em) VALUES (?, 2, 1, 'x')").run(pedido.id), /UNIQUE/);
});

test("reiniciar o servidor preserva pedido, contagem, histórico e sessão", async (t) => {
  const { entrar, reiniciar } = await ligar(t);
  const bruno = await entrar("bruno");
  const antes = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "14"], ["CX-B", "22"]]);
  await reiniciar();
  const { corpo: depois } = await bruno("GET", `/conferencias/${antes.id}`);
  delete antes.aviso;
  assert.deepEqual(depois, antes);
});

test("histórico, lançamentos e resultado não podem ser alterados nem apagados", async (t) => {
  const { entrar, banco } = await ligar(t);
  const bruno = await entrar("bruno");
  const aberta = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "15"], ["CX-B", "20"], ["FT-C", "100"]]);
  await bruno("POST", `/conferencias/${aberta.id}/encerrar`, { versao: aberta.versao });
  for (const sql of ["UPDATE historico SET descricao = 'x'", "DELETE FROM historico", "UPDATE lancamentos SET quantidade = 1", "DELETE FROM lancamentos", "UPDATE resultado_itens SET sku = 'x'", "DELETE FROM resultado_itens"]) {
    assert.throws(() => banco().exec(sql), /não pode ser/, sql);
  }
});

test("relatório antigo não muda quando o cadastro do produto muda", async (t) => {
  const { entrar, banco } = await ligar(t);
  const bruno = await entrar("bruno");
  const aberta = await contar(bruno, await pedidoLiberado(bruno), [["CX-A", "15"], ["CX-B", "20"], ["FT-C", "100"]]);
  await bruno("POST", `/conferencias/${aberta.id}/encerrar`, { versao: aberta.versao });
  banco().exec("UPDATE produtos SET descricao = 'Outro nome' WHERE sku = 'CX-A'");
  assert.equal((await bruno("GET", `/conferencias/${aberta.id}`)).corpo.itens[0].descricao, "Caixa A");
});

test("transação desfaz tudo quando algo falha no meio", async (t) => {
  const { banco } = await ligar(t);
  assert.throws(() => transacao(banco(), () => {
    banco().exec("INSERT INTO fornecedores (nome) VALUES ('Pela metade')");
    throw new Error("queda");
  }), /queda/);
  assert.equal(banco().prepare("SELECT COUNT(*) total FROM fornecedores").get().total, 0);
});

test("migrações rodam uma vez e um banco mais novo é recusado", (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "clarity-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, "m.db");
  abrirBanco(caminho).close();
  const db = abrirBanco(caminho);
  assert.deepEqual(db.prepare("SELECT arquivo FROM migracoes").all().map((linha) => linha.arquivo), ["001_inicial.sql"]);
  db.exec("INSERT INTO migracoes VALUES ('999_futura.sql', 'x')");
  db.close();
  assert.throws(() => abrirBanco(caminho), /versão mais nova/);
});

test("login: sem sessão nada é lido, senha errada trava e usuário desativado sai", async (t) => {
  const { cliente, entrar } = await ligar(t);
  const estranho = cliente();
  assert.equal((await estranho("GET", "/pedidos")).status, 401);
  assert.equal((await estranho("POST", "/instalacao", { nome: "X", login: "invasor", senha: "senha-longa" })).status, 403);
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  assert.equal((await bruno("GET", "/usuarios")).status, 403);
  const lista = (await ana("GET", "/usuarios")).corpo;
  assert.equal(JSON.stringify(lista).includes("senha"), false);
  const [idAna, idBruno] = ["ana", "bruno"].map((login) => lista.find((usuario) => usuario.login === login).id);
  assert.match((await ana("PATCH", `/usuarios/${idAna}`, { papel: "operador" })).corpo.mensagem, /único responsável/);
  await ana("PATCH", `/usuarios/${idBruno}`, { ativo: false });
  assert.equal((await bruno("GET", "/pedidos")).status, 401);
  for (let i = 0; i < 5; i += 1) assert.equal((await estranho("POST", "/entrar", { login: "ana", senha: "errada" })).status, 401);
  assert.equal((await estranho("POST", "/entrar", { login: "ana", senha: "senha-de-teste" })).status, 429);
});

test("CSV: prévia não grava, arquivo com erro não importa nada e o exemplo entra inteiro", async (t) => {
  const { entrar, banco } = await ligar(t);
  const bruno = await entrar("bruno");
  const texto = readFileSync(new URL("../../publico/exemplos/pedidos-exemplo.csv", import.meta.url), "utf8");
  const total = () => banco().prepare("SELECT COUNT(*) total FROM pedidos").get().total;

  const previa = (await bruno("POST", "/importacao/pedidos", { texto })).corpo;
  assert.deepEqual(previa.erros, []);
  assert.equal(total(), 0);

  const quebrado = texto.replace(";15", ";quinze");
  const recusa = await bruno("POST", "/importacao/pedidos", { texto: quebrado, confirmar: true });
  assert.equal(recusa.status, 422);
  assert.deepEqual(recusa.corpo.erros, [{ linha: 2, mensagem: '"quinze" não é uma quantidade.' }]);
  assert.equal(total(), 0);
  assert.match((await bruno("POST", "/importacao/pedidos", { texto: "a;b\n1;2" })).corpo.mensagem, /Falta a coluna/);

  assert.equal((await bruno("POST", "/importacao/pedidos", { texto, confirmar: true })).corpo.importados, previa.pedidos.length);
  assert.equal(total(), previa.pedidos.length);
  assert.match((await bruno("POST", "/importacao/pedidos", { texto })).corpo.erros[0].mensagem, /já existe/);

  const produtos = readFileSync(new URL("../../publico/exemplos/produtos-exemplo.csv", import.meta.url), "utf8");
  assert.ok((await bruno("POST", "/importacao/produtos", { texto: produtos, confirmar: true })).corpo.importados > 0);
  assert.equal((await bruno("POST", "/importacao/produtos", { texto: produtos, confirmar: true })).corpo.importados, 0);
});

test("dados de demonstração mostram cada status e não se repetem", async () => {
  const db = abrirBanco(":memory:");
  await criarDemonstracao(db);
  await criarDemonstracao(db);
  assert.deepEqual(db.prepare("SELECT status FROM conferencias ORDER BY id").all().map((linha) => linha.status), ["aprovada", "parcial", "reprovada", "em_revisao"]);
  assert.equal(db.prepare("SELECT COUNT(*) total FROM pedidos").get().total, 7);
  db.close();
});

test("tentativas de senha simultâneas também respeitam o limite", async (t) => {
  const { cliente } = await ligar(t);
  const respostas = await Promise.all(Array.from({ length: 12 }, () => cliente()("POST", "/entrar", { login: "simultaneo", senha: "errada" })));
  assert.deepEqual([401, 429].map((status) => respostas.filter((resposta) => resposta.status === status).length), [5, 7]);
});

test("a fila mostra o pedido mais antigo mesmo com centenas de pedidos novos", async (t) => {
  const { entrar } = await ligar(t);
  const bruno = await entrar("bruno");
  await pedidoLiberado(bruno, "ANTIGO");
  for (let i = 0; i < 201; i += 1) await bruno("POST", "/pedidos", { numero: `N${i}`, fornecedor: "Sul", itens: [{ sku: "CX-A", quantidade: "1" }] });
  assert.deepEqual((await bruno("GET", "/pedidos?status=a_conferir")).corpo.map((pedido) => pedido.numero), ["ANTIGO"]);
});
