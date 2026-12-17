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
- [x] Rodada 1 · A
- [ ] Rodada 1 · B
- [ ] Rodada 1 · C
- [ ] Rodada 2 · A/B/C
- [ ] Rodada 3 · A/B/C
- [ ] Entrega final
