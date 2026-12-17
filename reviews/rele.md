# Regra do Réle — v8 (correção da v7)

## O que estava errado na v7
A v7 foi entregue com duas leituras erradas, apontadas pelo usuário com print do modal de derrota:
1. **Critério**: a v7 considerava Réle **qualquer Ás que vencesse a vaza**. O usuário mostrou que não:
   "Não teve um réle, o adversário jogou o 7 antes e depois ele mesmo jogou um Ás em outra mão."
   Ou seja, o Ás precisa ser jogado **sobre o 7 puxado**, na mesma vaza — como no réle/relo clássico.
2. **Fim da partida**: a v7 encerrava a partida **na hora** quando o bônus atingia a meta (no meio da mão),
   e o modal dizia "Partida decidida por Réle de trunfo (+2 quedas) na mão 1". O usuário corrigiu:
   "E mesmo se fosse um réle real, não deveria encerrar a partida, mas sim somar o ponto."

## Regra corrigida (v8)
- **Réle** = o adversário puxa o **7** e você responde com o **Ás do mesmo naipe**, vencendo a vaza.
  - **Réle normal**: 7 de naipe comum → **+1 queda**.
  - **Réle de trunfo**: 7 do naipe de trunfo → **+2 quedas**.
- O bônus vai para **quem jogou o Ás** (o respondente), direto no placar de quedas, sem substituir os
  pontos das cartas (o 7 vale 10, o Ás vale 11 — continuam contando normalmente).
- **Não é Réle**: Ás que vence sem 7 na vaza; Ás puxado antes do 7; 7 de um naipe respondido com Ás de
  outro (ex.: cortar um 7 com o Ás de trunfo).
- **Não encerra a partida na hora**: o bônus entra no placar, a mão continua sendo jogada até o fim.
  Ao terminar a mão, os pontos são somados (61–90 = 1, 91–119 = 2, 120 = 3, 60–60 = 0) e só então a
  meta é conferida: quem tiver **3 quedas** vence. Se os dois chegarem a ≥3 na mesma mão, vence quem
  alcançou a meta primeiro na ordem cronológica dos bônus de Réle e ganhos de mão.

## Implementação
- **`src/engine.js` (VERSION 1.3.0)**
  - Detecção em `playCard`: `cards[0].card.r === '7' && cards[1].card.r === 'A' && cards[1].card.s === cards[0].card.s && win === cards[1].by`;
    tipo `trunfo` se o naipe for o trunfo, senão `normal`. `rele = { by, type, quedas, card, over, trick }`
    e `st.reles[]` com o campo `over` (o 7 puxado).
  - Removido o encerramento imediato por Réle: a meta só é checada quando `hands` esvaziam, depois de
    somar o ganho de pontos da mão; `dealResult` e `history` sempre existem para uma mão concluída.
  - `matchWinner`/`firstToTarget`: com os dois ≥ meta, vence quem chegou primeiro (reconstrução pela
    ordem cronológica de `st.reles` e `st.history`, partindo do placar inicial).
  - IA: `winCost` volta ao original; o médio prioriza **completar Réle** com o Ás sobre o 7 puxado e
    penaliza puxar o 7 (risco de entregar o bônus); o Monte Carlo continua com o saldo de quedas na
    folha (peso 40, N=32). Equilíbrio revalidado: difícil continua o mais forte (0,73 nas duas cadeiras
    no nível de partida; 0,69/0,345 nos negócios).
- **`src/ui.js` / `src/style.css`**
  - Feedback do Réle mantido (float dourado sob o placar, toast, pulso no placar, `aria-live`), agora
    disparado só quando o evento real acontece.
  - Modal de vitória/derrota deixou de dizer "Partida decidida por Réle … na mão N": mostra
    "Última mão: Você X × Y Oponente" + "Réles na última mão: Você +N · Oponente +M" quando houver.
  - Modal de mão: linha "Réle nesta mão" mantida; corrigido o texto que dizia "60 a 60" quando o
    resultado de pontos era outro (ex.: 0 × 21) — agora "Nenhum dos dois chegou a 61 pontos".
  - Regras no jogo: seção **"Réle — bônus de quedas"** reescrita ("Se o adversário puxa o 7 e você
    responde com o Ás do mesmo naipe…", tabela normal/trunfo, "O Réle não encerra a partida na hora:
    a mão segue e, no fim dela, quem tiver 3 quedas vence"). Modal continua cabendo em 1280×720 sem
    rolagem (642/642 px) após compactação dos textos.
- **Documentação**: README, CONTRACT, LEIA-ME e PLAN atualizados para a v8.

## Testes (no arquivo entregue)
- `node tests/engine.test.js` — **40** (9 de Réle: normal +1, trunfo +2, casos que NÃO são Réle — Ás sem 7,
  Ás puxado antes, naipes diferentes —, fim só no término da mão, meta atingida no meio da mão continua
  em `play`, pontos da mão + Réle somados, 60-60 com Réle, overshoot, empate de meta com "quem chegou
  primeiro", além do fuzz e `simulateMatch`).
- `node tests/play.js …` — **168–170** (o total varia com o caminho aleatório; todos passam)
- `node tests/a11y.js …` — **237**
- `node tests/card-styles.js …` — **62**
- `node tests/music.js …` — **22**
- `node tests/rele.js …` — **42** (novo roteiro v8: Réle normal com 3 quedas sem encerrar a mão; vitória
  só no 20º negócio com modal "Última mão" + "Réles na última mão"; Réle da IA no modal de mão;
  Ás vencendo sem 7 não gera Réle/float/toast; texto e encaixe das regras em 1280×720).
- `node tests/shots-rele.js …` — capturas em `reviews/rele-shots/` (0 erros de console).

## Evidências visuais
- `reviews/rele-shots/01-rules-rele-desktop.png` — regras com a seção corrigida (cabe sem rolagem).
- `reviews/rele-shots/02-rele-normal-float.png` — float "Réle +1 queda" sobre o placar (3 × 2), sem modal.
- `reviews/rele-shots/03-match-end-rele-desktop.png` — vitória 3 × 2 com "Última mão: 21 × 0" e "Réles na última mão: Você +2".
- `reviews/rele-shots/04-deal-modal-rele-line.png` — modal de mão com "Réle nesta mão: Oponente +1" e texto de pontos corrigido.
- `reviews/rele-shots/05/06-*.png` — regras e vitória no mobile 390×844.
