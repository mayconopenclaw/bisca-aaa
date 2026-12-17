# r1c — QA de fluxo e estados (Bisca)

Escopo: `tests/play.js` (cobertura de fluxo/estado/teclado/mobile/persistência) e correções de fluxo em
`src/ui.js`. Motor/regras e CSS intactos (visual r1b preservado). Build: `dist/bisca-r1c.html`.

## Resultados

- `node tests/engine.test.js`: **28/28**.
- `node tests/play.js dist/bisca-r1c.html r1c`: **172 checks PASS** (~53 s), 0 erros de console, 0 requisições externas.
- `node tests/shots.js dist/bisca-r1c.html r1c`: 15 telas ok → `reviews/r1c/` (galeria ignorada pelo git).
- `dist/bisca-r1c.html`: único arquivo, 0 URLs `http`.

## Bugs encontrados e corrigidos (`src/ui.js`)

1. **"Deixar a mesa?" durante a vez da IA abria o modal e a IA continuava.**
   Reprodução: jogar uma carta e clicar em `#btn-home` enquanto `ui.busy`/turno 1; o modal de saída abria
   e a IA completava a vaza por trás (podendo abrir modal de mão por cima).
   Causa: `addQuitModal` não consultava `ui.busy`/`ui.pending`/turno da IA.
   Correção: `addQuitModal` recusa abrir quando `ui.busy`, `ui.pending` ou `(phase==='play' && turn===1)`,
   toca erro e mostra toast "Aguarde a vaza terminar."; `#btn-home` também ignora cliques com modal aberto.
   Coberto por teste com cliques reais: sem modal, com toast, IA termina a vaza e o turno volta ao humano;
   no turno ocioso o modal abre, "Continuar jogando" e Esc fecham.

2. **Cliques fantasmas em cartas com modal aberto / transições.**
   Causa: `playable` e o botão de troca não consideravam `modalState.open`; ações de modal podiam ser
   disparadas de novo após fechado.
   Correção: `renderHand` desconta `modalState.open` (cartas desabilitadas e troca oculta com modal aberto),
   `openModal`/`closeModal` re-renderizam a mão, `doSwap` exige fase `play`, turno 0, sem `pending`/modal/busy,
   e o handler de `#modal-body` ignora eventos se o modal já fechou.

3. **"Próxima mão" sem guarda de execução dupla e foco perdido no teclado.**
   Correção: `nextDealFlow` agora roda sob `ui.busy` com retorno antecipado, preserva `ui.kb` em
   `kbPending` e o `kickoff` respeita `ui.busy` aninhado (sem derrubar o busy do fluxo externo).

4. **Foco pós-jogada podia cair em carta ilegal / não voltar após fechar modal.**
   Correção: `focusFirstPlayable` e o consumo de `kbPending` preferem `.hand-card:not(.illegal)`; ao fechar
   modal focado, com navegação por teclado, o foco volta para a primeira carta legal; modal com
   `closable:false` continua recusando Esc/backdrop/X.

5. **Estatísticas a partir do resultado.**
   `openStats` registra `onClose` para reabrir o modal de vitória/derrota (Esc/backdrop/X em Estatísticas);
   "Ver resultado" continua reabrindo o resultado. `closeModal(true)` (troca de tela/ação) não dispara o
   `onClose`. Coberto nos fluxos desktop e mobile.

6. **Robustez de modal de mão (não fechável) e 60–60.**
   Coberto: Esc, backdrop e clique programático no X não fecham; "Próxima mão" avança para mão nova
   (3 cartas cada, 34 no deck) mantendo quedas 1–1 e texto "Mão empatada"/"Ninguém marca queda — 60 a 60.".

## Checks adicionados em `tests/play.js` (+114)

- **Partida completa por cliques reais** (cartas, modais, próxima mão) com seed fixa via `Math.random`
  controlado: 20+ cliques, histórico 120/mão, vitória/derrota, estatística registrada uma vez por
  dificuldade, "Estatísticas" → "Ver resultado" (clique e Esc), "Jogar novamente" (dificuldade atual,
  sem duplicar estatística).
- **60–60**: modal, textos, quedas inalteradas, não fechável (Esc/backdrop/X), próxima mão.
- **Saída durante IA**: bloqueio com toast, IA conclui, fluxo não trava; modal ocioso/Continuar/Esc.
- **Duplo clique / clique no turno da IA / durante animação**: estado imutável no clique indevido,
  exatamente uma vaza, mão recomposta, sem travar.
- **Troca do 2**: sem botão com `deck.length===1` e chamada indisponível não altera estado; botão visível
  com `E.canSwap` e ocioso, oculto imediatamente durante `busy` mesmo com `canSwap` ainda verdadeiro;
  visibilidade pós-fluxo consistente (além do teste r1a de troca respondendo à vaza, que recalcula legais).
- **Persistência**: dificuldade e som (mudo) em localStorage + reload; estatísticas por dificuldade
  acumulam (2 vitórias em Difícil) e sobrevivem ao reload; "Jogar novamente" mantém Difícil.
- **Teclado**: foco visível no Jogar e na carta (anel dourado), setas alternam cartas, Enter e Espaço
  jogam, foco volta para carta legal após jogar, Esc fecha modal e devolve foco à mão.
- **Mobile 390×844 (hasTouch/isMobile)**: sem overflow, cartas ≥44×80, centros hit-testáveis, sem
  sobreposição entre cartas (jogáveis × ilegais) e entre pílula/dica/troca; toque joga carta legal,
  carta ilegal é recusada com toast; dica "Siga o naipe"; troca por toque; modais de regras (rolável),
  mão 60–60, resultado e estatísticas cabem sem overflow/sobreposição; resize 360×740 e volta a
  1280×800 restauram layout desktop (cartas ≥100 px) sem quebrar.

## Observações / pendências

- Nenhum CSS alterado; durações e visual do r1b mantidos.
- `reviews/r1c/` (screenshots) e `scratch/` são ignorados pelo git, como nas rodadas anteriores.
- `PLAN.md` (não rastreado, de outro fluxo) não foi incluído no commit.
