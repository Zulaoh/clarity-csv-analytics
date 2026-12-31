import { api } from "../api.js";
import { cabecalho, campo, dialogo, el, ocupar, tabela } from "../ui.js";

const PAPEIS = { operador: "Operador", responsavel: "Responsável" };
const seletorPapel = (valor) => { const no = el("select", { name: "papel" }, Object.entries(PAPEIS).map(([papel, nome]) => el("option", { value: papel }, nome))); no.value = valor; return no; };
const senha = (rotulo) => campo(rotulo, el("input", { name: "senha", type: "password", autocomplete: "new-password", minlength: 8, required: true }), "Pelo menos 8 caracteres.");

export async function telaEquipe({ usuario, recarregar }) {
  const equipe = await api("GET", "/usuarios");
  const alterar = async (id, dados) => { await api("PATCH", `/usuarios/${id}`, dados); recarregar(); };
  const novo = () => dialogo({
    titulo: "Novo usuário", confirmar: "Criar usuário",
    corpo: [campo("Nome", el("input", { name: "nome", required: true })), campo("Usuário", el("input", { name: "login", autocapitalize: "none", autocomplete: "off", required: true }), "Letras sem acento, números, ponto ou hífen."), campo("Papel", seletorPapel("operador"), "O operador conta. O responsável também decide divergências."), senha("Senha inicial")],
    enviar: async (dados) => { await api("POST", "/usuarios", dados); recarregar(); },
  });
  const acoes = (pessoa) => el("div", { class: "acoes" },
    el("button", { type: "button", "aria-label": `Papel de ${pessoa.nome}`, onclick: () => dialogo({ titulo: `Papel de ${pessoa.nome}`, confirmar: "Salvar", corpo: campo("Papel", seletorPapel(pessoa.papel)), enviar: (dados) => alterar(pessoa.id, dados) }) }, "Papel"),
    el("button", { type: "button", "aria-label": `Senha de ${pessoa.nome}`, onclick: () => dialogo({ titulo: `Nova senha de ${pessoa.nome}`, confirmar: "Trocar senha", corpo: [el("p", {}, "A pessoa precisará entrar de novo."), senha("Nova senha")], enviar: (dados) => alterar(pessoa.id, dados) }) }, "Senha"),
    pessoa.id !== usuario.id && el("button", { type: "button", "aria-label": `${pessoa.ativo ? "Desativar" : "Reativar"} ${pessoa.nome}`, onclick: (evento) => ocupar(evento.currentTarget, () => alterar(pessoa.id, { ativo: !pessoa.ativo })) }, pessoa.ativo ? "Desativar" : "Reativar"));
  return el("div", {}, cabecalho("Equipe", "Desativar tira o acesso, mas mantém o nome no histórico.", el("button", { type: "button", class: "primary", onclick: novo }, "Novo usuário")),
    tabela("Equipe", [{ titulo: "Nome" }, { titulo: "Usuário" }, { titulo: "Papel" }, { titulo: "Acesso" }, { titulo: "Ações" }], equipe.map((pessoa) => ({ celulas: [pessoa.nome, pessoa.login, PAPEIS[pessoa.papel], pessoa.ativo ? "Ativo" : "Desativado", acoes(pessoa)] }))));
}
