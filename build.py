#!/usr/bin/env python3
"""Build the single-file Bisca HTML: python3 build.py <tag> -> dist/bisca-<tag>.html"""
import sys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"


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
    out = tpl.replace("{{CSS}}", css).replace("{{JS}}", js)
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    path = dist / f"bisca-{tag}.html"
    path.write_text(out, encoding="utf-8")
    print(f"built {path} ({len(out):,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
