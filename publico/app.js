import { api } from "./api.js";
import { avisar, cabecalho, el, link } from "./ui.js";
import { telaEntrar } from "./telas/entrar.js";
import { telaVisaoGeral } from "./telas/visao-geral.js";
import { telaPedidos, telaPedido, telaFormulario } from "./telas/pedidos.js";
import { telaConferencia } from "./telas/conferencia.js";
import { telaHistorico } from "./telas/historico.js";
import { telaImportar } from "./telas/importar.js";
import { telaProdutos } from "./telas/produtos.js";
import { telaEquipe } from "./telas/equipe.js";

const ROTAS = [
  [/^$/, telaVisaoGeral, "Visão geral"],
  [/^pedidos$/, telaPedidos, "Pedidos"],
  [/^pedidos\/novo$/, telaFormulario, "Novo pedido"],
  [/^pedidos\/(\d+)$/, telaPedido, "Pedido"],
  [/^pedidos\/(\d+)\/editar$/, telaFormulario, "Editar pedido"],
  [/^conferencias\/(\d+)$/, telaConferencia, "Conferência"],
  [/^historico$/, telaHistorico, "Histórico"],
  [/^importar\/(pedidos|produtos)$/, telaImportar, "Importar CSV"],
  [/^produtos$/, telaProdutos, "Produtos"],
  [/^equipe$/, telaEquipe, "Equipe"],
];
const MENU = [["", "Visão geral"], ["pedidos", "Pedidos"], ["historico", "Histórico"], ["produtos", "Produtos"]];

const conteudo = document.getElementById("conteudo");
let sessao;
let sair = [];
let abertura = 0;

const rotaAtual = () => location.hash.replace(/^#\/?/, "").split("?")[0];

async function navegar() {
  const vez = ++abertura;
  for (const limpar of sair) limpar();
  sair = [];
  for (const caixa of document.querySelectorAll("dialog")) caixa.close();
  if (!sessao.usuario) return mostrar(telaEntrar(sessao, iniciar), "Entrar");
  const rota = rotaAtual();
  const [padrao, tela, titulo] = ROTAS.find(([teste]) => teste.test(rota)) ?? [];
  desenharTopo(rota);
  if (!tela) return mostrar(el("div", {}, cabecalho("Página não encontrada", "O endereço não existe.", link("Ir para a visão geral", "#/"))), "Página não encontrada");
  conteudo.setAttribute("aria-busy", "true");
  const limpezas = [];
  try {
    const no = await tela({ usuario: sessao.usuario, parametros: padrao.exec(rota).slice(1), aoSair: (limpar) => limpezas.push(limpar), recarregar: navegar });
    // A pessoa já foi para outra tela enquanto esta carregava.
    if (vez !== abertura) return limpezas.forEach((limpar) => limpar());
    sair = limpezas;
    mostrar(no, titulo);
  } catch (erro) {
    if (vez !== abertura || erro.status === 401) return;
    mostrar(el("div", {}, cabecalho("Não foi possível abrir", erro.message, el("button", { type: "button", onclick: navegar }, "Tentar de novo"))), "Erro");
  }
}

function mostrar(no, titulo) {
  conteudo.removeAttribute("aria-busy");
  conteudo.replaceChildren(no);
  document.title = `${titulo} · Clarity Recebimento`;
  (no.querySelector("[autofocus]") ?? no.querySelector("h1"))?.focus({ preventScroll: true });
}

function desenharTopo(rota) {
  const secao = rota.split("/")[0].replace(/conferencias|importar/, "pedidos");
  const item = ([endereco, nome]) => el("a", { href: `#/${endereco}`, "aria-current": secao === endereco && "page" }, nome);
  document.getElementById("topo").replaceChildren(
    el("div", { class: "faixa" },
      el("a", { class: "marca", href: "#/" }, "Clarity ", el("span", {}, "Recebimento")),
      el("nav", { "aria-label": "Principal" }, MENU.map(item), sessao.usuario.papel === "responsavel" && item(["equipe", "Equipe"]), el("a", { href: "estoque/" }, "Estoque")),
      el("div", { class: "conta" }, el("span", {}, sessao.usuario.nome), el("button", { type: "button", class: "quiet", onclick: encerrarSessao }, "Sair"))),
    sessao.demonstracao ? el("p", { class: "demonstracao" }, "Demonstração: todos os pedidos, produtos e pessoas são fictícios.") : "");
}

async function encerrarSessao() {
  try { await api("POST", "/sair"); } catch (erro) { return avisar(erro.message, "erro"); }
  location.hash = "#/";
  iniciar();
}
async function iniciar() {
  try {
    sessao = await api("GET", "/sessao");
    if (!sessao.usuario) document.getElementById("topo").replaceChildren();
    navegar();
  } catch (erro) {
    mostrar(el("div", {}, cabecalho("Sem conexão", erro.message, el("button", { type: "button", onclick: iniciar }, "Tentar de novo"))), "Sem conexão");
  }
}

addEventListener("hashchange", () => { if (sessao) navegar(); });
addEventListener("sessao-encerrada", () => {
  if (!sessao?.usuario) return;
  avisar("Sua sessão terminou. Entre de novo.", "erro");
  iniciar();
});
document.querySelector(".skip").addEventListener("click", (evento) => { evento.preventDefault(); conteudo.focus(); });

try {
  const tema = localStorage.getItem("clarity-theme");
  if (tema) document.documentElement.dataset.theme = tema;
} catch { /* sem armazenamento: segue o tema do sistema */ }
iniciar();
