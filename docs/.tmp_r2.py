import json
from playwright.sync_api import sync_playwright
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    for name, path in (("index","index.html"), ("help","help.html"), ("changelog","changelog.html"),
                       ("display","display.html"), ("songs","songs.html"), ("ktv","ktv.html?id=99")):
        pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
        pg.on("console", lambda m: errs.append(m.text[:140]) if m.type=="error" else None)
        pg.goto("http://127.0.0.1/" + path, wait_until="load", timeout=45000)
        pg.wait_for_timeout(2600)
        info = {
            "errors": errs[:3],
            "backdrop": pg.evaluate("!!document.querySelector('.hh-backdrop')"),
            "wm": pg.evaluate("(() => { const w = document.querySelector('.hh-bd__wm'); return w ? w.textContent : null; })()"),
            "marks": pg.evaluate("document.querySelectorAll('.hh-bd__mark').length"),
            "overflowX": pg.evaluate("document.documentElement.scrollWidth > innerWidth + 2"),
        }
        if name == "index":
            info["protract"] = pg.evaluate("document.querySelectorAll('.hh-protract span').length")
            info["dock"] = pg.evaluate("document.querySelectorAll('.hh-dock__stop').length")
            info["dockLabels"] = pg.evaluate("[...document.querySelectorAll('.hh-dock__stop span')].map(e=>e.textContent)")
            info["contour"] = pg.evaluate("!!document.querySelector('.hh-bd__contour')")
        if name == "changelog":
            info["feedhead"] = pg.evaluate("!!document.querySelector('.hh-feedhead')")
            info["count"] = pg.evaluate("(() => { const s = document.querySelector('.hh-feedhead small'); return s ? s.textContent : null; })()")
        out[name] = info
        pg.screenshot(path=rf"C:\huahua\docs\r2-{name}.png")
        pg.close()
    # 日志搜索功能
    pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    pg.goto("http://127.0.0.1/changelog.html", wait_until="load", timeout=45000)
    pg.wait_for_timeout(2200)
    pg.fill(".hh-find input", "741")
    pg.wait_for_timeout(400)
    out["search"] = {
        "visible": pg.evaluate("[...document.querySelectorAll('.tl-item')].filter(e=>!e.hidden).length"),
        "count": pg.evaluate("document.querySelector('.hh-feedhead small').textContent"),
        "zeroHidden": pg.evaluate("document.querySelector('.hh-feedzero').hidden")
    }
    pg.fill(".hh-find input", "zzzz")
    pg.wait_for_timeout(300)
    out["searchEmpty"] = {
        "visible": pg.evaluate("[...document.querySelectorAll('.tl-item')].filter(e=>!e.hidden).length"),
        "zeroShown": pg.evaluate("!document.querySelector('.hh-feedzero').hidden")
    }
    pg.close()
    # 滚动后顶栏
    pg2 = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    pg2.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
    pg2.wait_for_timeout(2200)
    out["headerTop"] = pg2.evaluate("(() => { const h = document.querySelector('.site-header'); const c = getComputedStyle(h); return { bg: c.backgroundColor, border: c.borderBottomColor, stuck: h.classList.contains('is-stuck') }; })()")
    pg2.evaluate("window.scrollTo(0, 600)")
    pg2.wait_for_timeout(500)
    out["headerScrolled"] = pg2.evaluate("(() => { const h = document.querySelector('.site-header'); const c = getComputedStyle(h); return { bg: c.backgroundColor, border: c.borderBottomColor, stuck: h.classList.contains('is-stuck'), dockOn: (document.querySelector('.hh-dock__stop.is-on')||{}).textContent }; })()")
    pg2.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
