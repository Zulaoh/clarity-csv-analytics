# Clarity Recebimento

**Compara o pedido com o que chegou, produto por produto, e guarda quem contou, o que faltou e quem decidiu.**

[Testar a comparação no navegador](https://zulaoh.github.io/clarity-csv-analytics/) · [Guia do código](docs/INTERVIEW-GUIDE.md)

![Contagem do pedido 4501, encerramento com três divergências e decisão do responsável](docs/demo.gif)

## O problema

Um pedido tem 15 unidades do produto A. Chegam 14 unidades de A e 1 do produto D. O total de volumes é 15, então uma conferência pelo total aprova a carga. O recebimento está errado: falta um item, e outro veio sem ninguém pedir.

Quando a conferência fica no papel, a divergência também some. Depois ninguém sabe quem contou, o que faltou e por que a carga foi aceita.

## Quem usa

- **Operador**: cadastra ou importa o pedido, conta a carga e encerra a contagem.
- **Responsável**: faz o mesmo e decide o que fazer quando há divergência. Também cadastra a equipe.

## Um exemplo

Pedido fictício 4501, que vem na demonstração:

| Produto | Esperado | Recebido | Diferença | Situação |
| --- | ---: | ---: | ---: | --- |
| Caixa A (CX-A) | 15 | 14 | −1 | Falta |
| Caixa B (CX-B) | 20 | 22 | +2 | Sobra |
| Fita C (FT-C) | 100 | 100 | 0 | Correto |
| Produto D (PR-D) | 0 | 1 | +1 | Não solicitado |

O recebimento vai para revisão. O sistema avisa que PR-D pode ter vindo no lugar de CX-A, mas só uma pessoa confirma a troca, com um motivo. Mesmo confirmada, a falta de CX-A continua no relatório.

O responsável escolhe uma destas opções e escreve o motivo:

- **Aprovar com divergência**: aceita a carga e conclui o pedido.
- **Receber parcialmente**: aceita a carga e mantém o saldo aberto para outra entrega.
- **Reprovar**: recusa a carga inteira. Nada é abatido do pedido.

## Demonstração rápida

```bash
git clone https://github.com/Zulaoh/clarity-csv-analytics.git
cd clarity-csv-analytics
npm install
npm run demo
```

1. Abra <http://127.0.0.1:3000> e entre com `ana` e a senha `demonstracao`.
2. Abra o pedido **4501** e clique em **Iniciar conferência**.
3. Digite `CX-A`, Enter, `14`, Enter. Repita com `CX-B` 22, `FT-C` 100 e `PR-D` 1.
4. Clique em **Encerrar contagem**, escolha uma decisão e exporte o relatório.

Para ver o trabalho em equipe, abra outra janela anônima e entre como `bruno` (operador), com a mesma senha. Todos os nomes, produtos e fornecedores são fictícios.

| Contagem | Relatório | Celular |
| --- | --- | --- |
| ![Tela de contagem com SKU, quantidade e comparação](docs/conferencia.png) | ![Relatório do recebimento com decisão e divergências](docs/relatorio.png) | ![Contagem no celular](docs/celular.png) |

## Como executar

Precisa do [Node.js](https://nodejs.org/) 24 ou mais novo. O banco SQLite já vem com ele.

```bash
npm install
npm start
```

No primeiro acesso, o sistema pede o cadastro do primeiro responsável. Os dados ficam em `dados/clarity.db`, no computador que roda o servidor. A demonstração usa outro arquivo, `dados/demonstracao.db`.

### Usar em mais de um computador

Um computador roda o servidor e os outros acessam pelo navegador, na mesma rede. No PowerShell:

```powershell
$env:HOST = "0.0.0.0"; npm start
```

No Linux ou macOS, `HOST=0.0.0.0 npm start`. O terminal mostra o endereço da rede. O Windows pode pedir para liberar o Node no firewall.

O acesso é por HTTP, sem criptografia. Use só em uma rede de confiança e não exponha na internet.

| Variável | Padrão | Para que serve |
| --- | --- | --- |
| `PORT` | `3000` | Porta do servidor |
| `HOST` | `127.0.0.1` | `0.0.0.0` libera o acesso pela rede |
| `CLARITY_BANCO` | `dados/clarity.db` | Caminho do banco |

### Cópia de segurança

`npm run backup` grava uma cópia em `dados/copias/`, mesmo com o servidor ligado. Para restaurar, pare o servidor, apague `dados/clarity.db-wal` e `dados/clarity.db-shm` se existirem e coloque a cópia no lugar de `dados/clarity.db`.

### Importar CSV

Em **Pedidos → Importar CSV**, a prévia mostra as linhas e os erros. Nada é gravado antes da confirmação, e um arquivo com erro não é importado pela metade.

| Arquivo | Colunas obrigatórias |
| --- | --- |
| Pedidos | `numero_pedido`, `fornecedor`, `sku`, `descricao`, `unidade`, `quantidade` |
| Produtos | `sku`, `descricao`, `unidade` |

```csv
numero_pedido;fornecedor;sku;descricao;unidade;quantidade
7001;Fornecedor Fictício Sul;CX-A;Caixa A;un;15
7001;Fornecedor Fictício Sul;CX-B;Caixa B;un;20
```

Cada linha é um item, e linhas com o mesmo fornecedor e número formam um pedido. As unidades aceitas são `un`, `cx`, `pct`, `par`, `rolo`, `kg`, `l` e `m`. O SKU é texto, então `00123` continua com os zeros.

Exemplos prontos: [pedidos](publico/exemplos/pedidos-exemplo.csv), [pedidos com erros](publico/exemplos/pedidos-com-erros.csv) e [produtos](publico/exemplos/produtos-exemplo.csv).

## Como testar

```bash
npm test
```

Testa as regras e a API com um banco de verdade em arquivo temporário: falta, sobra, item não solicitado, troca, recebimento parcial, quantidade inválida, lançamento repetido, conferência finalizada, dois usuários e reinício do servidor.

```bash
npx playwright install
npm run test:navegador
```

Testa as telas no Chromium, no Firefox e no WebKit: o fluxo completo pelo teclado, duas pessoas na mesma contagem, queda de rede, importação, celular e acessibilidade nos dois temas. O [GitHub Actions](.github/workflows/testes.yml) roda tudo a cada envio.

## Decisões técnicas

- **SQLite em um servidor.** Todos leem o mesmo banco, que é um arquivo só e não exige instalar outro programa. Dados no navegador não seriam vistos pelos outros computadores.
- **As regras ficam separadas.** [`publico/regras/conferencia.js`](publico/regras/conferencia.js) não conhece tela nem banco. O servidor, a página pública e os testes usam o mesmo arquivo.
- **Compara produtos, nunca o total.** O total de volumes não entra no cálculo da divergência.
- **Item sem lançamento é diferente de falta.** Para encerrar, alguém precisa confirmar que aquele produto não veio.
- **Lançamento não é apagado.** Um erro é corrigido com estorno. O banco recusa alteração e exclusão em lançamentos, resultados e histórico.
- **Reenviar não conta duas vezes.** Cada lançamento tem uma chave gerada no navegador, e o banco aceita cada chave uma única vez.
- **Ninguém sobrescreve ninguém.** Quem decide com uma versão antiga da tela recebe um aviso com o nome de quem mudou.
- **Quantidade em milésimos inteiros.** 2,5 kg é gravado como 2500, porque somar decimais como 0,1 e 0,2 acumula erro.

| Pasta | Conteúdo |
| --- | --- |
| `publico/` | Telas em HTML, CSS e JavaScript, sem etapa de compilação |
| `publico/regras/` | Comparação, quantidades e leitura de CSV |
| `servidor/` | API com Express, banco, login, histórico e relatório |
| `testes/` | Regras, API e navegador |
| `pagina/` | Página pública do GitHub Pages |

## Limitações

- O GitHub Pages só entrega arquivos prontos. O link público mostra a comparação, mas o sistema com login e banco precisa de um computador ligado.
- As telas abertas consultam o servidor a cada quatro segundos. Não é instantâneo.
- Não lê nota fiscal eletrônica nem conversa com ERP ou WMS.
- Não controla lote, validade ou conversão de unidades, como caixa para unidade.
- `node:sqlite` ainda é marcado como *release candidate* no Node 24. O acesso à biblioteca fica isolado em `servidor/banco.js` e `servidor/backup.js`.
- Ainda não foi usado em uma operação real. Os testes usam dados fictícios.

## Próximos passos

1. Testar com alguém que confere carga todos os dias e corrigir o que atrapalhar.
2. Ler o XML da nota fiscal para criar o pedido.
3. Aceitar mais de um código de barras para o mesmo produto.

## Análise de estoque

A primeira versão do Clarity continua em **Estoque**: abre um CSV e mostra o que está abaixo do mínimo, onde há sobra e quanto custa repor. O arquivo não sai do navegador. [Abrir sem instalar](https://zulaoh.github.io/clarity-csv-analytics/estoque/) ou usar o [CSV de exemplo](publico/exemplos/estoque-exemplo.csv).

## Licença

[MIT](LICENSE). As fontes Geist e Geist Mono têm a licença em [`publico/fonts/OFL.txt`](publico/fonts/OFL.txt).
