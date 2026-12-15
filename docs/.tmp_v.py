import json
from playwright.sync_api import sync_playwright
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    for name, vp, mob in (("desktop", {"width":1440,"height":1000}, False),
                          ("1280", {"width":1280,"height":800}, False),
                          ("mobile", {"width":390,"height":844}, True)):
        pg = b.new_page(viewport=vp, locale="zh-CN", is_mobile=mob)
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.on("console", lambda m: errs.append(m.text[:120]) if m.type=="error" else None)
        for attempt in range(3):
            try:
                pg.goto("http://127.0.0.1/index.html", wait_until="domcontentloaded", timeout=30000)
                break
            except Exception as e:
                print(name, "重试", attempt, str(e)[:80]); pg.wait_for_timeout(1500)
        pg.wait_for_timeout(3000)
        pg.keyboard.press("t"); pg.wait_for_timeout(1500)
        info = pg.evaluate("""() => {
          const d = document.querySelector('#navdial');
          const ws = [...document.querySelectorAll('.nd-wedge')];
          return { polar: d.classList.contains('is-polar'),
                   dialOpen: !d.hidden,
                   outOfView: ws.filter(w => { const r = w.getBoundingClientRect();
                     return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length,
                   overflow: document.documentElement.scrollWidth > innerWidth + 2 };
        }""")
        info["errors"] = errs[:2]
        out[name] = info
        pg.screenshot(path=rf"C:\huahua\docs\navdial-flush-{name}.png")
        pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
