import { avisar, campo, el } from "../ui.js";

/**
 * Barra de filtros que mora no endereço: voltar no navegador e compartilhar o link mantêm a consulta.
 * `aoMudar` busca os dados e devolve a função que desenha; uma resposta atrasada é descartada.
 */
export async function filtros({ busca, status, datas = false, aoSair, aoMudar }) {
  const inicial = new URLSearchParams(location.hash.split("?")[1]);
  const texto = el("input", { type: "search", value: inicial.get("busca") ?? "", placeholder: busca, "aria-label": busca, autocomplete: "off" });
  const seletor = el("select", {}, el("option", { value: "" }, "Todas"), status.map(([valor, nome]) => el("option", { value: valor }, nome)));
  seletor.value = inicial.get("status") ?? "";
  const [de, ate] = ["de", "ate"].map((nome) => el("input", { type: "date", value: inicial.get(nome) ?? "" }));
  let vez = 0;
  let digitando;
  async function aplicar() {
    const minha = ++vez;
    const endereco = new URLSearchParams(Object.entries({ busca: texto.value.trim(), status: seletor.value, de: de.value, ate: ate.value }).filter(([, valor]) => valor));
    history.replaceState(null, "", `${location.hash.split("?")[0]}${endereco.size ? `?${endereco}` : ""}`);
    const consulta = new URLSearchParams(endereco);
    // O dia é o da pessoa; o banco guarda UTC. "Até" inclui o dia inteiro.
    if (de.value) consulta.set("de", new Date(`${de.value}T00:00`).toISOString());
    if (ate.value) { const fim = new Date(`${ate.value}T00:00`); fim.setDate(fim.getDate() + 1); consulta.set("ate", fim.toISOString()); }
    const desenhar = await aoMudar(consulta);
    if (minha === vez) desenhar();
  }
  aoSair(() => { clearTimeout(digitando); vez += 1; });
  const mudar = () => aplicar().catch((erro) => avisar(erro.message, "erro"));
  texto.addEventListener("input", () => { clearTimeout(digitando); digitando = setTimeout(mudar, 200); });
  for (const controle of [seletor, de, ate]) controle.addEventListener("change", mudar);
  await aplicar();
  return el("form", { class: "filtros", role: "search", onsubmit: (evento) => evento.preventDefault() }, el("div", { class: "campo busca" }, texto), campo("Situação", seletor), datas && [campo("De", de), campo("Até", ate)]);
}
