# Áudio da Bisca (v6)

## Arquivos

- `source-lyria4-casino-royale-lounge.mp3` — faixa original gerada pela API Gemini
  (modelo `lyria-4`, "Casino Royale Lounge", 75,264 s, 48 kHz estéreo, 1.812.516 bytes).
- `bgm-loop.mp3` — loop de fundo embutido no HTML (67,826 s, 44,1 kHz estéreo,
  96 kbps, 814.706 bytes; −20,3 LUFS integrado, pico −5,8 dBFS).
- `make_loop.py` — script reproduzível que gera `bgm-loop.mp3` a partir do original.

## Geração (Lyria 4 / Gemini Interactions API)

- Modelo: `lyria-4` (Paid Tier, US$ 0,10 por geração)
- Interaction ID: `v1_ChdRN29qYThDbEs2TEF4ZElQLWQ2U2dRZxIXUTdvamE4Q2xLNkxBeGRJUC1kNlNnUWc`
- Data: 2026-12-17
- Saída do modelo: faixa instrumental de lounge jazz "Casino Royale Lounge",
  ~75 s, 92 BPM, piano upright com acordes de sétima, contrabaixo acústico em
  walking bass, bateria com escovado, vibrafone e trompete com surdina ao fundo.
- Prompt (resumo): trilha instrumental de lounge de cassino elegante, jazz
  mid-century, piano + baixo + bateria com escovado, vibrafone e trompete suave,
  ambiente acolhedor e discreto para música de fundo de um jogo de cartas, sem
  vocais, loop contínuo.

Também foram gerados clipes de 30 s com `lyria-3-clip-preview` (música e
tentativas de "room tone" com cliques/murmúrio); a análise espectral mostrou
pulsos periódicos indesejados nos ambientes, então só a faixa `lyria-4` foi
usada.

## Processamento do loop (`make_loop.py`)

1. Corte da silêncio inicial: início em 0,45 s (primeiro ataque musical).
2. Corte do fade-out composto: fim em 70,0 s (antes do fade de encerramento).
3. Dobra do final sobre o início com crossfade de potência igual (1,724 s),
   com comprimento do loop alinhado a 26 compassos 4/4 de 92 BPM → 67,826 s.
   O wrap do último sample para o primeiro é contínuo por construção.
4. Normalização em dois passes para −20 LUFS (true peak ≤ −1,5 dBTP) e
   codificação MP3 96 kbps estéreo 44,1 kHz com header LAME/Xing (gapless).

Para refazer:

```bash
python3 audio/make_loop.py audio/source-lyria4-casino-royale-lounge.mp3 audio/bgm-loop.mp3
python3 build.py v6
```
