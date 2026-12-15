import json
from playwright.sync_api import sync_playwright
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)[:150]))
    pg.on("console", lambda m: errs.append(m.text[:150]) if m.type=="error" else None)
    pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
    pg.wait_for_timeout(2500)
    pg.keyboard.press("t"); pg.wait_for_timeout(1200)
    out["open"] = pg.evaluate("!document.querySelector('#navdial').hidden")
    # 点右侧「效果展示」扇区
    pg.locator(".nd-wedge").nth(4).click()
    pg.wait_for_timeout(900)
    out["afterClick"] = {"url": pg.url.split("/")[-1], "dialHidden": pg.evaluate("document.querySelector('#navdial').hidden")}
    # 回到首页再测键盘：T 打开 → ArrowRight → Enter
    pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
    pg.wait_for_timeout(2000)
    pg.keyboard.press("t"); pg.wait_for_timeout(1000)
    pg.keyboard.press("ArrowRight"); pg.wait_for_timeout(700)
    out["selectedAfterRight"] = pg.evaluate("document.querySelector('#nd-name').textContent")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(1200)
    out["afterEnter"] = pg.url.split("/")[-1]
    out["errors"] = errs[:3]
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
