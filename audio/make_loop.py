#!/usr/bin/env python3
"""Turn the generated 'Casino Royale Lounge' track (Lyria 4) into a seamless
background loop for the self-contained Bisca HTML.

Pipeline:
  1. trim leading silence and the composed fade-out ending;
  2. fold the tail onto the head with an equal-power crossfade, loop length
     aligned to whole 4/4 bars of the track (~92.3 BPM), so the wrap from the
     last sample back to the first is sample-continuous;
  3. normalize to -20 LUFS (true peak <= -1.5 dBTP) and encode 96 kbps stereo
     MP3 at 44.1 kHz with a LAME/Xing gapless header.

Usage: python3 audio/make_loop.py <raw.mp3> <out.mp3>
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

SR = 48000
T_START = 0.45          # first musical onset (leading silence ends here)
T_END = 70.0            # end of the body, before the composed fade-out
CROSSFADE = 1.95        # seconds folded from the tail onto the head (~3 beats)
TARGET_I = -20.0        # integrated loudness, LUFS (background level before UI volume)
TARGET_TP = -1.5        # true peak, dBTP
OUT_BITRATE = "96k"
OUT_SR = 44100


def decode(path: str) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ar", str(SR), "-ac", "2", "-f", "f32le", "-"],
        capture_output=True, check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float32)


def measure_beat(mono: np.ndarray):
    """Estimate quarter-note period (BPM ~92) from the spectral-flux onset envelope."""
    hop, win = 512, 2048
    nf = 1 + (len(mono) - win) // hop
    w = np.hanning(win).astype(np.float32)
    idx = np.arange(win)[None, :] + hop * np.arange(nf)[:, None]
    S = np.abs(np.fft.rfft(mono[idx] * w, axis=1))
    flux = np.maximum(0, np.log1p(50 * S)[1:] - np.log1p(50 * S)[:-1]).sum(1)
    flux = flux - flux.mean()
    fr = SR / hop
    best = (0.0, 0.0, 0.0)
    for bpm in np.arange(88.0, 97.0, 0.05):
        period = 60.0 / bpm
        for phi in np.arange(0.0, period, 0.02):
            grid = np.arange(phi, len(flux) / fr, period)
            vals = flux[np.clip((grid * fr).astype(int), 0, len(flux) - 1)]
            score = vals.mean()
            if score > best[0]:
                best = (score, period, phi)
    return best[1], best[2]


def loop_signal(audio: np.ndarray, xfade_s: float, loop_len_s: float) -> np.ndarray:
    """Equal-power fold: out[i] = tail[i] * cos + head[i] * sin for i < X."""
    x = int(round(xfade_s * SR))
    n = int(round(loop_len_s * SR))
    assert n + x <= len(audio), "crossfade does not fit in the trimmed body"
    out = audio[: n + x].copy()
    theta = (np.arange(x, dtype=np.float32) / (x - 1)) * (np.pi / 2)
    w_tail = np.cos(theta)[:, None]
    w_head = np.sin(theta)[:, None]
    head = audio[:x]
    tail = audio[n : n + x]
    out[:x] = tail * w_tail + head * w_head
    return out[:n]


def loudnorm_two_pass(src_wav: str, dst_wav: str):
    probe = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", src_wav, "-af",
         f"loudnorm=I={TARGET_I}:TP={TARGET_TP}:LRA=11:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True,
    ).stderr
    data = json.loads(probe[probe.rindex("{"): probe.rindex("}") + 1])
    af = (
        f"loudnorm=I={TARGET_I}:TP={TARGET_TP}:LRA=11:measured_I={data['input_i']}:"
        f"measured_TP={data['input_tp']}:measured_LRA={data['input_lra']}:"
        f"measured_thresh={data['input_thresh']}:offset={data['target_offset']}:"
        "linear=true:print_format=summary"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", src_wav, "-af", af,
         "-ar", str(OUT_SR), "-c:a", "pcm_s24le", dst_wav],
        check=True,
    )


def main() -> int:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    raw_path, out_path = sys.argv[1], sys.argv[2]
    audio = decode(raw_path)
    body = audio[int(T_START * SR): int(T_END * SR)]
    print(f"raw {len(audio)/SR:.3f}s  trimmed body {len(body)/SR:.3f}s")

    period, phase = measure_beat(body.mean(1))
    bpm = 60.0 / period
    # whole bars (4 beats) closest to (body - crossfade) length
    target = len(body) / SR - CROSSFADE
    bars = int(round(target / (4 * period)))
    loop_len = bars * 4 * period
    xfade = len(body) / SR - loop_len
    print(f"beat {period:.4f}s ({bpm:.2f} BPM, phase {phase:.2f}s)  bars {bars}  "
          f"loop {loop_len:.3f}s  crossfade {xfade:.3f}s")
    if xfade <= 0.5 or xfade > 4.0:
        raise SystemExit(f"crossfade out of range: {xfade:.2f}s")

    out = loop_signal(body, xfade, loop_len)
    # sanity: boundary continuity (last sample -> first sample of the loop)
    edge = float(np.abs(out[-1] - out[0]).max())
    local = float(np.abs(np.diff(out, axis=0)).max())
    print(f"loop {len(out)/SR:.3f}s  boundary jump {edge:.5f} (max local diff {local:.5f})")

    with tempfile.TemporaryDirectory() as td:
        raw_wav = str(Path(td) / "loop_raw.wav")
        norm_wav = str(Path(td) / "loop_norm.wav")
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2",
             "-i", "-", "-c:a", "pcm_f32le", raw_wav],
            input=out.astype(np.float32).tobytes(), check=True,
        )
        loudnorm_two_pass(raw_wav, norm_wav)
        Path(out_path).parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", norm_wav, "-map_metadata", "-1",
             "-c:a", "libmp3lame", "-b:a", OUT_BITRATE, "-ar", str(OUT_SR), "-ac", "2",
             "-id3v2_version", "0", "-write_xing", "1", out_path],
            check=True,
        )
    print(f"wrote {out_path} ({Path(out_path).stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
