-- Quantidades são inteiros em milésimos (2,5 kg = 2500). Datas são texto ISO 8601 em UTC.

CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('operador', 'responsavel')),
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1))
) STRICT;

CREATE TABLE sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  expira_em TEXT NOT NULL
) STRICT;

CREATE TABLE fornecedores (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
  documento TEXT
) STRICT;

CREATE TABLE produtos (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  descricao TEXT NOT NULL,
  unidade TEXT NOT NULL
) STRICT;

CREATE TABLE pedidos (
  id INTEGER PRIMARY KEY,
  numero TEXT NOT NULL,
  fornecedor_id INTEGER NOT NULL REFERENCES fornecedores (id),
  status TEXT NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'aguardando', 'em_conferencia', 'parcialmente_recebido', 'concluido', 'cancelado')),
  observacoes TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL,
  versao INTEGER NOT NULL DEFAULT 1,
  UNIQUE (fornecedor_id, numero)
) STRICT;

CREATE TABLE pedido_itens (
  pedido_id INTEGER NOT NULL REFERENCES pedidos (id),
  produto_id INTEGER NOT NULL REFERENCES produtos (id),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  PRIMARY KEY (pedido_id, produto_id)
) STRICT;

CREATE TABLE conferencias (
  id INTEGER PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES pedidos (id),
  numero INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'em_andamento'
    CHECK (status IN ('em_andamento', 'em_revisao', 'aprovada', 'parcial', 'reprovada', 'cancelada')),
  -- O que a comparação encontrou. Fica separado da decisão: aprovar não apaga a divergência.
  resultado TEXT CHECK (resultado IN ('sem_divergencia', 'com_divergencia')),
  responsavel_id INTEGER NOT NULL REFERENCES usuarios (id),
  iniciada_em TEXT NOT NULL,
  encerrada_em TEXT,
  finalizada_em TEXT,
  decidida_por INTEGER REFERENCES usuarios (id),
  motivo TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  versao INTEGER NOT NULL DEFAULT 1,
  UNIQUE (pedido_id, numero)
) STRICT;

-- No máximo uma conferência aberta por pedido, mesmo que duas pessoas cliquem juntas.
CREATE UNIQUE INDEX uma_conferencia_aberta ON conferencias (pedido_id)
  WHERE status IN ('em_andamento', 'em_revisao');

CREATE TABLE lancamentos (
  id INTEGER PRIMARY KEY,
  conferencia_id INTEGER NOT NULL REFERENCES conferencias (id),
  produto_id INTEGER NOT NULL REFERENCES produtos (id),
  quantidade INTEGER NOT NULL,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  criado_em TEXT NOT NULL,
  -- Gerada pelo navegador: reenviar o mesmo lançamento não conta duas vezes.
  chave TEXT NOT NULL UNIQUE,
  estorna_id INTEGER UNIQUE REFERENCES lancamentos (id),
  CHECK ((estorna_id IS NULL AND quantidade > 0) OR (estorna_id IS NOT NULL AND quantidade < 0))
) STRICT;
CREATE INDEX lancamentos_da_conferencia ON lancamentos (conferencia_id, produto_id);

CREATE TABLE associacoes (
  id INTEGER PRIMARY KEY,
  conferencia_id INTEGER NOT NULL REFERENCES conferencias (id),
  esperado_id INTEGER NOT NULL REFERENCES produtos (id),
  recebido_id INTEGER NOT NULL REFERENCES produtos (id),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  motivo TEXT NOT NULL,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  criada_em TEXT NOT NULL,
  desfeita_em TEXT,
  CHECK (esperado_id <> recebido_id)
) STRICT;

-- Retrato da comparação no momento da decisão. Copia o cadastro para o relatório antigo não mudar.
CREATE TABLE resultado_itens (
  conferencia_id INTEGER NOT NULL REFERENCES conferencias (id),
  produto_id INTEGER NOT NULL REFERENCES produtos (id),
  sku TEXT NOT NULL,
  descricao TEXT NOT NULL,
  unidade TEXT NOT NULL,
  esperado INTEGER NOT NULL,
  recebido INTEGER NOT NULL,
  diferenca INTEGER NOT NULL CHECK (diferenca = recebido - esperado),
  situacao TEXT NOT NULL CHECK (situacao IN ('correto', 'falta', 'sobra', 'nao_solicitado')),
  PRIMARY KEY (conferencia_id, produto_id)
) STRICT;

CREATE TABLE historico (
  id INTEGER PRIMARY KEY,
  criado_em TEXT NOT NULL,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  pedido_id INTEGER REFERENCES pedidos (id),
  conferencia_id INTEGER REFERENCES conferencias (id),
  descricao TEXT NOT NULL
) STRICT;
CREATE INDEX historico_do_pedido ON historico (pedido_id);

-- Registros que contam o que aconteceu não podem ser reescritos, nem por engano.
CREATE TRIGGER historico_sem_edicao BEFORE UPDATE ON historico BEGIN SELECT RAISE(ABORT, 'O histórico não pode ser alterado.'); END;
CREATE TRIGGER historico_sem_exclusao BEFORE DELETE ON historico BEGIN SELECT RAISE(ABORT, 'O histórico não pode ser apagado.'); END;
CREATE TRIGGER lancamentos_sem_edicao BEFORE UPDATE ON lancamentos BEGIN SELECT RAISE(ABORT, 'Um lançamento não pode ser alterado. Faça um estorno.'); END;
CREATE TRIGGER lancamentos_sem_exclusao BEFORE DELETE ON lancamentos BEGIN SELECT RAISE(ABORT, 'Um lançamento não pode ser apagado. Faça um estorno.'); END;
CREATE TRIGGER resultado_sem_edicao BEFORE UPDATE ON resultado_itens BEGIN SELECT RAISE(ABORT, 'O resultado não pode ser alterado.'); END;
CREATE TRIGGER resultado_sem_exclusao BEFORE DELETE ON resultado_itens BEGIN SELECT RAISE(ABORT, 'O resultado não pode ser apagado.'); END;
