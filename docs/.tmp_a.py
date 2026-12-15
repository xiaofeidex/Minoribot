from playwright.sync_api import sync_playwright
js = open(r"C:\huahua\assets\js\theme.js", encoding="utf-8").read()
css = open(r"C:\huahua\assets\css\nav-dial.css", encoding="utf-8").read()

# 变体 A：扇区整体向圆盘靠拢 + 角度间隔拉大
jsA = js.replace("var half = 17.0, inner = 508, outer = 772, mid = 640;",
                 "var half = 15.5, inner = 390, outer = 628, mid = 509;")
jsA = jsA.replace("var DESKTOP_ANGLES = [-52, -90, -128, 52, 90, 128];",
                  "var DESKTOP_ANGLES = [-50, -90, -130, 50, 90, 130];")
jsA = jsA.replace("Math.sin(rad) * 0.64", "Math.sin(rad) * 0.509").replace("-Math.cos(rad) * 0.64", "-Math.cos(rad) * 0.509")
cssA = css.replace("translateY(calc(var(--size) * -0.487))", "translateY(calc(var(--size) * -0.40))")

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    pg.route("**/assets/js/theme.js", lambda route: route.fulfill(status=200, content_type="application/javascript", body=jsA))
    pg.route("**/assets/css/nav-dial.css", lambda route: route.fulfill(status=200, content_type="text/css", body=cssA))
    pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
    pg.wait_for_timeout(2500)
    pg.keyboard.press("t"); pg.wait_for_timeout(1500)
    pg.screenshot(path=r"C:\huahua\docs\navdial-varA.png")
    pg.close()
    b.close()
print("ok")
