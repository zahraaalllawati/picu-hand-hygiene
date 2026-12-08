"""Generate the PICU Hands home-screen icons and manifest for one colour template.

Usage: python3 tools/make_icons.py scrubs|lagoon|raspberry|night
Needs Playwright with Chromium (pip install playwright && playwright install chromium).
"""
import json
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

BRANDS = {
    "scrubs": {"bg": "#0A6B78", "hand": "#FFFFFF", "dots": ["#FF6B5E", "#A99BFF", "#FFCF33", "#3FD0BF", "#7DB8FF"], "theme": "#0A6B78", "page": "#F0F7F8", "edge": None},
    "lagoon": {"bg": "#5146C9", "hand": "#FFFFFF", "dots": ["#FF6B5E", "#D4CCFF", "#FFCF33", "#2FD3B9", "#7DB8FF"], "theme": "#5146C9", "page": "#F3F2FF", "edge": None},
    "raspberry": {"bg": "#C2255C", "hand": "#FFFFFF", "dots": ["#FFA094", "#C9BFFF", "#FFD43B", "#63E6BE", "#8CC4FF"], "theme": "#C2255C", "page": "#FFF0F6", "edge": None},
    "night": {"bg": "#16263D", "hand": "#3DDC97", "dots": ["#FF6B81", "#A99BFF", "#FFCF33", "#3FD0BF", "#6AA9FF"], "theme": "#16263D", "page": "#0F1B2D", "edge": "#2A3B55"},
}

MARK = (
    '<g fill="{hand}"><rect x="186" y="150" width="40" height="170" rx="20"/><rect x="234" y="128" width="40" height="190" rx="20"/>'
    '<rect x="282" y="140" width="40" height="180" rx="20"/><rect x="330" y="176" width="36" height="150" rx="18"/>'
    '<rect x="180" y="250" width="190" height="170" rx="70"/><rect x="150" y="236" width="46" height="140" rx="23" transform="rotate(-30 196 376)"/></g>'
    '<path d="M276 272c0 0-34 38-34 62a34 34 0 0 0 68 0c0-24-34-62-34-62z" fill="{bg}"/>'
    '<circle cx="106" cy="168" r="22" fill="{d0}"/><circle cx="164" cy="96" r="22" fill="{d1}"/><circle cx="256" cy="66" r="22" fill="{d2}"/>'
    '<circle cx="348" cy="96" r="22" fill="{d3}"/><circle cx="406" cy="168" r="22" fill="{d4}"/>'
)


def svg(b, rounded=True, scale=1.0):
    mark = MARK.format(hand=b["hand"], bg=b["bg"], d0=b["dots"][0], d1=b["dots"][1], d2=b["dots"][2], d3=b["dots"][3], d4=b["dots"][4])
    back = f'<rect width="512" height="512" rx="112" fill="{b["bg"]}"/>' if rounded else f'<rect width="512" height="512" fill="{b["bg"]}"/>'
    if rounded and b["edge"]:
        back += f'<rect x="6" y="6" width="500" height="500" rx="106" fill="none" stroke="{b["edge"]}" stroke-width="12"/>'
    off = 256 * (1 - scale)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{back}<g transform="translate({off} {off}) scale({scale})">{mark}</g></svg>'


def main(name):
    b = BRANDS[name]
    root = pathlib.Path(__file__).resolve().parent.parent
    icons = root / "icons"
    icons.mkdir(exist_ok=True)
    (icons / "favicon.svg").write_text(svg(b), encoding="utf-8")
    jobs = [("icon-192.png", 192, svg(b), True), ("icon-512.png", 512, svg(b), True),
            ("maskable-512.png", 512, svg(b, rounded=False, scale=0.78), False),
            ("apple-touch-icon.png", 180, svg(b, rounded=False, scale=0.88), False)]
    with sync_playwright() as p:
        browser = p.chromium.launch(**({"executable_path": os.environ["CHROME"], "args": ["--no-sandbox"]} if os.environ.get("CHROME") else {}))
        for fname, size, s, transparent in jobs:
            page = browser.new_page(viewport={"width": size, "height": size})
            page.set_content(f'<html><body style="margin:0;background:transparent">{s.replace("<svg ", f"<svg width={size} height={size} ", 1)}</body></html>')
            page.screenshot(path=str(icons / fname), omit_background=transparent)
            page.close()
        browser.close()
    manifest = {
        "name": "PICU Hands: hand hygiene audit",
        "short_name": "PICU Hands",
        "description": "Training and WHO 5 Moments hand hygiene audits for the PICU.",
        "start_url": "./index.html?source=homescreen",
        "scope": "./",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": b["page"],
        "theme_color": b["theme"],
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }
    (root / "manifest.webmanifest").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print("icons and manifest written for", name)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "scrubs")
