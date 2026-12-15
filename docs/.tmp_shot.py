from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    for name, path in (("index","index.html"), ("changelog","changelog.html"), ("help","help.html")):
        pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
        pg.goto("http://127.0.0.1/" + path, wait_until="load", timeout=45000)
        pg.wait_for_timeout(2600)
        bg = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        wm = pg.evaluate("(() => { const w = document.querySelector('.hh-bd__wm'); return w ? getComputedStyle(w).color : null; })()")
        print(name, "body bg:", bg, " wm color:", wm)
        pg.screenshot(path=rf"C:\huahua\docs\r2-{name}.png")
        pg.close()
    b.close()
