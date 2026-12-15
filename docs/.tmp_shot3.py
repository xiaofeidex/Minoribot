from playwright.sync_api import sync_playwright
def go(pg, url):
    for i in range(3):
        try:
            pg.goto(url, wait_until="domcontentloaded", timeout=30000); return True
        except Exception as e:
            print("重试", i, str(e)[:60]); pg.wait_for_timeout(1200)
    return False
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    go(pg, "http://127.0.0.1/index.html")
    pg.wait_for_timeout(2600)
    pg.evaluate("document.documentElement.dataset.theme='dark'")
    pg.wait_for_timeout(800)
    pg.screenshot(path=r"C:\huahua\docs\r3-dark.png")
    print("dark bg:", pg.evaluate("getComputedStyle(document.body).backgroundColor"))
    pg.close()
    pg2 = b.new_page(viewport={"width":390,"height":844}, locale="zh-CN", is_mobile=True)
    go(pg2, "http://127.0.0.1/index.html")
    pg2.wait_for_timeout(2600)
    print("mobile overflowX:", pg2.evaluate("document.documentElement.scrollWidth > innerWidth + 2"),
          "dock stops:", pg2.evaluate("document.querySelectorAll('.hh-dock__stop').length"))
    pg2.screenshot(path=r"C:\huahua\docs\r3-mobile.png")
    pg2.close()
    b.close()
print("ok")
