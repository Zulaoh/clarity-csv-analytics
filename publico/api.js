/** Erro com a mensagem do servidor e os dados extras que ela trouxe (código, itens, erros por linha). */
export class ErroApi extends Error {
  constructor(status, dados) {
    super(dados.mensagem ?? "O servidor não respondeu como esperado.");
    Object.assign(this, dados, { status });
  }
}

export async function api(metodo, rota, corpo) {
  let resposta;
  try {
    resposta = await fetch(`api${rota}`, {
      method: metodo,
      headers: metodo === "GET" ? {} : { "content-type": "application/json" },
      body: metodo === "GET" ? undefined : JSON.stringify(corpo ?? {}),
    });
  } catch {
    throw new ErroApi(0, { mensagem: "Sem conexão com o servidor. Nada foi confirmado; tente de novo." });
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    if (resposta.status === 401 && !["/entrar"].includes(rota)) dispatchEvent(new CustomEvent("sessao-encerrada"));
    throw new ErroApi(resposta.status, dados);
  }
  return dados;
}

/** Identifica um lançamento. `crypto.randomUUID` não existe em HTTP na rede local, por isso `getRandomValues`. */
export const novaChave = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
