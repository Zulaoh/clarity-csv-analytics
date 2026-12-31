import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync, backup } from "node:sqlite";

const origem = process.env.CLARITY_BANCO ?? "dados/clarity.db";
if (!existsSync(origem)) {
  console.error(`Não encontrei o banco em ${origem}.`);
  process.exit(1);
}
mkdirSync("dados/copias", { recursive: true });
const destino = `dados/copias/clarity-${new Date().toISOString().replace(/[:.]/g, "-")}.db`;
const db = new DatabaseSync(origem, { readOnly: true });
await backup(db, destino);
db.close();
console.log(`Cópia salva em ${destino}`);
