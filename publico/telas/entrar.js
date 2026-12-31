import { api } from "../api.js";
import { campo, el } from "../ui.js";

export function telaEntrar({ instalar, demonstracao }, aoEntrar) {
  const erro = el("p", { class: "erro", role: "alert", hidden: true });
  const botao = el("button", { type: "submit", class: "primary" }, instalar ? "Criar e entrar" : "Entrar");
  const formulario = el("form", { class: "entrar" },
    el("p", { class: "marca" }, "Clarity ", el("span", {}, "Recebimento")),
    el("h1", { tabindex: "-1" }, instalar ? "Crie o primeiro usuário" : "Entrar"),
    instalar && el("p", {}, "Ele será responsável: decide divergências e cadastra a equipe."),
    demonstracao && el("p", {}, "Dados fictícios. Use ", el("strong", {}, "ana"), " (responsável) ou ", el("strong", {}, "bruno"), " (operador), com a senha ", el("strong", {}, "demonstracao"), "."),
    instalar && campo("Nome", el("input", { name: "nome", autocomplete: "name", required: true, autofocus: true })),
    campo("Usuário", el("input", { name: "login", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true, autofocus: !instalar })),
    campo("Senha", el("input", { name: "senha", type: "password", autocomplete: instalar ? "new-password" : "current-password", required: true }), instalar && "Pelo menos 8 caracteres."),
    erro, botao);
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botao.disabled) return;
    botao.disabled = true;
    try {
      await api("POST", instalar ? "/instalacao" : "/entrar", Object.fromEntries(new FormData(formulario)));
      await aoEntrar();
    } catch (falha) {
      erro.textContent = falha.message;
      erro.hidden = false;
    } finally { botao.disabled = false; }
  });
  return formulario;
}
