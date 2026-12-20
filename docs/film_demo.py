"""Films the ~50 s demo in docs/demo.mp4 from a local build (npm run build, then serve dist/ on port 8766).

Each scene is a list of shots: ("hold", seconds) repeats the current frame; ("scroll", y, seconds)
eases the page to y and records every frame. Frames are JPEG screenshots at 1280x720; each scene is
encoded to its own mp4 (30 fps, fade in/out from black), then the scenes are joined with -c copy.

  python3 film.py --stills   (only the key frames, for checking)
  python3 film.py            (full render to out/autoestima-demo.mp4)
"""
import asyncio, os, subprocess, sys, shutil
from playwright.async_api import async_playwright

BASE = "http://localhost:8766/"
W, H, FPS = 1280, 720, 30
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "demo_out")
STILLS = "--stills" in sys.argv

CAPTION_JS = """(text) => {
  let el = document.getElementById('__cap');
  if (!text) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = '__cap';
    Object.assign(el.style, {position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 99999,
      background: 'rgba(17,19,24,0.92)', color: '#fff', font: '500 22px/1.35 Inter, system-ui, sans-serif',
      padding: '12px 22px', borderRadius: '10px', width: 'max-content', maxWidth: '1080px', boxSizing: 'border-box', textAlign: 'center', letterSpacing: '0.1px',
      boxShadow: '0 6px 24px rgba(0,0,0,0.25)'});
    document.body.appendChild(el);
  }
  el.textContent = text;
}"""

CARD = """<html><body style="margin:0;width:1280px;height:720px;background:#0d0f13;color:#fff;font-family:Inter,system-ui,sans-serif;
display:flex;flex-direction:column;justify-content:center;padding:0 120px;box-sizing:border-box">
<div style="letter-spacing:.32em;font-size:20px;opacity:.75;margin-bottom:26px">{kicker}</div>
<div style="font-family:Georgia,'Times New Roman',serif;font-size:76px;line-height:1.05;margin-bottom:30px">{title}</div>
<div style="font-size:26px;line-height:1.5;opacity:.85;max-width:980px">{sub}</div>
</body></html>"""


def ease(t):
    return t * t * (3 - 2 * t)


class Scene:
    def __init__(self, name):
        self.name, self.frames, self.n = name, [], 0  # frames: list of (path, seconds)
        os.makedirs(f"{OUT}/{name}", exist_ok=True)

    async def snap(self, page):
        path = f"{OUT}/{self.name}/{self.n:04d}.jpg"
        self.n += 1
        await page.screenshot(path=path, type="jpeg", quality=92)
        return path

    async def hold(self, page, seconds):
        path = await self.snap(page)
        self.frames.append((path, seconds))

    async def scroll(self, page, y, seconds):
        y0 = await page.evaluate("window.scrollY")
        n = max(2, round(seconds * FPS))
        for i in range(1, n + 1):
            await page.evaluate(f"window.scrollTo(0, {y0 + (y - y0) * ease(i / n)})")
            self.frames.append((await self.snap(page), 1 / FPS))

    def encode(self):
        total = sum(s for _, s in self.frames)
        listing = f"{OUT}/{self.name}/list.txt"
        with open(listing, "w") as f:
            for p, s in self.frames:
                f.write(f"file '{p}'\nduration {s:.5f}\n")
            f.write(f"file '{self.frames[-1][0]}'\n")
        tmp, final = f"{OUT}/{self.name}.tmp.mp4", f"{OUT}/{self.name}.mp4"
        fade = f"fade=t=in:st=0:d=0.35,fade=t=out:st={total - 0.35:.3f}:d=0.35"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listing,
                        "-vf", f"fps={FPS},scale={W}:{H},format=yuv420p,{fade}", "-t", f"{total:.3f}",
                        "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", str(FPS), tmp], check=True)
        os.replace(tmp, final)
        return final, total


async def y_of(page, selector, offset=90):
    return await page.evaluate(f"(() => {{ const e = document.querySelector({selector!r}); return e ? e.getBoundingClientRect().top + window.scrollY - {offset} : 0; }})()")


async def caption(page, text):
    await page.evaluate(CAPTION_JS, text)


