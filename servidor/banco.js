// Único arquivo que conhece o node:sqlite. Trocar de biblioteca começa e termina aqui.
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const PASTA = new URL("./migracoes/", import.meta.url);

export function abrirBanco(caminho) {
  if (caminho !== ":memory:") mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  try {
    migrar(db);
  } catch (erro) {
    db.close();
    throw erro;
  }
  return db;
}

/** Aplica, uma única vez e em ordem, os arquivos SQL que este banco ainda não recebeu. */
function migrar(db) {
  db.exec("CREATE TABLE IF NOT EXISTS migracoes (arquivo TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL) STRICT");
  const aplicadas = new Set(db.prepare("SELECT arquivo FROM migracoes").all().map((linha) => linha.arquivo));
  const arquivos = readdirSync(PASTA).filter((nome) => nome.endsWith(".sql")).sort();
  const desconhecida = [...aplicadas].find((nome) => !arquivos.includes(nome));
  if (desconhecida) throw new Error(`Este banco foi criado por uma versão mais nova do Clarity (${desconhecida}). Atualize o programa.`);
  for (const arquivo of arquivos.filter((nome) => !aplicadas.has(nome))) {
    transacao(db, () => {
      db.exec(readFileSync(new URL(arquivo, PASTA), "utf8"));
      db.prepare("INSERT INTO migracoes VALUES (?, ?)").run(arquivo, agora());
    });
  }
}

/** Ou tudo que `fazer` gravou fica salvo, ou nada fica. */
export function transacao(db, fazer) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const resultado = fazer();
    db.exec("COMMIT");
    return resultado;
  } catch (erro) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw erro;
  }
}

export const agora = () => new Date().toISOString();
