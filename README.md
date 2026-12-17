# Bisca — jogo de cartas em HTML único

Jogo de **bisca** (2 jogadores, baralho de 40 cartas) entregue como **um único `.html`
autocontido**: sem CDN, sem fontes externas, sem imagens ou áudio externos. As cartas são
desenhadas em CSS/SVG, os efeitos sonoros são sintetizados em WebAudio e a trilha de fundo
(lounge de cassino, gerada com Lyria 4) é embutida no arquivo como MP3 em base64.

## Entregáveis
- `dist/bisca-final.html` — build final (também em `~/pesquisas/bisca-aaa/`).
- `dist/bisca-v1.html`, `bisca-v2.html`… — versões por rodada de revisão.

## Regras implementadas
- Baralho de 40 cartas: **A, 7, R, V, D, 6, 5, 4, 3, 2** em Copas, Espadas, Ouros e Paus.
- Noves: 3 cartas para cada jogador; a próxima é a **vira** (define o trunfo e é a última comprada).
- Vaza (regra da casa — naipe livre): quem responde pode jogar **qualquer carta, de qualquer naipe**
  (não há obrigação de seguir o naipe); trunfo mais alto vence; senão a maior do naipe puxado.
- Pontos: A=11, 7=10, R=4, V=3, D=2 → **120 por mão**; 20 vazas por mão.
- Após a vaza, o vencedor compra primeiro, o outro depois (vira por último).
- **Troca do 2 pela vira**: quem tem o 2 do trunfo troca pela vira na sua vez enquanto o monte
  tiver mais de uma carta; o 2 vira a nova vira e o trunfo não muda.
- Quedas por pontos: 61–90 = 1 · 91–119 = 2 · 120 = 3 · 60–60 = ninguém. Partida até **3 quedas**.
- **Réle (v8)**: quando o adversário puxa o **7** e você responde com o **Ás do mesmo naipe**, você faz um
  Réle: **+1 queda** (Réle normal, 7 de naipe comum) ou **+2 quedas** (Réle de trunfo, 7 de trunfo),
  creditadas a quem jogou o Ás, direto no placar e independentes dos pontos das cartas. Ás que vence sem
  ser sobre o 7 (ou 7 e Ás de naipes diferentes) **não** é Réle. O Réle **não encerra a partida na
  hora**: a mão continua, os pontos são somados ao final e quem tiver **3 quedas** vence.
- Dificuldades: **Fácil**, **Médio**, **Difícil** (IA por heurística e Monte Carlo determinizado).

## Estilos de cartas
O menu tem o seletor **Estilo das cartas** (Clássico · Lusitano · Clube), com prévia ao vivo
no leque de cartas do menu. A escolha fica salva em `bisca.prefs.v1` (`cardStyle`) e vale para
mãos, vazas, vira, monte e versos:
- **Clássico** — baralho de mesa: painel de corte com letra e coroa, naipes franceses.
- **Lusitano** — baralho português ilustrado: papel envelhecido, naipes cálice/espada/moeda/bastão,
  figuras de Rei, Dama e Valete em painel em arco com fita de nome, verso vinho.
- **Clube** — minimalista: branco, faixa lateral colorida, naipes planos, corte tipográfico
  (coroa + letra + nome) e verso branco com losangos esmeralda.

## Trilha sonora (v6)
O jogo tem música de fundo instrumental (lounge jazz de cassino, ~68 s em loop) embutida no
próprio HTML como `data:audio/mpeg;base64` — continua funcionando via `file://`, sem rede.
- Começa no primeiro gesto do usuário (clique/toque/tecla), com fade-in, respeitando a
  política de autoplay dos navegadores.
- O botão de **som** (menu e mesa) controla efeitos e música juntos; a preferência `muted`
  fica salva em `bisca.prefs.v1`. Ao desligar, a música pausa em fade; ao religar, retoma
  do mesmo ponto.
- A faixa foi gerada com **Lyria 4** (`lyria-4`, Gemini API) e transformada em loop
  contínuo por `audio/make_loop.py` (recorte, crossfade de potência igual alinhado a 26
  compassos de 92 BPM, normalização a −20,3 LUFS, MP3 96 kbps). Detalhes e proveniência em
  `audio/README.md`.
- Tamanho do build com áudio: ~1,28 MB (HTML 193 KB + MP3 815 KB em base64).

## Desenvolvimento
```
src/engine.js      regras + IA (também carrega em Node)
src/audio.js       SFX WebAudio + trilha de fundo embutida
src/ui.js          DOM, fluxo, modais, localStorage, BISCA_TEST
src/style.css      todo o CSS (cartas, mesa, animações)
src/index.tpl.html shell com {{CSS}} / {{JS}} / {{BGM_URI}}
build.py           concatena e embute CSS/JS/MP3 → dist/bisca-<tag>.html
audio/             faixa original (Lyria 4), loop embutido, make_loop.py e README
tests/engine.test.js   regras, fuzz e equilíbrio da IA (Node)
tests/play.js          fluxo completo, mobile, teclado, erros de console (Playwright)
tests/a11y.js          acessibilidade: alvos, contraste, foco, viewports (Playwright)
tests/card-styles.js   seletor e render dos 3 estilos de carta (Playwright)
tests/music.js         trilha embutida: autoplay no gesto, loop, mudo/retomada, persistência
tests/rele.js          regra do Réle: +1/+2 quedas, IA, fim imediato, modais, regras (Playwright)
tests/shots-rele.js    capturas do Réle (float, modais, regras) em reviews/rele-shots/
tests/shots-styles.js  galeria dos 3 estilos (menu/jogo/mobile)
tests/shots.js         galeria de screenshots (reviews/<tag>/)
```
```
python3 build.py <tag>
node tests/engine.test.js
export NODE_PATH=$(npm root -g)
node tests/play.js dist/bisca-<tag>.html <tag>
node tests/a11y.js dist/bisca-<tag>.html <tag>
node tests/card-styles.js dist/bisca-<tag>.html <tag>
node tests/music.js dist/bisca-<tag>.html <tag>
node tests/shots.js dist/bisca-<tag>.html <tag>
```

## Processo de revisão
Três rodadas com três agentes cada (regras, interface/IA, QA/acessibilidade), cada um
audita, corrige e implementa melhorias, com build e testes ao final. O detalhamento está em
`CONTRACT.md` e nos relatórios `reviews/`.
