import { networkInterfaces } from "node:os";
import { criarApp } from "./app.js";
import { abrirBanco } from "./banco.js";
import { criarDemonstracao } from "./demonstracao.js";

const demonstracao = process.argv.includes("--demonstracao");
const caminho = process.env.CLARITY_BANCO ?? (demonstracao ? "dados/demonstracao.db" : "dados/clarity.db");
const porta = Number(process.env.PORT ?? 3000);
// Por padrão, só este computador acessa. HOST=0.0.0.0 abre para a rede.
const host = process.env.HOST ?? "127.0.0.1";

const db = abrirBanco(caminho);
if (demonstracao) await criarDemonstracao(db);

const servidor = criarApp(db, { demonstracao }).listen(porta, host, (erro) => {
  if (erro) {
    console.error(erro.code === "EADDRINUSE" ? `A porta ${porta} já está em uso. Defina outra em PORT.` : erro.message);
    process.exit(1);
  }
  console.log(`Clarity Recebimento em http://127.0.0.1:${porta}`);
  if (host === "0.0.0.0") {
    for (const rede of Object.values(networkInterfaces()).flat()) if (rede.family === "IPv4" && !rede.internal) console.log(`Na rede: http://${rede.address}:${porta}`);
  }
  console.log(`Banco: ${caminho}`);
  if (demonstracao) console.log("Dados fictícios. Entre com ana (responsável) ou bruno (operador), senha: demonstracao");
});

for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => servidor.close(() => { db.close(); process.exit(0); }) && servidor.closeAllConnections());
