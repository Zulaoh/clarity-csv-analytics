import { api, novaChave } from "../api.js";
import { STATUS_CONFERENCIA } from "../regras/conferencia.js";
import { formatarQuantidade, normalizarSku } from "../regras/quantidade.js";
import { avisar, cabecalho, campo, comSinal, dataHora, dialogo, el, historico, link, ocupar, pedirMotivo, plural, quantidade, seletorUnidade, situacao, statusConferencia, tabela } from "../ui.js";
import { produto } from "./pedidos.js";

const ATUALIZAR_MS = 4000;

export async function telaConferencia({ usuario, parametros: [id], aoSair, recarregar }) {
  let atual = await api("GET", `/conferencias/${id}`);
  const contando = atual.status === "em_andamento";
  const aberta = contando || atual.status === "em_revisao";
  const responsavel = usuario.papel === "responsavel";
  const enviar = (rota, corpo) => api("POST", `/conferencias/${id}/${rota}`, corpo);
  const partes = Object.fromEntries(["resumo", "itens", "trocas", "lancamentos", "historico"].map((nome) => [nome, el("div", { class: `parte-${nome}` })]));
  const nomeDe = (produtoId) => atual.itens.find((item) => item.produtoId === produtoId)?.sku ?? "";

  /** Redesenha só os dados. O formulário não é recriado, então ninguém perde o que está digitando. */
  function mostrar(novo, destaque) {
    if (novo.status !== atual.status) return recarregar();
    atual = novo;
    const { resumo } = atual;
    partes.resumo.replaceChildren(el("p", { class: `placar ${resumo.divergencias ? "divergente" : ""}` },
      el("strong", {}, resumo.divergencias ? plural(resumo.divergencias, "divergência", "divergências") : resumo.pendentes ? "Nenhuma divergência até agora" : "Tudo certo"),
      ` em ${plural(resumo.total, "produto", "produtos")}${resumo.pendentes ? `, ${resumo.pendentes} sem lançamento` : ""}`));
    partes.itens.replaceChildren(tabela("Comparação entre esperado e recebido",
      [{ titulo: "Produto" }, { titulo: "Esperado", numero: true }, { titulo: "Recebido", numero: true }, { titulo: "Diferença", numero: true }, { titulo: "Situação" }],
      atual.itens.map((item) => ({
        id: item.sku,
        classe: `linha-${item.situacao}${item.sku === destaque ? " recente" : ""}`,
        celulas: [produto(item), quantidade(item.esperado, item.unidade), quantidade(item.recebido, item.recebido === null ? "" : item.unidade), comSinal(item.diferenca), situacao(item.situacao)],
      })), { classe: "comparacao", vazio: atual.status === "cancelada" ? "A conferência foi cancelada antes de ter um resultado." : "Nenhum produto para conferir." }));
    desenharTrocas();
    partes.lancamentos.replaceChildren(atual.lancamentos.length
      ? el("ol", { class: "lancamentos" }, atual.lancamentos.map((item) => el("li", { class: (item.estornado || item.estornaId) && "estornado" },
          el("span", {}, el("strong", {}, `${formatarQuantidade(item.quantidade).replace("-", "−")} ${item.unidade}`), ` ${item.sku}`, item.estornaId ? " (estorno)" : item.estornado ? " (estornado)" : ""),
          el("small", {}, item.usuario, ", ", dataHora(item.criadoEm)),
          contando && !item.estornado && !item.estornaId && el("button", { type: "button", class: "quiet", "aria-label": `Estornar ${formatarQuantidade(item.quantidade)} ${item.unidade} de ${item.sku}`, onclick: (evento) => ocupar(evento.currentTarget, async () => {
            mostrar(await enviar("estornos", { lancamentoId: item.id, chave: novaChave() }), item.sku);
            avisar(`Estorno de ${item.sku} feito.`);
          }) }, "Estornar"))))
      : el("p", { class: "vazio" }, "Nenhum lançamento ainda."));
    partes.historico.replaceChildren(historico(atual.historico));
  }

  function desenharTrocas() {
    const faltas = atual.itens.filter((item) => item.situacao === "falta");
    const inesperados = atual.itens.filter((item) => item.situacao === "nao_solicitado");
    const podeAssociar = aberta && inesperados.some((item) => faltas.some((falta) => falta.unidade === item.unidade));
    partes.trocas.replaceChildren(...[
      ...atual.trocas.map((troca) => el("p", { class: "troca confirmada" }, el("span", {}, el("strong", {}, "Troca confirmada: "), `${formatarQuantidade(troca.quantidade)} de ${nomeDe(troca.recebidoId)} no lugar de ${nomeDe(troca.esperadoId)}. ${troca.motivo} (${troca.usuario})`),
        aberta && el("button", { type: "button", class: "quiet", onclick: (evento) => ocupar(evento.currentTarget, async () => mostrar(await api("DELETE", `/conferencias/${id}/trocas/${troca.id}`))) }, "Desfazer"))),
      ...atual.sugestoes.map((pista) => el("p", { class: "troca" }, el("span", {}, `${nomeDe(pista.recebidoId)} pode ter vindo no lugar de ${nomeDe(pista.esperadoId)}?`), el("button", { type: "button", onclick: () => associar(faltas, inesperados, pista) }, "Associar como troca"))),
      podeAssociar && !atual.sugestoes.length && !atual.trocas.length && el("p", { class: "troca" }, el("span", {}, "Um produto veio no lugar de outro?"), el("button", { type: "button", onclick: () => associar(faltas, inesperados) }, "Associar troca")),
    ].filter(Boolean));
  }

  function associar(faltas, inesperados, pista = {}) {
    const seletor = (nome, itens, valor) => { const no = el("select", { name: nome }, itens.map((item) => el("option", { value: item.produtoId }, `${item.sku}, ${item.descricao} (${comSinal(item.diferenca)} ${item.unidade})`))); if (valor) no.value = valor; return no; };
    dialogo({
      titulo: "Associar como troca", confirmar: "Confirmar troca",
      corpo: [
        el("p", {}, "A falta e o produto não solicitado continuam no relatório. A troca só explica a relação entre eles."),
        campo("Produto que faltou", seletor("esperadoId", faltas, pista.esperadoId)),
        campo("Produto que veio no lugar", seletor("recebidoId", inesperados, pista.recebidoId)),
        campo("Quantidade trocada", el("input", { name: "quantidade", inputmode: "decimal", autocomplete: "off", required: true, value: pista.quantidade ? formatarQuantidade(pista.quantidade) : "" })),
        campo("Como você sabe?", el("textarea", { name: "motivo", rows: 2, required: true }), "Exemplo: a nota fiscal cita a substituição."),
      ],
      enviar: async (dados) => mostrar(await enviar("trocas", dados)),
    });
  }

  function formularioDeLancamento() {
    const sku = el("input", { name: "sku", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", list: "esperados", required: true, autofocus: true });
    const qtd = el("input", { name: "quantidade", inputmode: "decimal", autocomplete: "off", required: true });
    const descricao = el("input", { name: "descricao", autocomplete: "off" });
    const unidade = seletorUnidade("un", { name: "unidade" });
    const novo = el("div", { class: "produto-novo", hidden: true }, el("p", {}, "Este SKU não está cadastrado. Confira o código ou descreva o produto."), campo("Descrição", descricao), campo("Unidade", unidade));
    const erro = el("p", { class: "erro", role: "alert", hidden: true });
    const botao = el("button", { type: "submit", class: "primary" }, "Lançar");
    // Repetir o mesmo envio usa a mesma chave: se a rede caiu depois de salvar, não conta de novo.
    let tentativa = {};
    const falhar = (mensagem, controle) => { erro.textContent = mensagem; erro.hidden = false; controle.focus(); controle.select?.(); };
    sku.addEventListener("input", () => { novo.hidden = true; descricao.required = false; erro.hidden = true; });
    // O leitor de código de barras termina com Enter: vai para a quantidade em vez de enviar.
    sku.addEventListener("keydown", (evento) => { if (evento.key === "Enter" && !qtd.value) { evento.preventDefault(); if (sku.value.trim()) qtd.focus(); } });
    const formulario = el("form", { class: "lancar" }, campo("SKU", sku), campo("Quantidade", qtd), botao, novo, erro, el("datalist", { id: "esperados" }, atual.itens.map((item) => el("option", { value: item.sku }, item.descricao))));
    formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      if (botao.disabled) return;
      const dados = { sku: normalizarSku(sku.value), quantidade: qtd.value.trim(), ...(novo.hidden ? {} : { descricao: descricao.value, unidade: unidade.value }) };
      const assinatura = JSON.stringify(dados);
      if (tentativa.assinatura !== assinatura) tentativa = { assinatura, chave: novaChave() };
      botao.disabled = true;
      erro.hidden = true;
      try {
        const resposta = await enviar("lancamentos", { ...dados, chave: tentativa.chave });
        tentativa = {};
        mostrar(resposta, dados.sku);
        if (resposta.aviso) avisar(resposta.aviso);
        formulario.reset();
        novo.hidden = true;
        descricao.required = false;
        sku.focus();
      } catch (falha) {
        if (falha.codigo === "sku_desconhecido") { novo.hidden = false; descricao.required = true; descricao.focus(); }
        else falhar(falha.message, falha.status === 422 ? qtd : botao);
      } finally { botao.disabled = false; }
    });
    return formulario;
  }

  function encerrar() {
    const vista = atual;
    const pendentes = vista.itens.filter((item) => item.situacao === "pendente");
    dialogo({
      titulo: "Encerrar a contagem?", confirmar: pendentes.length ? "Não vieram, encerrar" : "Encerrar contagem", perigo: Boolean(pendentes.length),
      corpo: [
        pendentes.length
          ? el("div", {}, el("p", {}, `${plural(pendentes.length, "produto não tem", "produtos não têm")} lançamento. Ao encerrar, você confirma que não ${pendentes.length === 1 ? "veio" : "vieram"}:`), el("ul", { class: "lista" }, pendentes.map((item) => el("li", {}, `${item.descricao} (${item.sku}), esperado ${quantidade(item.esperado, item.unidade)}`))))
          : el("p", {}, vista.resumo.divergencias ? `${plural(vista.resumo.divergencias, "divergência vai", "divergências vão")} para um responsável decidir.` : "Tudo bate com o pedido. O recebimento será aprovado."),
        campo("Observações", el("textarea", { name: "observacoes", rows: 3 }, vista.observacoes), "Opcional. Sai no relatório."),
      ],
      enviar: async ({ observacoes }) => mostrar(await enviar("encerrar", { versao: vista.versao, ausentes: pendentes.map((item) => item.produtoId), observacoes })),
    });
  }

  function decisao() {
    if (!responsavel) return el("p", { class: "decisao" }, "A contagem terminou com divergência. Um responsável precisa decidir.");
    const temFalta = atual.itens.some((item) => item.situacao === "falta");
    const opcao = (valor, nome, explicacao, bloqueada) => el("label", { class: "opcao" }, el("input", { type: "radio", name: "decisao", value: valor, required: true, disabled: bloqueada }), el("span", {}, el("strong", {}, nome), el("small", {}, explicacao)));
    const formulario = el("form", { class: "decisao" }, el("h2", {}, "Decisão"),
      el("fieldset", {}, el("legend", { class: "sr-only" }, "O que fazer com a carga"),
        opcao("aprovada", "Aprovar com divergência", "Aceita o que chegou e conclui o pedido. O que faltou não é mais esperado."),
        opcao("parcial", "Receber parcialmente", temFalta ? "Aceita o que chegou e mantém o saldo aberto para outra entrega." : "Indisponível: nada faltou nesta entrega.", !temFalta),
        opcao("reprovada", "Reprovar", "Recusa a carga inteira. Nada é abatido do pedido.")),
      campo("Motivo", el("textarea", { name: "motivo", rows: 2, required: true })),
      el("div", { class: "acoes" }, el("button", { type: "submit", class: "primary" }, "Registrar decisão"),
        el("button", { type: "button", onclick: () => pedirMotivo("Voltar para a contagem?", "Os lançamentos continuam e a equipe pode corrigir.", "Reabrir contagem", async (motivo) => mostrar(await enviar("reabrir", { versao: atual.versao, motivo }))) }, "Reabrir contagem")));
    formulario.addEventListener("submit", (evento) => {
      evento.preventDefault();
      ocupar(formulario.querySelector(".primary"), async () => mostrar(await enviar("decidir", { versao: atual.versao, ...Object.fromEntries(new FormData(formulario)) })));
    });
    return formulario;
  }

  const cancelar = () => pedirMotivo("Cancelar esta conferência?", "Use quando ela foi aberta por engano. A contagem não vale e o pedido volta para a fila.", "Cancelar conferência", async (motivo) => mostrar(await enviar("cancelar", { versao: atual.versao, motivo })));
  const dado = (nome, valor) => valor && el("div", {}, el("dt", {}, nome), el("dd", {}, valor));

  mostrar(atual);
  if (aberta) {
    const relogio = setInterval(async () => {
      if (document.hidden) return;
      try {
        const novo = await api("GET", `/conferencias/${id}`);
        // Uma leitura que saiu antes do último lançamento pode chegar depois dele: nunca volta no tempo.
        if (novo.versao <= atual.versao) return;
        const [ultimo] = novo.historico;
        if (ultimo.usuario !== usuario.nome) avisar(`${ultimo.usuario}: ${ultimo.descricao}`);
        mostrar(novo);
      } catch { /* a próxima leitura tenta de novo; ao lançar, a pessoa vê o erro */ }
    }, ATUALIZAR_MS);
    aoSair(() => clearInterval(relogio));
  }

  return el("div", { class: contando ? "contagem" : "relatorio" },
    cabecalho(contando ? `Conferir pedido ${atual.pedido}` : `Recebimento do pedido ${atual.pedido}`,
      el("span", { class: "meta" }, contando && atual.fornecedor, statusConferencia(atual)),
      aberta && responsavel && el("button", { type: "button", onclick: cancelar }, "Cancelar conferência"),
      !contando && el("a", { class: "botao", href: `api/conferencias/${id}/relatorio.csv` }, "Exportar CSV"),
      !contando && el("button", { type: "button", onclick: () => print() }, "Imprimir"),
      contando && el("button", { type: "button", onclick: encerrar }, "Encerrar contagem")),
    contando && formularioDeLancamento(),
    !contando && el("dl", { class: "dados" },
      dado("Fornecedor", atual.fornecedor), dado("Pedido", link(atual.pedido, `#/pedidos/${atual.pedidoId}`, "")), dado("Conferência", String(atual.numero)), dado("Conferido por", atual.responsavel),
      dado("Início", dataHora(atual.iniciadaEm)), dado("Fim da contagem", dataHora(atual.encerradaEm)), dado(atual.status === "cancelada" ? "Cancelada por" : "Decidido por", atual.motivo && atual.decididaPor), dado("Data da decisão", atual.motivo && dataHora(atual.finalizadaEm)),
      dado("Motivo", atual.motivo), dado("Observações", atual.observacoes), dado("Status final", STATUS_CONFERENCIA[atual.status] && !aberta && statusConferencia(atual))),
    atual.status !== "cancelada" && partes.resumo, partes.itens, partes.trocas,
    atual.status === "em_revisao" && decisao(),
    el("div", { class: "colunas nao-imprimir" }, el("section", {}, el("h2", {}, "Lançamentos"), partes.lancamentos), el("section", {}, el("h2", {}, "Histórico"), partes.historico)));
}
