# Plano de desenvolvimento e validação — Bisca (HTML único)

## Objetivo
Um único `.html` autocontido (zero rede), pt-BR, com regras fiéis da bisca de 2 jogadores
(40 cartas, vira/trunfo, 20 vazas, 120 pontos, troca do 2 pela vira, quedas até 3),
visual "AAA" (mesa de feltro, cartas procedurais, ouro art déco, animações) e jogabilidade
completa em desktop e mobile, mouse + toque + teclado.

## Arquitetura
- `src/engine.js` — regras puras + IA (fácil: aleatória guiada; médio: heurística; difícil:
  Monte Carlo com determinização). Determinística por seed; testável em Node.
- `src/ui.js` — render DOM, fluxo assíncrono (jogada → resposta da IA → vaza → compra → mão),
  animações, modais (regras, estatísticas, mão, partida, sair), localStorage, `BISCA_TEST`.
- `src/audio.js` — SFX WebAudio sintetizados.
- `src/style.css`, `src/index.tpl.html` — cartas em CSS/SVG, mesa, responsividade.
- `build.py` — inembutura tudo em `dist/bisca-<tag>.html`.
- `tests/` — engine (Node), play (Playwright: fluxo, mobile, teclado, erros, rede), shots (galeria).

## Critérios de aceite
- Regras: 20 vazas/mão, 120 pontos/mão, troca do 2 válida, quedas 1/2/3, 60–60 neutro,
  partida até 3, líder alternando; 0 cartas duplicadas/perdidas; IA sempre legal.
- UI: partida completa jogável por mouse, toque e teclado; sem overflow em 1280×720,
  1280×800, 1440×810, 390×844 (e 360×740); modais fecham/avançam corretamente; estado persistido.
- Qualidade: 0 erros de console, 0 requisições externas, 1 arquivo final, animações suaves,
  `prefers-reduced-motion` respeitado.
- Processo: 3 rodadas × 3 agentes (9 revisões), cada um audita, corrige e implementa melhorias,
  com build e suíte completa ao final; relatórios em `reviews/`.

## Rodadas
### Rodada 1 — Correção
- **A · Regras/motor** (r1a): auditoria exaustiva, fuzz, testes de borda. ✔ 28 testes engine, 58 checks UI.
- **B · Interface/mesa** (r1b): composição, cartas, animação, modais, regras roláveis.
- **C · QA/fluxo** (r1c): fluxos completos, 60–60, swap, duplo clique, teclado, mobile, persistência.

### Rodada 2 — Melhoria
- **A · IA/equilíbrio** (r2a): taxas de vitória, latência do difícil, distinguir níveis.
- **B · Direção de arte/movimento** (r2b): cartas, mesa, transições, celebração de vitória.
- **C · Acessibilidade/mobile** (r2c): toque ≥44px, foco, ARIA, contraste, telas pequenas/paisagem.

### Rodada 3 — Validação final
- **A · Auditoria final de regras** (r3a): fuzz 500 mãos, revisão do contrato, regressões.
- **B · Auditoria visual final** (r3b): galeria completa, 1280×720/1440×810/390×844/360×740/paisagem.
- **C · Validação e entrega** (r3c): suíte completa, arquivo único, zero rede, build final e cópia
  em `~/pesquisas/bisca-aaa/`.

## Status
- [x] v1 baseline (engine + UI + testes + galeria) — 16 testes engine, 53 checks UI
- [x] Rodada 1 · A — 28 testes engine; IA pura (aiRoll), guardas de API
- [x] Rodada 1 · B — mesa em cluster central, cartas maiores, verso/naipes, regras em 2 colunas, quedas espelhadas
- [x] Rodada 1 · C — fluxo blindado (saída durante IA, duplo clique, modais, foco, persistência) e 172 checks UI
- [x] v2 (fim da rodada 1) — 28 testes engine, 172 checks UI
- [x] Rodada 2 · A — IA: busca exata no endgame, mundos pareados; 31 testes; difícil ~0,6 ms/jogada
- [x] Rodada 2 · B — arte/movimento: distribuição saindo do monte, coleta da vaza, celebração dourada, cartas/mesa refinadas
- [x] Rodada 2 · C — acessibilidade: alvos ≥44px, foco preso em modais, ARIA, contraste (mín. 6,93:1), paisagem 844×390, 212 checks a11y
- [x] v3 (fim da rodada 2) — 31 testes engine, 172 checks UI, 212 checks a11y
- [x] Rodada 3 · A — auditoria final do motor: PASS (fuzz 500 mãos/20k jogadas, 0 bugs; espelhos 46–51%)
- [x] Rodada 3 · B — auditoria visual final: PASS (regras cabem em 1280×720, contraste, paisagem; 60 PNGs em reviews/r3b)
- [x] Rodada 3 · C — validação final e entrega: PASS (build final, suíte completa no arquivo entregue, cópia em ~/pesquisas/bisca-aaa)
- [x] Ajuste final de acabamento: leque do menu sem sobrepor o kicker (5–9 px de folga em todos os viewports)
- [x] Entrega final — `~/pesquisas/bisca-aaa/bisca-final.html` (161.380 bytes; sha256 de43bfd0…c6897a)