async def main():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    scenes = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": W, "height": H}, device_scale_factor=1)
        page = await ctx.new_page()

        # 1. title card
        s = Scene("s01_title")
        await page.set_content(CARD.format(kicker="CSC 422 · NC STATE · TEAM 16", title="Autoestima",
                                           sub="What's a used car worth today? A LightGBM price model with exact TreeSHAP explanations and photo ID, running entirely in your browser."))
        await s.hold(page, 4.0); scenes.append(s)

        # 2. home: hero, then the stats band
        s = Scene("s02_home")
        await page.goto(BASE + "#/"); await page.wait_for_timeout(3500)
        await caption(page, "Check an asking price, value your car, or compare two. Free, no account, nothing leaves your browser.")
        await s.hold(page, 3.2)
        await caption(page, "")
        await s.scroll(page, await y_of(page, "section.stats", 260), 1.0)
        await caption(page, "Tested on 470 fresh dealer ads: typically 12.8% off the asking price, 10.1% once you add 3 of today's ads.")
        await s.hold(page, 4.2); scenes.append(s)

        # 3. value: the form, then the answer
        s = Scene("s03_value")
        await page.goto(BASE + "#/value?year=2019&make=honda&model=Civic&trim=EX&odometer=52000&asking=17500&go=1")
        await page.wait_for_selector(".in-short", timeout=30000); await page.wait_for_timeout(1200)
        y = await page.evaluate("""(() => { const h = [...document.querySelectorAll('h2, h3')].find(e => /Details/.test(e.textContent)); return h ? h.getBoundingClientRect().top + scrollY - 90 : 0; })()""")
        await page.evaluate(f"window.scrollTo(0, {y})"); await page.wait_for_timeout(300)
        await caption(page, "Pick a car (or paste an ad or VIN), add the asking price…")
        await s.hold(page, 2.6)
        await caption(page, "")
        await s.scroll(page, await y_of(page, "#result", 70), 1.2)
        await caption(page, "…and get the answer first: estimated price, likely range, whether the ask is fair, and what it'd sell for.")
        await s.hold(page, 4.6); scenes.append(s)

        # 4. price guide and what moved the price
        s = Scene("s04_shap")
        await caption(page, "")
        y = await page.evaluate("""(() => { const h = [...document.querySelectorAll('#result h3, #result .kicker, #result h4')].find(e => /moved the price/i.test(e.textContent)); return h ? h.getBoundingClientRect().top + scrollY - 80 : scrollY + 600; })()""")
        await s.scroll(page, y, 1.3)
        await caption(page, "Exact TreeSHAP, computed in JavaScript: what moved this car's price up or down.")
        await s.hold(page, 4.4); scenes.append(s)

        # 5. paste today's ads
        s = Scene("s05_paste")
        await caption(page, "")
        await page.click("text=Then paste a few of those ads here"); await page.wait_for_timeout(300)
        await page.fill(".recent-comps textarea", "2019 Civic EX, 48k miles, $18,900\n2019 Civic EX 61,000 mi $17,500\n2019 Civic EX, 40k miles, asking $19,900\n2020 Civic EX 30,000 miles $20,995")
        await page.click(".recent-comps button:has-text('Compare')"); await page.wait_for_timeout(2500)
        await page.evaluate("document.querySelector('.rc-summary').scrollIntoView({block: 'center'})"); await page.wait_for_timeout(400)
        await page.evaluate("window.scrollBy(0, 120)"); await page.wait_for_timeout(300)
        await caption(page, "Paste a few of today's local ads: the estimate is re-centered on them, with a tighter range.")
        await s.hold(page, 5.0); scenes.append(s)

        # 6. collector flag
        s = Scene("s06_collector")
        await page.goto(BASE + "#/value?year=2015&make=porsche&model=911&trim=GT3&odometer=26000&go=1")
        await page.wait_for_selector("#result", timeout=30000); await page.wait_for_timeout(1500)
        await page.evaluate("document.querySelector('#result').scrollIntoView()"); await page.wait_for_timeout(300)
        await page.evaluate("window.scrollBy(0, -70)"); await page.wait_for_timeout(200)
        await caption(page, "Cars it can't price well, like a 911 GT3, get a flag and today's real asking prices, not a made-up number.")
        await s.hold(page, 4.6); scenes.append(s)

        # 7. compare
        s = Scene("s07_compare")
        await page.goto(BASE + "#/compare?c=2018|toyota|RAV4|XLE|60000|good|clean||||||||&c=2018|honda|CR-V|EX|60000|good|clean||||||||&go=1")
        await page.wait_for_timeout(5000)
        y = await page.evaluate("""(() => { const h = [...document.querySelectorAll('h2, h3')].find(e => /side by side/i.test(e.textContent)); return h ? h.getBoundingClientRect().top + scrollY - 80 : 700; })()""")
        await page.evaluate(f"window.scrollTo(0, {y})"); await page.wait_for_timeout(500)
        await caption(page, "Compare cars side by side: value now, price new, five-year loss and fuel cost.")
        await s.hold(page, 4.2); scenes.append(s)

        # 8. about: the results table
        s = Scene("s08_about")
        await page.goto(BASE + "#/about"); await page.wait_for_timeout(2500)
        y = await page.evaluate("""(() => { const t = [...document.querySelectorAll('table')].find(e => /Tested on|Median miss/i.test(e.textContent)); return t ? t.getBoundingClientRect().top + scrollY - 140 : 0; })()""")
        await page.evaluate(f"window.scrollTo(0, {y})"); await page.wait_for_timeout(500)
        await caption(page, "Every test is on the About page, including the ones that went badly. Two were written down before any ads were collected.")
        await s.hold(page, 5.2); scenes.append(s)

        # 9. end card
        s = Scene("s09_end")
        await page.set_content(CARD.format(kicker="TRY IT", title="nathan-tran2.github.io/autoestima",
                                           sub="Code, model, tests and every result: github.com/nathan-tran2/autoestima<br><span style='opacity:.7'>Nathan Tran, with Alfred Tolstrup and Peter Carter</span>").replace("font-size:76px", "font-size:52px"))
        await s.hold(page, 4.0); scenes.append(s)
        await b.close()

    if STILLS:
        for sc in scenes:
            print(sc.name, sc.frames[-1][0])
        return
    parts = []
    for sc in scenes:
        f, t = sc.encode()
        parts.append(f)
        print(sc.name, round(t, 2), "s")
    with open(f"{OUT}/concat.txt", "w") as f:
        f.writelines(f"file '{x}'\n" for x in parts)
    tmp = f"{OUT}/autoestima-demo.tmp.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", f"{OUT}/concat.txt", "-c", "copy", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, f"{OUT}/autoestima-demo.mp4")
    print("done")


asyncio.run(main())
