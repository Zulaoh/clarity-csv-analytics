import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarApp } from "../../servidor/app.js";
import { abrirBanco } from "../../servidor/banco.js";
import { criarUsuario } from "../../servidor/usuarios.js";

/** Servidor de verdade, em uma porta livre, com o banco em um arquivo temporário. */
export async function ligar(t) {
  const pasta = mkdtempSync(join(tmpdir(), "clarity-"));
  const caminho = join(pasta, "teste.db");
  let db, servidor;
  const subir = async () => {
    db = abrirBanco(caminho);
    servidor = await new Promise((pronto) => { const s = criarApp(db).listen(0, "127.0.0.1", () => pronto(s)); });
  };
  const descer = async () => {
    await new Promise((pronto) => { servidor.close(pronto); servidor.closeAllConnections(); });
    db.close();
  };
  await subir();
  t.after(async () => { await descer(); rmSync(pasta, { recursive: true, force: true }); });

  const cliente = () => {
    let cookie = "";
    return async (metodo, rota, corpo) => {
      const resposta = await fetch(`http://127.0.0.1:${servidor.address().port}/api${rota}`, {
        method: metodo,
        headers: { cookie, ...(metodo === "GET" ? {} : { "content-type": "application/json" }) },
        body: metodo === "GET" ? undefined : JSON.stringify(corpo ?? {}),
      });
      const novo = resposta.headers.get("set-cookie");
      if (novo) cookie = novo.split(";")[0];
      const texto = await resposta.text();
      return { status: resposta.status, corpo: resposta.headers.get("content-type")?.includes("json") ? JSON.parse(texto) : texto };
    };
  };
  const ana = await criarUsuario(db, { nome: "Ana", login: "ana", senha: "senha-de-teste", papel: "responsavel" }, null);
  await criarUsuario(db, { nome: "Bruno", login: "bruno", senha: "senha-de-teste", papel: "operador" }, ana);
  const entrar = async (login) => {
    const chamar = cliente();
    const { status } = await chamar("POST", "/entrar", { login, senha: "senha-de-teste" });
    if (status !== 200) throw new Error(`login de ${login}: ${status}`);
    return chamar;
  };
  return { cliente, entrar, banco: () => db, reiniciar: async () => { await descer(); await subir(); } };
}

let sequencia = 0;
export const chave = () => `chave-de-teste-${String(++sequencia).padStart(6, "0")}`;
const un = (sku, descricao, quantidade) => ({ sku, descricao, unidade: "un", quantidade });
export const exemplo = [un("CX-A", "Caixa A", "15"), un("CX-B", "Caixa B", "20"), un("FT-C", "Fita C", "100")];

export async function pedidoLiberado(chamar, numero = "4501", itens = exemplo) {
  const { corpo } = await chamar("POST", "/pedidos", { numero, fornecedor: "Sul", itens });
  return (await chamar("POST", `/pedidos/${corpo.id}/liberar`, { versao: corpo.versao })).corpo;
}
export async function contar(chamar, pedido, itens) {
  let conferencia = (await chamar("POST", `/pedidos/${pedido.id}/conferencias`, { versao: pedido.versao })).corpo;
  for (const [sku, quantidade, extras] of itens) {
    const resposta = await chamar("POST", `/conferencias/${conferencia.id}/lancamentos`, { sku, quantidade, chave: chave(), ...extras });
    if (resposta.status !== 201) throw new Error(JSON.stringify(resposta));
    conferencia = resposta.corpo;
  }
  return conferencia;
}
