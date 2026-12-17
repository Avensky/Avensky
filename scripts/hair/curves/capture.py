"""Capture an angled fitted card against a loopback Vite development server."""

import argparse
import base64
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import Error, sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("actor", "hair", "top", "recipe", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--body", type=Path, help="Full BODY_WARDROBE donor if the actor uses cut clothing")
    parser.add_argument("--port", type=int, default=5173)
    parser.add_argument("--chromium", help="Optional installed Chromium executable")
    parser.add_argument("--yaw", type=float, default=0)
    parser.add_argument("--view", choices=("front", "side", "profile", "back"), default="front")
    parser.add_argument("--size", type=int, choices=(320, 640, 960), default=320)
    parser.add_argument("--no-bangs", action="store_true")
    parser.add_argument("--no-braid", action="store_true")
    args = parser.parse_args()
    recipe = json.loads(args.recipe.read_text())
    sources = {"actor": args.actor, "hair": args.hair, "top": args.top, "body": args.body or args.actor}
    base = f"http://127.0.0.1:{args.port}"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        page.route(base + "/__hair-review", lambda route: route.fulfill(content_type="text/html", body="<title>Hair review</title>"))
        def asset(route):
            source = sources[urlsplit(route.request.url).path.rsplit("/", 1)[-1]]
            route.fulfill(path=source, content_type="model/gltf-binary")
        page.route(base + "/__hair-input/*", asset)
        for attempt in range(3):
            page.goto(base + "/__hair-review")
            try:
                page.evaluate("""async () => {
                  await import('/@vite/client');
                  const { capture } = await import('/scripts/capture-hairstyle-card.ts');
                  window.captureHair = capture;
                }""")
                break
            except Error as error:
                if attempt == 2 or "import" not in str(error):
                    raise
                page.wait_for_timeout(1000)
        data = page.evaluate("([id,...options]) => window.captureHair(id,id,...options)", [recipe["mesh"], args.yaw, args.view, args.size, not args.no_bangs, not args.no_braid])
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(base64.b64decode(data, validate=True))
        browser.close()


if __name__ == "__main__":
    main()
