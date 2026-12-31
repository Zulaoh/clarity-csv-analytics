# Guia de entrevista

Material para explicar o Clarity Recebimento com as próprias palavras. Cada resposta aponta o arquivo onde dá para conferir. Leia o trecho do código antes de usar a resposta: decorar sem entender aparece na segunda pergunta.

## O projeto em um minuto

"Trabalho com logística. No recebimento, o total de volumes pode bater com a carga errada: pediram 15 do produto A e vieram 14 de A e 1 de D. O Clarity compara produto por produto, mostra falta, sobra e item não solicitado, e guarda quem contou e quem decidiu. O servidor é em Node com Express, o banco é SQLite e as telas são HTML, CSS e JavaScript sem framework."

## Como funciona

### O caminho de um lançamento

1. A tela envia `POST /api/conferencias/5/lancamentos` com SKU, quantidade e uma chave ([`conferencia.js`](../publico/telas/conferencia.js)).
2. O servidor confere o login ([`app.js`](../servidor/app.js)).
3. A função `lancar` abre uma transação, confere se a contagem está aberta e se a chave é nova, valida a quantidade e grava ([`conferencias.js`](../servidor/conferencias.js)).
4. O histórico é gravado na mesma transação.
5. A resposta traz a comparação já recalculada.

### As tabelas

```mermaid
erDiagram
  fornecedores ||--o{ pedidos : recebe
  pedidos ||--|{ pedido_itens : contem
  produtos ||--o{ pedido_itens : "é pedido em"
  pedidos ||--o{ conferencias : "é conferido em"
  conferencias ||--o{ lancamentos : soma
  conferencias ||--o{ associacoes : explica
  conferencias ||--o{ resultado_itens : congela
  usuarios ||--o{ lancamentos : registra
  usuarios ||--o{ historico : assina
```

Um pedido pode ter várias conferências, porque a carga pode chegar em partes. `resultado_itens` é a fotografia da comparação no momento da decisão. Se o nome do produto mudar depois, o relatório antigo não muda.

### Cálculo da divergência

A função `comparar`, em [`publico/regras/conferencia.js`](../publico/regras/conferencia.js), faz `recebido - esperado` em cada produto:

| Resultado | Situação |
| --- | --- |
| Zero | Correto |
| Negativo | Falta |
| Positivo | Sobra |
| Não estava no pedido | Não solicitado |
| Ninguém lançou e a contagem está aberta | Sem lançamento |

### Status

| Conferência | Quando |
| --- | --- |
| Em andamento | A equipe está contando |
| Em revisão | Encerrada com divergência |
| Aprovada | Sem divergência, ou aceita pelo responsável |
| Parcial | Aceita, com saldo aberto |
| Reprovada | Carga recusada |
| Cancelada | Aberta por engano |

O pedido passa por rascunho, aguardando, em conferência e depois concluído, parcialmente recebido ou de volta para aguardando. A regra está em `statusDoPedido`.

`status` e `resultado` são colunas separadas. Aprovar muda o status, mas o resultado continua "com divergência".

## Dez perguntas

**1. Por que não somar o total de volumes?**
Porque dois erros se cancelam. 14 de A mais 1 de D dá 15. O teste "total de volumes igual não esconde a troca" cobre esse caso em [`conferencia.test.js`](../testes/regras/conferencia.test.js).

**2. Por que SQLite?**
São poucas pessoas gravando na mesma rede. O SQLite é um arquivo, não exige instalar um servidor de banco e tem transações. O Node 24 já traz a biblioteca, então o projeto tem uma única dependência de execução, o Express.

**3. Quando você trocaria de banco?**
Quando houvesse vários servidores, muita gente gravando ao mesmo tempo ou a necessidade de acesso ao banco por outros sistemas. O SQLite aceita uma gravação por vez. Eu migraria para PostgreSQL. As regras não mudariam, mas o trabalho não seria só em `banco.js`: as consultas são síncronas e teriam que virar assíncronas.

**4. Como duas pessoas usam ao mesmo tempo?**
As duas acessam o mesmo servidor, que lê o mesmo banco. A tela consulta o servidor a cada quatro segundos e só redesenha se a versão mudou. Escolhi consulta periódica em vez de WebSocket porque é mais simples e quatro segundos bastam para uma contagem.

