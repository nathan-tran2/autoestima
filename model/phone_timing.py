# Phone-speed check (Dec 21): how long a first-time visitor waits for an estimate on a slow phone.
# A phone-sized Chrome (412x823, touch) with the CPU slowed 4x, no cache and no service worker, on a
# 9 Mbps / 60 ms connection ("4g") and a 1.6 Mbps / 150 ms one ("slow4g"). It opens a page, waits as a
# visitor would while reading or filling in the form, then asks for a 2018 Accord's estimate and times it.
#   npm run build && npx vite preview --port 8766 &   (or any static server on dist/)
#   python3 model/phone_timing.py [base_url] [seconds_on_page]
import asyncio, sys, time
from playwright.async_api import async_playwright

U = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8766/"
WAIT = float(sys.argv[2]) if len(sys.argv) > 2 else 20
PROFILES = {"4g": (9e6 / 8, 60, 4), "slow4g": (1.6e6 / 8, 150, 4)}
CAR = "#/value?year=2018&make=honda&model=Accord&trim=EX&odometer=60000&condition=good&state=nc&go=1"

async def run(p, name, start):
    bps, rtt, cpu = PROFILES[name]
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": 412, "height": 823}, device_scale_factor=1.75, is_mobile=True, has_touch=True, service_workers="block")
    pg = await ctx.new_page()
    c = await ctx.new_cdp_session(pg)
    await c.send("Network.enable")
    await c.send("Network.emulateNetworkConditions", {"offline": False, "latency": rtt, "downloadThroughput": bps, "uploadThroughput": bps / 2})
    await c.send("Emulation.setCPUThrottlingRate", {"rate": cpu})
    t0 = time.time()
    if start is None:  # a shared link, opened cold
        await pg.goto(U + CAR)
    else:
        await pg.goto(U + start)
        await pg.wait_for_timeout(WAIT * 1000)
        t0 = time.time()
        await pg.evaluate(f"location.hash = {CAR[1:]!r}")
    await pg.wait_for_selector("#result", timeout=180000)
    print(f"{name:7s} {('shared link, cold' if start is None else f'{start} then {WAIT:g} s'):24s} {time.time() - t0:5.1f} s to the estimate")
    await b.close()

async def main():
    async with async_playwright() as p:
        for name in PROFILES:
            for start in ["#/", "#/value", None]:
                await run(p, name, start)

asyncio.run(main())
