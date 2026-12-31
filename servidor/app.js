import { fileURLToPath } from "node:url";
import express from "express";
import * as conferencias from "./conferencias.js";
import { Falha } from "./falha.js";
import { atividadesRecentes } from "./historico.js";
import { importarPedidos, importarProdutos } from "./importacao.js";
import * as pedidos from "./pedidos.js";
import { relatorioCsv } from "./relatorio.js";
import * as usuarios from "./usuarios.js";

const PUBLICO = fileURLToPath(new URL("../publico", import.meta.url));
const COOKIE = "clarity_sessao";

export function criarApp(db, { demonstracao = false } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "Cache-Control": "no-cache",
    });
    next();
  });

  const api = express.Router();
  // Só JSON é aceito. Com o cookie SameSite, isso impede que outro site envie formulários em nome do usuário.
  api.use(express.json({ limit: "5mb" }));
  api.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method) && !req.is("json")) throw new Falha(415, "Envie os dados em JSON.");
    req.token = new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`).exec(req.headers.cookie ?? "")?.[1];
    req.usuario = usuarios.usuarioDaSessao(db, req.token);
    next();
  });

  const iniciarSessao = async (res, dados) => {
    const { token, validade, usuario } = await usuarios.entrar(db, dados);
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: "strict", maxAge: validade }).json({ usuario });
  };
  api.get("/sessao", (req, res) => res.json({ usuario: req.usuario, instalar: !usuarios.temUsuario(db), demonstracao }));
  api.post("/instalacao", async (req, res) => {
    await usuarios.criarUsuario(db, { ...req.body, papel: "responsavel" }, null);
    await iniciarSessao(res, req.body);
  });
  api.post("/entrar", (req, res) => iniciarSessao(res, req.body ?? {}));
  api.post("/sair", (req, res) => {
    if (req.token) usuarios.sair(db, req.token);
    res.clearCookie(COOKIE).json({});
  });

  api.use((req, res, next) => {
    if (!req.usuario) throw new Falha(401, "Entre para continuar.");
    next();
  });
  const responsavel = (req, res, next) => {
    if (req.usuario.papel !== "responsavel") throw new Falha(403, "Só um responsável pode fazer isso.");
    next();
  };
  const id = (req) => Number(req.params.id) || 0;

  api.get("/visao-geral", (req, res) => res.json({ ...conferencias.visaoGeral(db), atividades: atividadesRecentes(db) }));
  api.get("/fornecedores", (req, res) => res.json(db.prepare("SELECT nome FROM fornecedores ORDER BY nome").all()));
  api.get("/produtos", (req, res) => res.json(db.prepare("SELECT sku, descricao, unidade FROM produtos ORDER BY sku LIMIT 5000").all()));

  api.get("/pedidos", (req, res) => res.json(pedidos.listarPedidos(db, { busca: String(req.query.busca ?? ""), status: String(req.query.status ?? "") })));
  api.post("/pedidos", (req, res) => res.status(201).json(pedidos.criarPedido(db, req.body, req.usuario)));
  api.get("/pedidos/:id", (req, res) => res.json(pedidos.buscarPedido(db, id(req))));
  api.put("/pedidos/:id", (req, res) => res.json(pedidos.editarPedido(db, id(req), req.body, req.usuario)));
  api.post("/pedidos/:id/liberar", (req, res) => res.json(pedidos.liberarPedido(db, id(req), req.body, req.usuario)));
  api.post("/pedidos/:id/cancelar", responsavel, (req, res) => res.json(pedidos.cancelarPedido(db, id(req), req.body, req.usuario)));
  api.post("/pedidos/:id/conferencias", (req, res) => res.status(201).json(conferencias.iniciarConferencia(db, id(req), req.body, req.usuario)));

  api.get("/conferencias", (req, res) => {
    const filtro = (nome) => String(req.query[nome] ?? "");
    res.json(conferencias.listarConferencias(db, { busca: filtro("busca"), status: filtro("status"), de: filtro("de"), ate: filtro("ate") }));
  });
  api.get("/conferencias/:id", (req, res) => res.json(conferencias.buscarConferencia(db, id(req))));
  api.get("/conferencias/:id/relatorio.csv", (req, res) => {
    const conferencia = conferencias.buscarConferencia(db, id(req));
    res.attachment(`recebimento-${conferencia.pedido}-${conferencia.numero}.csv`).type("text/csv").send(relatorioCsv(conferencia));
  });
  api.post("/conferencias/:id/lancamentos", (req, res) => res.status(201).json(conferencias.lancar(db, id(req), req.body, req.usuario)));
  api.post("/conferencias/:id/estornos", (req, res) => res.status(201).json(conferencias.estornar(db, id(req), req.body, req.usuario)));
  api.post("/conferencias/:id/trocas", (req, res) => res.status(201).json(conferencias.associar(db, id(req), req.body, req.usuario)));
  api.delete("/conferencias/:id/trocas/:troca", (req, res) => res.json(conferencias.desassociar(db, id(req), Number(req.params.troca) || 0, req.usuario)));
  api.post("/conferencias/:id/encerrar", (req, res) => res.json(conferencias.encerrar(db, id(req), req.body, req.usuario)));
  api.post("/conferencias/:id/decidir", responsavel, (req, res) => res.json(conferencias.decidir(db, id(req), req.body, req.usuario)));
  api.post("/conferencias/:id/reabrir", responsavel, (req, res) => res.json(conferencias.reabrir(db, id(req), req.body, req.usuario)));
  api.post("/conferencias/:id/cancelar", responsavel, (req, res) => res.json(conferencias.cancelar(db, id(req), req.body, req.usuario)));

  api.post("/importacao/pedidos", (req, res) => res.json(importarPedidos(db, req.body, req.usuario)));
  api.post("/importacao/produtos", (req, res) => res.json(importarProdutos(db, req.body, req.usuario)));

  api.get("/usuarios", responsavel, (req, res) => res.json(usuarios.listarUsuarios(db)));
  api.post("/usuarios", responsavel, async (req, res) => res.status(201).json(await usuarios.criarUsuario(db, req.body, req.usuario)));
  api.patch("/usuarios/:id", responsavel, async (req, res) => res.json(await usuarios.alterarUsuario(db, id(req), req.body, req.usuario)));
  api.use(() => { throw new Falha(404, "Endereço não encontrado."); });

  app.use("/api", api);
  app.use(express.static(PUBLICO));
  app.use((erro, req, res, next) => {
    if (res.headersSent) return next(erro);
    if (erro instanceof Falha) return res.status(erro.status).json({ mensagem: erro.message, ...erro.extras });
    if (erro.type === "entity.too.large") return res.status(413).json({ mensagem: "O arquivo passa de 5 MB. Divida em partes menores." });
    if (erro.type === "entity.parse.failed") return res.status(400).json({ mensagem: "O pedido enviado não é um JSON válido." });
    console.error(erro);
    res.status(500).json({ mensagem: "Erro interno. Nada foi salvo." });
  });
  return app;
}
