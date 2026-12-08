"""Capture the README media (demo GIF and screenshots) from the running app.

Runs inside the `media` container against the production stack:
    make media            (Linux / macOS)
    .\\tasks.ps1 media     (Windows)
Uses real translations (MyMemory, or NLLB when it is loaded), so the demo shows the
app exactly as a user sees it.
"""

import io
import json
import os
import re
import time
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.sync_api import Page, expect, sync_playwright

APP_URL = os.environ.get("APP_URL", "http://frontend:8080")
OUTPUT_DIR = Path(os.environ.get("OUTPUT_DIR", "/out"))
DESKTOP = {"width": 1280, "height": 800}
MOBILE = {"width": 390, "height": 844}
GIF_WIDTH = 960
TYPING_FRAME_MS = 70
DEFAULT_FRAME_MS = 140
ENGINE_WAIT_SECONDS = 120
RESULT_TIMEOUT_MS = 90_000
# The split-flap board flips a new result in for up to 1.6 s: record it, then let it settle.
CASCADE_FRAMES = 8
CASCADE_FRAME_MS = 120
CASCADE_SETTLE_MS = 1700


class GifRecorder:
    """Collects screenshots as GIF frames; identical consecutive frames are merged."""

    def __init__(self) -> None:
        self.frames: list[tuple[bytes, int]] = []

    def snap(self, page: Page, hold_ms: int = DEFAULT_FRAME_MS) -> None:
        image = page.screenshot()
        if self.frames and self.frames[-1][0] == image:
            previous, duration = self.frames[-1]
            self.frames[-1] = (previous, duration + hold_ms)
        else:
            self.frames.append((image, hold_ms))

    def save(self, path: Path) -> None:
        images = []
        for raw, _ in self.frames:
            image = Image.open(io.BytesIO(raw)).convert("RGB")
            height = round(image.height * GIF_WIDTH / image.width)
            image = image.resize((GIF_WIDTH, height), Image.Resampling.LANCZOS)
            images.append(image.quantize(colors=128, method=Image.Quantize.MEDIANCUT))
        durations = [duration for _, duration in self.frames]
        images[0].save(
            path,
            save_all=True,
            append_images=images[1:],
            duration=durations,
            loop=0,
            optimize=True,
            disposal=1,
        )


def wait_for_engines() -> None:
    """Give a loading local model a chance to become ready (the demo still works without)."""
    deadline = time.monotonic() + ENGINE_WAIT_SECONDS
    while time.monotonic() < deadline:
        with urllib.request.urlopen(f"{APP_URL}/api/v1/providers", timeout=10) as response:
            providers = json.load(response)
        if all(provider["status"] != "loading" for provider in providers):
            return
        time.sleep(3)


def open_app(page: Page) -> None:
    page.goto(APP_URL)
    page.get_by_label("To", exact=True).wait_for()
    page.get_by_role("region", name="Recent translations").wait_for()


def type_slowly(page: Page, recorder: GifRecorder, text: str) -> None:
    box = page.get_by_role("textbox", name="Text to translate")
    box.fill("")
    for start in range(0, len(text), 3):
        box.press_sequentially(text[start : start + 3])
        recorder.snap(page, TYPING_FRAME_MS)


def wait_for_result(page: Page) -> None:
    """Wait until no region is busy (no page-side JavaScript: the CSP forbids eval)."""
    expect(page.locator("[aria-busy=\"true\"]")).to_have_count(0, timeout=RESULT_TIMEOUT_MS)


def translate(page: Page, recorder: GifRecorder) -> None:
    page.keyboard.press("Control+Enter")
    page.wait_for_timeout(250)
    recorder.snap(page)  # loading skeleton
    wait_for_result(page)
    for _ in range(CASCADE_FRAMES):
        recorder.snap(page, CASCADE_FRAME_MS)
    page.wait_for_timeout(CASCADE_SETTLE_MS)
    recorder.snap(page, 1800)