## Extensão aprovada — Estilos de cartas (v4)
- [x] Pesquisa e pranchas: Modelo B · Lusitano e Modelo C · Clube (design/card-styles/) aprovados pelo usuário
- [x] Menu: radiogroup "Estilo das cartas" (Clássico · Lusitano · Clube) + prévia ao vivo no leque
- [x] Cartas: símbolos `ls-*` / `cl-*` no `<defs>`, markup e CSS por estilo, versos próprios
- [x] Preferência persistida em `bisca.prefs.v1` (`cardStyle`), fallback para Clássico
- [x] Responsivo: menu continua cabendo em 360×740 e 844×390 (tagline/leque/dica compactados)
- [x] Testes: `tests/card-styles.js` (62 checks) + a11y ampliado (236 checks); play 172, engine 31
- [x] Entrega: `bisca-v4.html` / `bisca-final.html` (193.357 bytes, sha256 b4ad6526…77bc04)

## Ajuste de regra aprovado — Naipe livre (v5)
- [x] Pedido do usuário: a escolha do naipe deve ser livre (sem obrigação de seguir o naipe)
- [x] Motor: `legalMoves` devolve todas as cartas; `playCard` aceita qualquer índice válido; vencedor da vaza inalterado (trunfo mais alto; senão maior do naipe puxado; descarte de outro naipe nunca vence)
- [x] IA (fácil/médio/difícil) revalidada sob a nova regra: hierarquia e margens seguem válidas (32 testes engine)
- [x] UI: cartas nunca ficam bloqueadas; dica da mão vira "Clique/Toque numa carta para jogar"; removido o aviso "Siga o naipe"
- [x] Regras no jogo (modal) e documentação atualizadas para "naipe livre"
- [x] Testes atualizados: play 170, a11y 237, card-styles 62; build v5

## Extensão aprovada — Trilha musical de cassino (v6)
- [x] Pedido do usuário: música de fundo para dar ambiente de cassino real, gerada com o modelo de música do Gemini
- [x] Pesquisa da API (Gemini Interactions API / Lyria): `lyria-3-clip-preview` (30 s) e `lyria-4` (pago, ~45 s–5 min)
- [x] Gerações: `lyria-4` → "Casino Royale Lounge" (75 s, 92 BPM, lounge jazz instrumental); tentativas de ambiência descartadas por pulsos periódicos na análise espectral
- [x] Loop contínuo (`audio/make_loop.py`): recorte 0,45–70,0 s, dobra do final sobre o início com crossfade equal-power de 1,724 s alinhado a 26 compassos, normalização −20,3 LUFS, MP3 96 kbps 44,1 kHz
- [x] Build embute o MP3 em base64 (`{{BGM_URI}}` → `window.BISCA_BGM`), `<audio id="bg-music" loop>` no HTML; continua um único arquivo, zero rede
- [x] UI/áudio: inicia no primeiro gesto (autoplay policy), fade-in, loop; botão de som existente silencia/retoma SFX + música; preferência `muted` persistida
- [x] Testes: `tests/music.js` (22 checks) + regressão completa: engine 32, play 170, a11y 237, card-styles 62; build v6 (1.282.161 bytes)
- [x] Entrega: `bisca-v6.html` / `bisca-final.html` + cópia em `~/pesquisas/bisca-aaa/`

## Regra do Réle (v7)
- [x] Pedido do usuário: Réle concede quedas direto no placar — normal (Ás do naipe puxado) +1, trunfo (Ás de trunfo) +2
- [x] Motor 1.2.0: `playCard` detecta Ás vencedor, credita quedas a quem jogou o Ás, registra em `st.reles`,
      retorna `rele`; fim imediato da partida ao atingir a meta (mesmo no meio da mão, sem pontuar a mão inacabada)
- [x] IA ciente do Réle (heurística e Monte Carlo com quedas no valor de folha; N=32); equilíbrio revalidado
- [x] UI: float dourado + toast + pulso no placar + anúncio aria-live; modal de mão lista Réles; modal de vitória/derrota explica decisão por Réle
- [x] Regras no jogo (nova seção "Réle — bônus de quedas"), README/CONTRACT/LEIA-ME atualizados; modal continua cabendo em 1280x720
- [x] Correção de texto: mão sem quedas por pontos e sem 60-60 não diz mais "60 a 60"
- [x] Testes: engine 40, play 168–170, a11y 237, card-styles 62, music 22, rele 34
- [x] Build v7 + publicação no GitHub (mayconopenclaw/bisca-aaa)

## Correção da regra do Réle (v8)
- [x] Feedback do usuário: o Réle só acontece quando o Ás do mesmo naipe é jogado SOBRE o 7 puxado (não é qualquer Ás que vence); e não encerra a partida na hora — soma a queda e o jogo segue
- [x] Motor 1.3.0: detecção 7 puxado + Ás do mesmo naipe vencedor (normal +1 / trunfo +2, campo `over`); fim de partida checado só ao término da mão; em empate de meta no fim da mão vence quem chegou primeiro
- [x] IA: médio completa Réle com Ás sobre o 7 e evita puxar 7 contra Ás; Monte Carlo mantém quedas no valor de folha
- [x] UI/regras: textos corrigidos ("Ás do mesmo naipe sobre o 7", "não encerra a partida na hora"); modal de vitória mostra "Réles na última mão: Você +N"; modal de mão já não diz "60 a 60" fora de 60-60
- [x] Testes: engine 40, play 168–170, a11y 237, card-styles 62, music 22, rele 42; build v8 publicado no repo
