#!/usr/bin/env python3
"""Generate the VoxGuard logo via OpenRouter's gpt-image-1.5 model."""

import json
import base64
import urllib.request
import ssl
import os

API_KEY = os.environ.get("OPENROUTER_API_KEY", "")
if not API_KEY:
    print("ERROR: Set OPENROUTER_API_KEY environment variable")
    raise SystemExit(1)
OUTPUT = os.path.join(os.path.dirname(__file__), "..", "assets", "logo.png")

# Work around macOS Python SSL cert issue
ssl_ctx = ssl.create_default_context()
try:
    import certifi
    ssl_ctx.load_verify_locations(certifi.where())
except ImportError:
    ssl_ctx.check_hostname = False
    ssl_ctx.verify_mode = ssl.CERT_NONE

payload = json.dumps({
    "model": "openai/gpt-5-image",
    "messages": [
        {
            "role": "user",
            "content": (
                "Design a premium app icon logo on a transparent background. "
                "The icon is a bold, geometric shield shape centered perfectly in the frame. "
                "Inside the shield, a clean 3-peak audio waveform (like an ECG/sound wave) runs horizontally through the center. "
                "The waveform and shield are rendered with thick, confident strokes — not thin hairlines. "
                "Color scheme: the shield outline and waveform use a gradient flowing from emerald green (#10b981) on the left, "
                "through electric indigo (#6366f1) in the center, to crimson red (#f43f5e) on the right. "
                "The waveform must stay INSIDE the shield boundaries — do not let it extend outside. "
                "Add a subtle outer glow around the shield in indigo (#6366f1) with 20% opacity. "
                "Transparent/empty background — no solid color behind the icon. "
                "The icon should be perfectly centered with equal padding on all sides. "
                "Style: flat/semi-flat vector, modern tech aesthetic, suitable for a 1024x1024 app icon. "
                "Absolutely no text, no letters, no words anywhere in the image."
            ),
        }
    ],
    "modalities": ["image", "text"],
}).encode()

req = urllib.request.Request(
    "https://openrouter.ai/api/v1/chat/completions",
    data=payload,
    headers={
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
    },
)

print("Generating logo with gpt-image-1 via OpenRouter...")
try:
    with urllib.request.urlopen(req, timeout=120, context=ssl_ctx) as resp:
        raw = resp.read()
        data = json.loads(raw)
except urllib.request.HTTPError as e:
    body = e.read().decode()
    print(f"HTTP {e.code}: {body[:500]}")
    raise SystemExit(1)

# Per OpenRouter docs, images are in message.images[].image_url.url as base64 data URLs
img_saved = False

if "choices" in data:
    msg = data["choices"][0].get("message", {})
    images = msg.get("images", [])

    if images:
        img_url = images[0].get("image_url", {}).get("url", "")
        if img_url.startswith("data:"):
            b64 = img_url.split(",", 1)[1]
            os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
            with open(OUTPUT, "wb") as f:
                f.write(base64.b64decode(b64))
            print(f"SUCCESS: Logo saved to {OUTPUT}")
            print(f"Size: {os.path.getsize(OUTPUT)} bytes")
            img_saved = True
        else:
            print("Image URL is not a data URL:", img_url[:100])

    if not img_saved:
        # Fallback: check content parts
        content = msg.get("content", "")
        print("No images field found. Message keys:", list(msg.keys()))
        if content:
            print("Content:", str(content)[:500])

if not img_saved:
    print("Full response (truncated):")
    print(json.dumps(data, indent=2)[:1500])
