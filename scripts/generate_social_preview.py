#!/usr/bin/env python3
"""Capture the homepage as animated and still social preview images."""

import argparse
import json
import shutil
import subprocess
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
WIDTH = 1200
HEIGHT = 630
FRAME_COUNT = 8
FRAME_DELAY_MS = 250
DEMO_START_MS = 1000
CAPTURE_SETTLE_MS = 2000
WEBP_QUALITY = 78
MAX_IMAGE_BYTES = 1_000_000

PREVIEW_VARIANTS = {
    "index": {
        "base_name": "social-preview",
        "eyebrow": "New Year's Eve · Countdown & Fireworks",
        "headline": "Send a personalized New Year's Eve card to your friends!",
        "cta": "Create your Message Card →",
    },
    "share": {
        "base_name": "social-preview-share",
        "eyebrow": "New Year's Eve · A card for you",
        "headline": "You have received a personalized New Year's Eve card!",
        "cta": "View your card →",
    },
}

PREVIEW_STYLE = """
    body { overflow: hidden !important; }
    #countdown, #thanks-text, .icon-bar, #edit-handles, #context-menu,
    #background-menu, #edit-hint {
        display: none !important;
    }
    #social-preview-overlay {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: flex-end;
        padding: 44px 64px;
        color: #fff;
        font-family: Arial, sans-serif;
        background: linear-gradient(180deg, transparent 30%, rgba(2, 8, 24, .12) 54%, rgba(2, 8, 24, .88) 100%);
        pointer-events: none;
    }
    #social-preview-overlay .eyebrow {
        margin: 0 0 12px;
        color: #a9cbff;
        font-size: 17px;
        font-weight: 700;
        letter-spacing: .16em;
        text-transform: uppercase;
    }
    #social-preview-overlay h1 {
        max-width: 900px;
        margin: 0 0 22px;
        font-size: 54px;
        line-height: 1.08;
        text-shadow: 0 2px 14px rgba(0, 0, 0, .65);
    }
    #social-preview-overlay .cta {
        display: inline-block;
        padding: 13px 22px;
        border: 1px solid rgba(255, 255, 255, .45);
        border-radius: 8px;
        background: #2878f0;
        color: #fff;
        font-size: 20px;
        font-weight: 700;
        box-shadow: 0 3px 14px rgba(0, 0, 0, .35);
    }
"""


class QuietRequestHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/__social_preview_capture__":
            query = parse_qs(url.query)
            demo_time = query.get("demoTime", [str(DEMO_START_MS)])[0]
            variant_name = query.get("variant", ["index"])[0]
            variant = PREVIEW_VARIANTS.get(variant_name, PREVIEW_VARIANTS["index"])
            body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
