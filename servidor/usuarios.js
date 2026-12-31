import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { agora, transacao } from "./banco.js";
import { Falha } from "./falha.js";
import { registrar } from "./historico.js";

const derivar = promisify(scrypt);
const DURACAO_HORAS = 12;
const TENTATIVAS = 5;
const ESPERA_MS = 60_000;

async function gerarHash(senha) {
  if (typeof senha !== "string" || senha.length < 8) throw new Falha(422, "A senha precisa de pelo menos 8 caracteres.");
  const sal = randomBytes(16).toString("hex");
  return `${sal}:${(await derivar(senha, sal, 32)).toString("hex")}`;
}
async function senhaConfere(senha, guardado) {
  const [sal, hash] = guardado.split(":");
  return timingSafeEqual(await derivar(String(senha ?? ""), sal, 32), Buffer.from(hash, "hex"));
}
const resumo = (token) => createHash("sha256").update(token).digest("hex");
const publico = ({ id, nome, login, papel, ativo }) => ({ id, nome, login, papel, ativo: Boolean(ativo) });

export const temUsuario = (db) => Boolean(db.prepare("SELECT 1 FROM usuarios LIMIT 1").get());
export const listarUsuarios = (db) => db.prepare("SELECT * FROM usuarios ORDER BY nome").all().map(publico);

export async function criarUsuario(db, { nome, login, senha, papel }, autor) {
  nome = String(nome ?? "").trim();
  login = String(login ?? "").trim().toLowerCase();
  if (!nome) throw new Falha(422, "Informe o nome.");
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) throw new Falha(422, "O usuário deve ter de 3 a 30 letras sem acento, números, ponto, hífen ou sublinhado.");
  if (!["operador", "responsavel"].includes(papel)) throw new Falha(422, "Escolha o papel: operador ou responsável.");
  const hash = await gerarHash(senha);
  return transacao(db, () => {
    // Conferido de novo dentro da transação: dois cadastros iniciais ao mesmo tempo criariam dois donos.
    if (!autor && temUsuario(db)) throw new Falha(403, "O primeiro usuário já foi criado. Entre com a sua conta.");
    if (db.prepare("SELECT 1 FROM usuarios WHERE login = ?").get(login)) throw new Falha(422, `O usuário "${login}" já existe.`);
    const { lastInsertRowid } = db.prepare("INSERT INTO usuarios (nome, login, senha_hash, papel) VALUES (?, ?, ?, ?)").run(nome, login, hash, papel);
    const usuario = publico(db.prepare("SELECT * FROM usuarios WHERE id = ?").get(lastInsertRowid));
    registrar(db, autor ?? usuario, `Criou o usuário ${nome} (${papel === "responsavel" ? "responsável" : "operador"})`);
    return usuario;
  });
}

export async function alterarUsuario(db, id, { ativo, papel, senha }, autor) {
  const hash = senha === undefined ? null : await gerarHash(senha);
  return transacao(db, () => {
    const atual = db.prepare("SELECT * FROM usuarios WHERE id = ?").get(id);
    if (!atual) throw new Falha(404, "Usuário não encontrado.");
    const novo = { ativo: ativo === undefined ? atual.ativo : Number(Boolean(ativo)), papel: papel ?? atual.papel };
    if (!["operador", "responsavel"].includes(novo.papel)) throw new Falha(422, "Escolha o papel: operador ou responsável.");
    const outros = db.prepare("SELECT 1 FROM usuarios WHERE id <> ? AND ativo = 1 AND papel = 'responsavel'").get(id);
    if (!outros && !(novo.ativo && novo.papel === "responsavel")) throw new Falha(422, "Este é o único responsável ativo. Crie outro antes.");
    db.prepare("UPDATE usuarios SET ativo = ?, papel = ?, senha_hash = ? WHERE id = ?").run(novo.ativo, novo.papel, hash ?? atual.senha_hash, id);
    // Senha nova ou acesso retirado: quem estava dentro precisa entrar de novo.
    if (hash || !novo.ativo) db.prepare("DELETE FROM sessoes WHERE usuario_id = ?").run(id);
    const mudou = [
      novo.ativo !== atual.ativo && (novo.ativo ? "reativou o acesso" : "desativou o acesso"),
      novo.papel !== atual.papel && `mudou o papel para ${novo.papel === "responsavel" ? "responsável" : "operador"}`,
      hash && "trocou a senha",
    ].filter(Boolean);
    if (mudou.length) registrar(db, autor, `Usuário ${atual.nome}: ${mudou.join(", ")}`);
    return publico(db.prepare("SELECT * FROM usuarios WHERE id = ?").get(id));
  });
}

const erros = new Map();
export async function entrar(db, { login, senha }) {
  login = String(login ?? "").trim().toLowerCase();
  const registro = erros.get(login);
  const total = registro && Date.now() - registro.ultimo < ESPERA_MS ? registro.total : 0;
  if (total >= TENTATIVAS) throw new Falha(429, "Muitas tentativas. Espere um minuto.");
  // Conta antes de verificar a senha: tentativas simultâneas não escapam do limite.
  if (erros.size > 1000) erros.clear();
  erros.set(login, { total: total + 1, ultimo: Date.now() });
  const usuario = db.prepare("SELECT * FROM usuarios WHERE login = ? AND ativo = 1").get(login);
  // Compara com um hash qualquer quando o usuário não existe, para o tempo de resposta não revelar isso.
  const confere = await senhaConfere(senha, usuario?.senha_hash ?? `00:${"0".repeat(64)}`);
  if (!usuario || !confere) throw new Falha(401, "Usuário ou senha incorretos.");
  erros.delete(login);
  const token = randomBytes(32).toString("hex");
  const validade = DURACAO_HORAS * 3_600_000;
  db.prepare("DELETE FROM sessoes WHERE expira_em < ?").run(agora());
  db.prepare("INSERT INTO sessoes VALUES (?, ?, ?)").run(resumo(token), usuario.id, new Date(Date.now() + validade).toISOString());
  return { token, validade, usuario: publico(usuario) };
}

export function usuarioDaSessao(db, token) {
  if (!token) return null;
  const usuario = db.prepare("SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ? AND s.expira_em > ? AND u.ativo = 1").get(resumo(token), agora());
  return usuario ? publico(usuario) : null;
}
export const sair = (db, token) => db.prepare("DELETE FROM sessoes WHERE token_hash = ?").run(resumo(token));