def record_demo(page: Page, recorder: GifRecorder) -> None:
    open_app(page)
    recorder.snap(page, 900)
    page.get_by_label("To", exact=True).select_option(label="French")
    type_slowly(page, recorder, "Could you tell me where the nearest pharmacy is?")
    translate(page, recorder)

    page.get_by_role("button", name="Clear text").click()
    page.get_by_label("To", exact=True).select_option(label="English")
    type_slowly(page, recorder, "Muchas gracias por tu ayuda, nos vemos mañana.")
    translate(page, recorder)

    page.mouse.wheel(0, 600)
    page.wait_for_timeout(400)
    recorder.snap(page, 1600)
    page.get_by_role("button", name="Restore: Could you tell me where the nearest").click()
    page.wait_for_timeout(700)
    recorder.snap(page, 1800)

    theme = page.get_by_role("button", name="Theme: System. Switch to Light")
    theme.click()
    page.get_by_role("button", name="Theme: Light. Switch to Dark").click()
    page.wait_for_timeout(400)
    recorder.snap(page, 2200)


# Headless Chromium has no microphone or voices: for the screenshot, a stand-in "hears" one
# sentence and lights the second word of the reply, as a real voice would.
DEMO_VOICE_SCRIPT = """
(() => {
  const HEARD = "Where is the nearest pharmacy?";
  class DemoRecognition {
    start() {
      setTimeout(() => {
        const result = Object.assign([{ transcript: HEARD }], { isFinal: true });
        this.onresult?.({ resultIndex: 0, results: [result] });
        this.onend?.();
      }, 400);
    }
    stop() { this.onend?.(); }
    abort() { this.onend?.(); }
  }
  class DemoUtterance { constructor(text) { this.text = text; } }
  const voices = [{ lang: "en-US", name: "en" }, { lang: "fr-FR", name: "fr" }];
  const synth = {
    getVoices: () => voices,
    addEventListener() {},
    removeEventListener() {},
    cancel() {},
    speak(utterance) {
      utterance.onstart?.();
      const second = utterance.text.indexOf(" ") + 1;
      setTimeout(() => utterance.onboundary?.({ name: "word", charIndex: second }), 200);
    },
  };
  window.SpeechRecognition = DemoRecognition;
  window.SpeechSynthesisUtterance = DemoUtterance;
  Object.defineProperty(window, "speechSynthesis", { value: synth });
})();
"""


def capture_conversation(browser_context_factory) -> None:  # type: ignore[no-untyped-def]
    context = browser_context_factory(DESKTOP)
    context.add_init_script(DEMO_VOICE_SCRIPT)
    page = context.new_page()
    open_app(page)
    page.get_by_role("radio", name="Conversation").click()
    far_side = page.get_by_role("region", name=re.compile(r"side$")).last
    far_side.get_by_label("Language").select_option(label="French")
    page.get_by_role("button", name="Speak English").click()
    french = page.get_by_role("region", name="French side")
    expect(french.locator("[data-tile]").first).to_be_visible(timeout=RESULT_TIMEOUT_MS)
    page.wait_for_timeout(CASCADE_SETTLE_MS)
    page.screenshot(path=OUTPUT_DIR / "screenshot-conversation.png", full_page=True)
    context.close()


def capture_mobile(browser_context_factory) -> None:  # type: ignore[no-untyped-def]
    context = browser_context_factory(MOBILE, is_mobile=True)
    page = context.new_page()
    open_app(page)
    page.get_by_label("To", exact=True).select_option(label="German")
    page.get_by_role("textbox", name="Text to translate").fill("See you at the station at nine.")
    page.get_by_role("button", name="Translate").click()
    wait_for_result(page)
    page.wait_for_timeout(CASCADE_SETTLE_MS)
    page.screenshot(path=OUTPUT_DIR / "screenshot-mobile.png", full_page=True)
    context.close()


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    wait_for_engines()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()

        def new_context(viewport: dict[str, int], **options: object):  # type: ignore[no-untyped-def]
            return browser.new_context(viewport=viewport, color_scheme="light", **options)

        context = new_context(DESKTOP)
        page = context.new_page()
        recorder = GifRecorder()
        record_demo(page, recorder)
        page.screenshot(path=OUTPUT_DIR / "screenshot-dark.png", full_page=True)
        page.get_by_role("button", name="Theme: Dark. Switch to System").click()
        page.mouse.wheel(0, -2000)
        page.wait_for_timeout(400)
        page.screenshot(path=OUTPUT_DIR / "screenshot-light.png", full_page=True)
        context.close()

        recorder.save(OUTPUT_DIR / "demo.gif")
        capture_mobile(new_context)
        capture_conversation(new_context)
        browser.close()
    for path in sorted(OUTPUT_DIR.iterdir()):
        print(f"{path.name}: {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
