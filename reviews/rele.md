# Regra do Réle (v7)

## Pedido do usuário
"O Réle concede quedas diretamente no placar da partida, independentemente da pontuação das cartas."
Tabela definitiva: **Réle normal (mesmo naipe) +1 queda**; **Réle de trunfo +2 quedas**.
O bônus pertence a quem jogou o Ás; a pontuação das cartas continua normal; ao alcançar 3 quedas a
partida termina imediatamente. (Em duplas o bônus iria para a equipe do jogador; nesta edição de
2 jogadores cada um é sua própria equipe.)

## Interpretação adotada
- **Réle** = a carta vencedora da vaza é um **Ás**.
- **Réle normal (+1)**: Ás vence no naipe puxado (Ás do naipe da vaza; sob a regra de naipe livre também
  vale quando o Ás é puxado e ninguém o corta).
- **Réle de trunfo (+2)**: Ás do naipe de trunfo vence a vaza (puxado, respondendo ou cortando).
- Ás que **não** vence a vaza (descarte de outro naipe ou Ás cortado por trunfo) **não** é Réle.
- Os dois mecanismos são independentes e somam no mesmo `quedas`: Réle entra na hora; o resultado da mão
  (61–90 = 1, 91–119 = 2, 120 = 3, 60–60 = 0) é somado ao fim da mão, se a partida ainda não tiver acabado.
- Se o Réle fizer alguém atingir a meta, a partida termina **na hora**, no meio da mão: a mão inacabada
  não gera quedas por pontos nem entrada em `history`; os pontos das cartas continuam sendo contados.
  (Pode haver overshoot: ex. 2 quedas + Réle de trunfo = 4.)

## Implementação
- **`src/engine.js` (VERSION 1.2.0)**
  - `RELE = { normal: 1, trunfo: 2 }` exportado como `E.RELE`.
  - Em `playCard`, após `trickWinner`: se a carta vencedora é `A`, credita `+1/+2` a `quedas[win]`,
    monta `rele = { by, type, quedas, card, trick }` e registra em `st.reles`.
  - Retorno de `playCard` ganhou o campo `rele` (ou `null`).
  - Checagem de meta logo após o bônus: `matchEnd` imediato (mesmo com cartas na mão / monte),
    `dealResult = null`, sem `history`; do contrário a mão segue e o ganho por pontos é somado no fim.
  - `startDeal`/`createMatch`/`cloneSim`/`simulateMatch` carregam `reles`; `simulateMatch` devolve `reles`.
  - IA: `winCost` valoriza o Ás (bônus), médio prioriza vencer com Ás e puxar Ás; folha do difícil/médio
    passou a incluir o saldo de quedas (`leafValue`, peso 40, meta ±800) e o Monte Carlo usa N=32.
    Equilíbrio revalidado: difícil continua o mais forte; com os bônus de Réle a vantagem no nível de
    partida fica menor (≈0,57 nas duas cadeiras, contra 0,80+ antes), por isso a asserção foi trocada
    por uma medida combinada das duas cadeiras com amostra maior (60 partidas cada).
- **`src/ui.js` / `src/style.css` / `src/audio.js`**
  - `applyResult` guarda `rele` em `ui.pending`; `renderPrompt` mostra `· Réle +N` e anuncia no `sr-live`.
  - Em `flowAfterPlay`: SFX `rele` (arpejo + brilho), float dourado `.float-rele` ancorado sob o lado
    do placar de quem pontuou, pulso `.score-side.rele-pop`, toast "Réle! +1 queda para você" /
    "Réle de trunfo! +2 quedas para o oponente".
  - Fim de partida por Réle no meio da mão: `flowAfterPlay` trata `res.matchEnd` mesmo sem `dealEnd`,
    abre o modal de vitória/derrota direto (sem "Próxima mão") e registra a estatística uma vez.
  - Modal de mão: linha "Réle nesta mão: Você +N · Oponente +M" quando houve bônus; texto de mão sem
    quedas por pontos deixou de dizer "60 a 60" quando o placar não foi 60–60.
  - Modal de vitória/derrota: quando decidida no meio da mão, mostra "Partida decidida por
    Réle de trunfo (+2 quedas) na mão N".
  - Regras no jogo: nova seção **"Réle — bônus de quedas"** com a tabela (+1 normal / +2 trunfo),
    dono do bônus e fim imediato em 3 quedas; textos enxugados e modal compactado para continuar
    cabendo em 1280×720 sem rolagem (medido: 642/642 px em 720, 800, 810 e 1024×768).
- **Documentação**: README (regras + testes), CONTRACT (regra/API/`state().reles`), LEIA-ME (regras),
  PLAN (v7).

## Testes (no arquivo entregue)
- `node tests/engine.test.js` — **40** (9 novos: Réle normal, Réle de trunfo, autoria do bônus,
  Ás que perde, fim imediato no meio da mão, soma com o ganho da mão, 60–60 com Réle, overshoot,
  propriedades no fuzz e no simulateMatch).
- `node tests/play.js …` — **168–170** (o total varia conforme o caminho aleatório da partida; todos passam)
- `node tests/a11y.js …` — **237**
- `node tests/card-styles.js …` — **62**
- `node tests/music.js …` — **22**
- `node tests/rele.js …` — **34** (novo: float/toast/pulso/aria-live do Réle normal; Réle de trunfo
  levando 1→3 quedas e abrindo "Vitória" no meio da mão com modal explicando; Réle da IA com linha no
  modal de mão; Ás perdedor sem Réle; seção de regras e encaixe em 1280×720).
- `node tests/shots-rele.js …` — capturas em `reviews/rele-shots/` (0 erros de console).

## Evidências visuais
- `reviews/rele-shots/01-rules-rele-desktop.png` — regras com a seção do Réle (cabe sem rolagem).
- `reviews/rele-shots/02-rele-normal-float.png` — float "Réle +1 queda", pulso e toast.
- `reviews/rele-shots/03-match-end-rele-desktop.png` — vitória decidida por Réle de trunfo (3 × 0).
- `reviews/rele-shots/04-deal-modal-rele-line.png` — modal de mão com "Réle nesta mão".
- `reviews/rele-shots/05/06-*.png` — regras e vitória por Réle no mobile 390×844.

## Observação de jogo
Com naipe livre + Réle, cada Ás de trunfo vale +2 quedas para quem o tiver (o Ás de trunfo sempre vence
uma vaza). As partidas ficam mais curtas e os bônus pesam mais que os pontos em muitos casos — é o
efeito direto das duas regras pedidas. Estatísticas/IA continuam funcionando e os testes cobrem 20+ mãos
completas por nível.
