# Clarity

**Abra o CSV do estoque e veja o que falta, onde falta e quanto custa repor.** O arquivo é lido no seu navegador e não vai para lugar nenhum.

**[Abrir o Clarity](https://zulaoh.github.io/clarity-csv-analytics/)** (já vem com um estoque fictício para experimentar)

![Filtro por categoria e depósito, e a comparação de valor em estoque](docs/demo.gif)

## O problema

No fim do turno, o sistema exporta um CSV. Alguém precisa saber o que está abaixo do mínimo e o que comprar. As opções costumam ser montar uma tabela dinâmica na pressa ou subir dados da operação em um site desconhecido.

O Clarity responde isso ao abrir o arquivo. E mostra algo que a planilha não mostra sozinha: se outro depósito tem sobra do mesmo item, talvez não seja preciso comprar.

| Computador | Celular |
| --- | --- |
| ![Itens comparados à linha do mínimo, no computador](docs/desktop.png) | ![A mesma tela no celular](docs/celular.png) |

## O que ele faz

- **Compara cada item ao seu mínimo.** Todas as barras usam a mesma linha de referência, da falta mais grave para a mais leve.
- **Acha sobra em outro depósito.** "CD Norte tem 190 acima do mínimo" aparece ao lado da falta.
- **Compara depósitos.** Itens em falta e custo de reposição de cada um.
- **Combina filtros.** Valores de uma coluna, faixa numérica, células vazias, busca e "só abaixo do mínimo". Os filtros valem para a tela toda e para as exportações.
- **Exporta a reposição.** Um CSV com saldo, mínimo, quanto falta, custo e onde há sobra.
- **Serve para outros CSVs.** Sem colunas de estoque, sobram a comparação por categoria, a tabela e a conferência de células vazias.

### Números brasileiros

`1.500` é mil e quinhentos em uma planilha brasileira e um e meio em uma americana. O Clarity decide pelos outros números do arquivo e, na dúvida, pelo separador `;`. Arquivos antigos em Windows-1252 também abrem com os acentos certos.

## Privacidade que dá para conferir

A página declara `connect-src 'none'` na [política de segurança](index.html). Com isso, o próprio navegador recusa conexões abertas por ela (`fetch`, XHR, WebSocket e `sendBeacon`). Para ver, abra o console na página e rode `fetch("https://example.com")`: a chamada é recusada.

O arquivo não é salvo. Ao fechar a aba, ele some da memória.

## Formato do arquivo

CSV com cabeçalho, separado por vírgula, ponto e vírgula ou tabulação, com até 15 MB, 100.000 linhas e 200 colunas. Os nomes das colunas são reconhecidos em português e inglês, e podem ser trocados em **Sobre o arquivo**:

```csv
produto;deposito;quantidade;estoque_minimo;preco_unitario
Fita adesiva;CD Sul;45;120;3,20
Fita adesiva;CD Norte;310;120;3,20
```

Este exemplo mostra uma falta de 75 fitas no CD Sul, R$ 240,00 para repor e 190 de sobra no CD Norte. Há outro arquivo pronto em [`exemplos/estoque-exemplo.csv`](exemplos/estoque-exemplo.csv).

## Rodar no seu computador

Precisa do [Node.js](https://nodejs.org/) 22 ou mais novo.

```bash
git clone https://github.com/Zulaoh/clarity-csv-analytics.git
cd clarity-csv-analytics
npm start
```

Abra <http://127.0.0.1:8000>. O comando usa o `http-server`, baixado pelo `npx` na primeira vez. Qualquer servidor de arquivos estáticos funciona. Abrir o `index.html` direto do disco não funciona, porque os navegadores não carregam módulos JavaScript de `file://`.

## Estrutura

| Arquivo | Papel |
| --- | --- |
| `csv.js` | Leitura e escrita de CSV, números e perfil das colunas |
| `stock.js` | Mínimos, sobras, depósitos, filtros e comparação |
| `app.js` | Estado e desenho da página |
| `demo.js` | O estoque fictício da abertura |

Não há build nem dependências de execução. `csv.js` e `stock.js` não tocam na página, então os testes usam o mesmo código que ela.

## Testes

```bash
npm test
```

Cobre o leitor de CSV, os formatos de número, a proteção contra fórmulas na exportação, as regras de estoque, os filtros e a ida e volta do relatório de reposição.

Os testes no navegador usam o [Playwright](https://playwright.dev/) e rodam no Chromium, no Firefox e no WebKit, o motor do Safari:

```bash
npm install
npx playwright install
npm run test:browser
```

Conferem um arquivo em Windows-1252, os filtros, o relatório de reposição, o bloqueio de conexões, a acessibilidade nos dois temas e a largura de celular.

## Próximos passos

- Lembrar as colunas escolhidas para arquivos com o mesmo cabeçalho.
- Comparar dois arquivos e mostrar o que mudou no saldo.
- Mover a leitura para um Web Worker, para arquivos grandes não travarem a tela.

## Contribuir

O mais útil é um CSV que o Clarity leu errado. [Abra uma issue](https://github.com/Zulaoh/clarity-csv-analytics/issues/new) com o cabeçalho e duas ou três linhas de dados inventados que mostrem o problema. Para mudar código, rode `npm test` antes do pull request.

## Licença

[MIT](LICENSE). As fontes Geist e Geist Mono têm a licença em [`fonts/OFL.txt`](fonts/OFL.txt).
