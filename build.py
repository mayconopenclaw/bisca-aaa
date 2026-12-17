#!/usr/bin/env python3
"""Build the single-file Bisca HTML: python3 build.py <tag> -> dist/bisca-<tag>.html"""
import base64
import sys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
BGM = ROOT / "audio" / "bgm-loop.mp3"


def main() -> int:
    tag = sys.argv[1] if len(sys.argv) > 1 else "dev"
    tpl = (SRC / "index.tpl.html").read_text(encoding="utf-8")
    css = (SRC / "style.css").read_text(encoding="utf-8")
    js = "\n".join(
        (SRC / name).read_text(encoding="utf-8")
        for name in ("engine.js", "audio.js", "ui.js")
    )
    if "{{CSS}}" not in tpl or "{{JS}}" not in tpl:
        raise SystemExit("template placeholders missing")
    bgm_uri = ""
    if BGM.exists():
        bgm_uri = "data:audio/mpeg;base64," + base64.b64encode(BGM.read_bytes()).decode("ascii")
    out = tpl.replace("{{CSS}}", css).replace("{{JS}}", js).replace("{{BGM_URI}}", bgm_uri)
    if "{{" in out:
        raise SystemExit("unresolved placeholder in built file")
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    path = dist / f"bisca-{tag}.html"
    path.write_text(out, encoding="utf-8")
    extra = f", bgm {BGM.stat().st_size:,} bytes embedded" if bgm_uri else ", no bgm"
    print(f"built {path} ({len(out):,} bytes{extra})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