html, body {{ width: 100%; height: 100%; margin: 0; overflow: hidden; }}
iframe {{ display: block; width: {WIDTH}px; height: {HEIGHT}px; border: 0; }}
</style></head>
<body>
<iframe src="/?demo=1&amp;demoTime={demo_time}"></iframe>
<script>
const frame = document.querySelector('iframe');
frame.addEventListener('load', () => {{
    const doc = frame.contentDocument;
    const style = doc.createElement('style');
    style.textContent = {json.dumps(PREVIEW_STYLE)};
    doc.head.appendChild(style);

    const overlay = doc.createElement('div');
    overlay.id = 'social-preview-overlay';
    const eyebrow = doc.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = {json.dumps(variant["eyebrow"])};
    const headline = doc.createElement('h1');
    headline.textContent = {json.dumps(variant["headline"])};
    const cta = document.createElement('span');
    cta.className = 'cta';
    cta.textContent = {json.dumps(variant["cta"])};
    overlay.append(eyebrow, headline, cta);
    doc.body.appendChild(overlay);
}}, {{ once: true }});
</script>
</body></html>"""
            body = body.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def capture_frames(chromium_path, frame_count, frame_delay_ms, frame_dir, variant_name="index"):
    handler = lambda *args, **kwargs: QuietRequestHandler(
        *args,
        directory=str(ROOT),
        **kwargs,
    )
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    try:
        base_url = f"http://127.0.0.1:{server.server_port}/__social_preview_capture__"
        for index in range(frame_count):
            frame_path = frame_dir / f"frame-{index:02d}.png"
            demo_time = DEMO_START_MS + index * frame_delay_ms
            url = f"{base_url}?demoTime={demo_time}&variant={variant_name}"
            command = [
                chromium_path,
                "--headless",
                "--disable-gpu",
                "--disable-dev-shm-usage",
                "--hide-scrollbars",
                "--force-device-scale-factor=1",
                f"--window-size={WIDTH},{HEIGHT}",
                "--run-all-compositor-stages-before-draw",
                f"--virtual-time-budget={CAPTURE_SETTLE_MS}",
                f"--screenshot={frame_path}",
            ]
            command.append(url)
            result = subprocess.run(
                command,
                capture_output=True,
                text=True,
                timeout=90,
            )
            if result.returncode != 0 or not frame_path.is_file():
                raise RuntimeError(
                    f"Chromium failed to capture frame {index + 1}: "
                    f"{result.stderr.strip() or result.stdout.strip()}"
                )
    finally:
        server.shutdown()
        server.server_close()
        server_thread.join()


def count_firework_pixels(frame):
    sky = frame.crop((0, 0, WIDTH, int(HEIGHT * 0.6)))
    pixels = sky.load()
    vivid = 0
    for y in range(sky.height):
        for x in range(sky.width):
            red, green, blue = pixels[x, y]
            high = max(red, green, blue)
            if high > 120 and high - min(red, green, blue) > 60:
                vivid += 1
    return vivid


def pick_static_frame(frames):
    return max(frames, key=count_firework_pixels)


def write_images(frame_dir, frame_count, webp_quality, frame_delay_ms, base_name="social-preview"):
    frames = [
        Image.open(frame_dir / f"frame-{index:02d}.png").convert("RGB")
        for index in range(frame_count)
    ]
    if any(frame.size != (WIDTH, HEIGHT) for frame in frames):
        raise RuntimeError("Browser captured an unexpected preview image size.")

    ASSETS.mkdir(parents=True, exist_ok=True)
    png_path = ASSETS / f"{base_name}.png"
    webp_path = ASSETS / f"{base_name}.webp"
    static_frame = pick_static_frame(frames)
    static_frame.save(png_path, format="PNG", optimize=True)
    if png_path.stat().st_size > MAX_IMAGE_BYTES:
        static_frame.quantize(
            colors=256,
            method=Image.Quantize.MEDIANCUT,
            dither=Image.Dither.NONE,
        ).save(png_path, format="PNG", optimize=True)

    quality = webp_quality
    while True:
        frames[0].save(
            webp_path,
            format="WEBP",
            save_all=True,
            append_images=frames[1:],
            duration=frame_delay_ms,
            loop=0,
            quality=quality,
            method=6,
        )
        if webp_path.stat().st_size <= MAX_IMAGE_BYTES:
            break
        if quality <= 10:
            raise RuntimeError("Could not compress the animated preview below 1 MB.")
        quality = max(10, quality - 8)

    print(f"Created {png_path} ({png_path.stat().st_size:,} bytes)")
    print(f"Created {webp_path} ({webp_path.stat().st_size:,} bytes at quality {quality})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--chromium",
        help="Chromium executable path (defaults to chromium on PATH)",
    )
    parser.add_argument("--frames", type=int, default=FRAME_COUNT)
    parser.add_argument("--frame-delay", type=int, default=FRAME_DELAY_MS)
    parser.add_argument("--webp-quality", type=int, default=WEBP_QUALITY)
    args = parser.parse_args()

    if args.frames < 2:
        parser.error("--frames must be at least 2 to create an animated WebP")
    if not 0 <= args.webp_quality <= 100:
        parser.error("--webp-quality must be between 0 and 100")
    if args.frame_delay < 20:
        parser.error("--frame-delay must be at least 20 milliseconds")

    chromium_path = args.chromium or shutil.which("chromium") or shutil.which("chromium-browser")
    if not chromium_path:
        parser.error("Chromium not found; install it or pass --chromium /path/to/chromium")
    if not Path(chromium_path).is_file():
        parser.error(f"Chromium executable not found: {chromium_path}")

    for variant_name, variant in PREVIEW_VARIANTS.items():
        with tempfile.TemporaryDirectory(prefix="social-preview-", dir=ROOT) as temp_dir:
            frame_dir = Path(temp_dir)
            capture_frames(
                chromium_path,
                args.frames,
                args.frame_delay,
                frame_dir,
                variant_name,
            )
            write_images(
                frame_dir,
                args.frames,
                args.webp_quality,
                args.frame_delay,
                variant["base_name"],
            )


if __name__ == "__main__":
    main()