**5. E se as duas mudarem a mesma coisa?**
Pedidos e conferências têm uma coluna `versao`. Quem encerra ou decide envia a versão que viu. Se for antiga, o servidor responde 409 e diz quem mudou. Lançamentos não precisam disso, porque somam. Está em `conferirVersao`, em [`historico.js`](../servidor/historico.js).

**6. O que acontece se a internet cair no meio de um lançamento?**
A pessoa não sabe se salvou e tenta de novo. O navegador reenvia a mesma chave, e o servidor percebe que já gravou. A coluna `chave` é única no banco. Um teste derruba a rede depois da gravação e confere que contou uma vez.

**7. Por que o sistema não confirma a troca sozinho?**
Quantidades iguais não provam substituição. Podem ser dois erros separados. A função `sugerirTrocas` só mostra a pista, e uma pessoa confirma com um motivo. A falta continua no relatório.

**8. Como você garante que o histórico é confiável?**
Ele é gravado na mesma transação da mudança: ou os dois ficam, ou nenhum. Gatilhos no banco recusam `UPDATE` e `DELETE` em histórico, lançamentos e resultados. O limite é que quem tem acesso ao arquivo pode trocar o arquivo ou remover os gatilhos.

**9. Como as senhas são guardadas?**
Com `scrypt` e um sal por usuário, em [`usuarios.js`](../servidor/usuarios.js). O navegador recebe um cookie `HttpOnly` e `SameSite=Strict`, e o banco guarda só o hash do token. Cinco erros travam aquele usuário por um minuto. O que falta é HTTPS: hoje o uso é só em rede de confiança.

**10. O que os testes não cobrem?**
Não há teste de carga com muita gente, nem uso em uma operação real, nem leitor de código de barras físico. O campo aceita o Enter que esses leitores costumam enviar, mas isso só foi testado pelo teclado.

### Uma pergunta que deve aparecer: "Você usou IA?"

Responda a verdade. O código deste projeto foi escrito com ajuda de IA, a partir de um problema que você conhece do trabalho e de decisões que você tomou. Depois mostre que entende: abra `conferencia.js` e explique a função `comparar` linha por linha. Dizer que escreveu tudo sozinho é um risco sem ganho.

## Demonstração de três minutos

Antes: rode `npm run demo` e deixe duas janelas abertas, uma com `ana` e outra, anônima, com `bruno`. A senha das duas é `demonstracao`.

| Tempo | O que fazer | O que dizer |
| --- | --- | --- |
| 0:00 | Abra o pedido 4501 | "São três produtos. Vou receber uma carga em que o total parece quase certo." |
| 0:20 | Com `bruno`, inicie e lance CX-A 14 e CX-B 22 | "Ele digita o código, Enter, a quantidade, Enter." |
| 0:50 | Mostre a janela de `ana` na mesma conferência | "Ela vê a contagem dele. O banco é o mesmo." |
| 1:10 | Lance FT-C 100 e PR-D 1 | "Esse produto não estava no pedido. O sistema pergunta se foi troca, mas não decide." |
| 1:30 | Encerre com `bruno` | "Há divergência, então ele não consegue aprovar." |
| 1:50 | Com `ana`, receba parcialmente e escreva um motivo | "O saldo continua aberto para a próxima entrega." |
| 2:20 | Mostre o relatório e o histórico | "A divergência continua visível depois da decisão." |
| 2:40 | Abra `comparar` no código | "Esta função decide tudo isso. Ela não conhece tela nem banco, por isso é fácil de testar." |

Para repetir do zero, pare o servidor, apague os arquivos `dados/demonstracao.db*` e rode `npm run demo` de novo.

## Limitações que você deve citar antes que perguntem

- O link público não tem banco. O sistema completo roda em um computador.
- Não lê nota fiscal, não integra com ERP e não controla lote ou validade.
- Ainda não foi usado em uma operação real.

## Próxima versão

A primeira melhoria deve sair de um teste com alguém que confere carga. Depois, ler o XML da nota fiscal, porque digitar o pedido é a parte mais lenta.
