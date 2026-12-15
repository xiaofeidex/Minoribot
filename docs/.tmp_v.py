import json
from playwright.sync_api import sync_playwright
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    for name, vp, mobile in (("desktop", {"width":1440,"height":1000}, False),
                             ("1280", {"width":1280,"height":800}, False),
                             ("small", {"width":576,"height":357}, False),
                             ("mobile", {"width":390,"height":844}, True)):
        pg = b.new_page(viewport=vp, locale="zh-CN", is_mobile=mobile)
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.on("console", lambda m: errs.append(m.text[:120]) if m.type=="error" else None)
        pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
        pg.wait_for_timeout(2500)
        pg.keyboard.press("t"); pg.wait_for_timeout(1500)
        info = pg.evaluate("""() => {
          const d = document.querySelector('#navdial');
          const ws = [...document.querySelectorAll('.nd-wedge')].map(w => {
            const r = w.getBoundingClientRect();
            return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) };
          });
          return { polar: d.classList.contains('is-polar'), overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
                   outOfView: ws.filter(x => x.l < 0 || x.t < 0 || x.r > window.innerWidth || x.b > window.innerHeight).length,
                   dial: !d.hidden };
        }""")
        info["errors"] = errs[:2]
        out[name] = info
        pg.screenshot(path=rf"C:\huahua\docs\navdial-new-{name}.png")
        pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
