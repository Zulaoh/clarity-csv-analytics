/** Erro esperado, com uma mensagem que a pessoa pode ler. Qualquer outro erro vira "erro interno". */
export class Falha extends Error {
  constructor(status, mensagem, extras = {}) {
    super(mensagem);
    this.status = status;
    this.extras = extras;
  }
}

/** As regras lançam Error comum; aqui ele ganha o status HTTP de dado inválido. */
export function validar(regra) {
  try {
    return regra();
  } catch (erro) {
    throw new Falha(422, erro.message);
  }
}
