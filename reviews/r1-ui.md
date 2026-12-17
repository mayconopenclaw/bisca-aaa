# r1b — Revisão visual e de composição da mesa (Bisca)

Escopo: `src/style.css`, `src/index.tpl.html`, apresentação em `src/ui.js`. Motor/regras intactos.
Build: `dist/bisca-r1b.html` (127 KB, 0 ocorrências de `http`). Screenshots: `reviews/r1b/` (15 telas).
Testes: `engine.test.js` 28/28; `play.js` **58 checks PASS**; `shots.js` ok, 0 erros de console (desktop e mobile).

## O que mudou (antes → depois)

| Área | Antes (r1a/r0) | Depois (r1b) |
|---|---|---|
| Composição desktop | trick-zone `1fr` + deck pequeno colado à direita; ~65% de vazio morto | vaza e painel Vira/Monte/Trunfo formam um **cluster central** (gap 54px no topo), vaza dentro de um "tapete" oval com ornamento ao fundo, cartas maiores |
| Tamanhos (1280×800) | mão 104 / vaza 100 / oponente 52 / deck 74 px | mão 118 / vaza 112 / oponente 58 / deck 88 px; em ≤740px de altura: 104/100/52/80 px |
| Vira/Monte/Trunfo | contador `33` absoluto por cima do rótulo; trunfo em pílula apagada | contador virou **chip ao lado de "Monte"** (sem sobreposição); trunfo é um **selo dourado** com ícone em medalhão e brilho na cor do naipe |
| Cartas | índices 0.172·cw, nome de figura apertado, ouros #9c711c, verso simples | índices 0.20·cw + 2px de respiro; figuras com padding/brackets e nome 0.08·cw; tinta por naipe recalibrada (copas #b31d2c, espadas #1a2a5e, ouros #8a5a0b, paus #0e5c34); **verso** com treliça dupla, moldura retangular dupla e medalhão circular atrás do "B" |
| Mesa/premium | linha oval 10% de opacidade, sem watermark | anel duplo (linha + tracejado) mais presente, tapete da vaza com brilho radial interno e ornamento `orn-flourish` a 22% |
| Mobile 390×844 | vira/monte/trunfo à direita com cartas ~55 px e vazio central | layout em **2 linhas**: tapete da vaza no centro e bandeja horizontal `VIRA · MONTE × · TRUNFO` logo abaixo; mão com cartas 26vw (~101×144 px); cartas do oponente 54 px |
| Animação | entrada de 46px, vencedora glow suave, `+N` solto | distribuição em leque (stagger 70ms), cartas entram na vaza de cima/baixo (~130–140px), **vencedora** com anel duplo + halo pulsante e perdedora dessaturada/reduzida; float vira selo `+N pontos` ancorado sobre a carta vencedora; `handIn` vindo do lado do monte; tudo desligado em `prefers-reduced-motion` |
| Affordance de toque | cartas sem sinal | no seu turno: cartas jogáveis elevam 5px com contorno/brilho dourado + hint textual "Toque para jogar" / "Siga o naipe" na barra da mão (some quando o botão de troca aparece) |
| Topbar/placar | "Vaza 1/20"/"meta 3 quedas" 8.5–9px e 52% de opacidade | placar com "pts" ao lado dos números, "Vaza 1/20" 10.5px/90%, "meta 3 quedas" 9px/80%, divisórias internas e rótulos 10px/84% |
| Regras | 1 coluna, cortava no fim sem indicação, microtexto 50–72% | **2 colunas** no desktop (fecha em 1280×800 sem rolagem); em 720px e mobile rola com **fade + "role para ver mais" + chevron animado** e scrollbar fina dourada; texto 12–12.5px com contraste 86–96% |
| Modal de mão/partida | trilho único `Você ○○○○○ Oponente` ambíguo | **painel "Quedas"** em 2 cartões espelhados: `VOCÊ ●●○ 2` × `1 ○○○ OPONENTE`, mesma ordem de leitura nos dois lados, marcador do líder destacado; números da mão com unidade "pts"; frase "Você/O oponente ganhou N queda(s)" |
| Menu | leque mobile encostava/cobria o kicker | fallback mobile: leque maior (100–126px) com menos sobreposição; kicker/título sem colisão |

## Evidências (medidas via `getBoundingClientRect`, 0 overflow em todos)

- **1280×720**: `overflowX/Y = 0/0`. Topbar 0–82; oponente 124–202; vaza 306–716 × 260–454; painel 760–974 × 257–457 (alinhados no mesmo eixo vertical); mão 546–708 (dentro de 720).
- **1280×800 / 1440×810**: mesmos blocos, vaza ~410×220, painel ~238×214; mão termina em 788/798.
- **390×844**: `overflowX/Y = 0/0`. Vaza 30–360 × 240–429; bandeja Vira/Monte/Trunfo 48–342 × 502–631; **8px** entre a bandeja (631) e a barra da mão (639); mão 673–834 (≤844). Alvo de toque das cartas ~101×144 px (teste exige ≥56×80).
- **Regras**: 1280×800 `scrollHeight = clientHeight = 727` (sem fade); 1280×720 `727 vs 660` → fade visível; 390×844 `1172 vs 774` → fade visível.
- Screenshots inspecionados (JPEG ≤900px): 01/04/05/06/09/10/11/13/14. Sem textos cortados, sobreposições indevidas ou artefatos.

## Problemas encontrados e decisões

- O `animation-fill-mode: both` antigo em `from-me/from-ai` continuava aplicando `transform:none` na carta e anulava o `transform` de `.winner`; trocado por `backwards` para a carta manter a elevação/escala do destaque.
- O contador do monte estava posicionado em absoluto sobre o rótulo; foi movido para o cabeçalho do bloco (`zone-head`) mantendo o id `#monte-count` e a atualização de opacidade no `ui.js`.
- O modal passou a ter rolagem em `#modal-scroll` (o card usa `overflow:hidden`); `#modal-body`, ids e `data-action` preservados — `play.js` seguiu passando sem ajustes.
- Contraste: várias legendas estavam entre 50–72% de alfa; subidas para 80–96% sem perder a hierarquia.

## Pendências / observações

- Em 1280×720 o modal de regras ainda rola ~67px (com fade/indicador); em 800+ fecha inteiro.
- `reviews/r1b/*.png` tem ~1,5 MB cada (galeria); os JPEGs de inspeção ficam em `scratch/jpg/` (fora do git).
- `PLAN.md` (não rastreado, de outro fluxo) não foi incluído no commit.
- Bônus não aplicado por tempo: selo textual "VAZA" junto à carta vencedora e variação de flip 3D no virar da vira.
