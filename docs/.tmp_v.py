import json
from playwright.sync_api import sync_playwright
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    for name, vp, mob in (("desktop", {"width":1440,"height":1000}, False),
                          ("1280", {"width":1280,"height":800}, False),
                          ("mobile", {"width":390,"height":844}, True),
                          ("small", {"width":576,"height":357}, False)):
        pg = b.new_page(viewport=vp, locale="zh-CN", is_mobile=mob)
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.on("console", lambda m: errs.append(m.text[:120]) if m.type=="error" else None)
        pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
        pg.wait_for_timeout(2500)
        pg.keyboard.press("t"); pg.wait_for_timeout(1500)
        info = pg.evaluate("""() => {
          const d = document.querySelector('#navdial');
          const ws = [...document.querySelectorAll('.nd-wedge')];
          return { polar: d.classList.contains('is-polar'),
                   outOfView: ws.filter(w => { const r = w.getBoundingClientRect();
                     return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length,
                   overflow: document.documentElement.scrollWidth > innerWidth + 2 };
        }""")
        info["errors"] = errs[:2]
        out[name] = info
        pg.screenshot(path=rf"C:\huahua\docs\navdial-final-{name}.png")
        pg.close()
    # 交互
    pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
    pg.wait_for_timeout(2200)
    pg.keyboard.press("t"); pg.wait_for_timeout(1000)
    pg.locator(".nd-wedge").nth(1).click(); pg.wait_for_timeout(900)
    out["clickSongs"] = pg.url.split("/")[-1]
    pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
