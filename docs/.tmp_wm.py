from playwright.sync_api import sync_playwright
from PIL import Image
import io as _io

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={"width":1440,"height":1000}, locale="zh-CN")
    pg.goto("http://127.0.0.1/index.html", wait_until="load", timeout=45000)
    pg.wait_for_timeout(2600)
    info = pg.evaluate("""() => {
      const w = document.querySelector('.hh-bd__wm');
      if (!w) return null;
      const r = w.getBoundingClientRect(), cs = getComputedStyle(w);
      return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
               color: cs.color, fontSize: cs.fontSize, mask: (cs.maskImage || cs.webkitMaskImage || 'none').slice(0, 80),
               composite: cs.maskComposite || cs.webkitMaskComposite, zIndex: getComputedStyle(w.parentElement).zIndex };
    }""")
    print(info)
    pg.screenshot(path=r"C:\huahua\docs\r2-wm-test.png")
    # 临时加强水印再截图，确认遮罩是否生效
    pg.add_style_tag(content=".hh-bd__wm{color:rgba(23,24,27,.35)!important}")
    pg.wait_for_timeout(400)
    pg.screenshot(path=r"C:\huahua\docs\r2-wm-strong.png")
    pg.close()
    b.close()

im = Image.open(r"C:\huahua\docs\r2-wm-strong.png")
im.crop((700, 520, 1440, 1000)).save(r"C:\huahua\docs\r2-wm-crop.png")
print("crop saved")
