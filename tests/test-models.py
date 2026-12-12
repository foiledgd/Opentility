"""Verify that only Gamepad uses a mesh, including a WebGL-disabled session."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = (root / "dist" / "Opentility.html").as_uri()
with sync_playwright() as pw:
    for graphics in (True, False):
        flags = ["--no-sandbox"] + (
            ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
            if graphics
            else ["--disable-webgl"]
        )
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), args=flags)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.set_default_timeout(15000)
        errors = []
        page.on("pageerror", lambda error: errors.append(error.stack))
        # A legacy diagram setting must not select an older view on upgrade.
        page.add_init_script("localStorage.setItem('attackting.pad.view','diagram')")
        page.goto(url)
        q = page.locator

        def nav(name):
            q('[data-do="nav-' + name + '"]').first.click()

        def only_3d():
            assert not q(".at-padmodel, [data-padpart], #pad-model svg").count()
            assert not q('[data-padview="diagram"], [data-padview="model"]').count()

        def only_flat():
            assert not q("[data-cad], [data-kb-mode], [data-kb-angle], [data-kb-model]").count()
            assert not q(".cad-tiny, #cad-port, #kb-angle-tray, #overview canvas").count()
            assert not q('#glb-keys, #glb-switch').count()
            assert q("#board").evaluate(
                "el => [el,el.parentElement].every(n=>getComputedStyle(n).transform==='none')"
            )

        assert q("#panel.quick").is_visible()
        nav("gamepad")
        only_3d()
        canvas = q('canvas.pad-3d-canvas[data-ready="true"]')
        canvas.wait_for()
        if graphics:
            assert canvas.evaluate("c => !!c.getContext('webgl2')")
        else:
            # The fallback rasterizes the same controller mesh. A ready flag
            # alone would miss both blank frames and fully opaque backgrounds.
            coverage = canvas.evaluate("""c => {
                const ctx = c.getContext('2d');
                const pixels = ctx.getImageData(0,0,c.width,c.height).data;
                let count = 0;
                for(let i=3;i<pixels.length;i+=4) if(pixels[i]) count++;
                return count/(c.width*c.height);
            }""")
            assert 0.05 < coverage < 0.95, coverage

        def point(x, y):
            # Mesh-space landmarks projected into the initial camera view.
            box = canvas.bounding_box()
            return box["x"] + x * box["width"], box["y"] + y * box["height"]

        page.mouse.move(*point(0.716, 0.493))
        q(".pad-3d-tip").filter(has_text="A ·").wait_for()
        page.mouse.click(*point(0.716, 0.493))
        q('[data-padbind="20"]').filter(has_text="Press key").wait_for()
        page.keyboard.press("t")
        assert q('[data-padbind="20"] kbd').inner_text() == "T"
        page.mouse.move(*point(0.26, 0.43))
        page.mouse.down()
        page.mouse.move(*point(0.42, 0.55))
        q("#pct-lx").filter(has_text="100%").wait_for()
        page.mouse.up()
        q("#pct-lx").filter(has_text="0%").wait_for()
        page.mouse.move(*point(0.49, 0.49))
        page.mouse.down()
        page.mouse.move(*point(0.79, 0.52))
        page.mouse.up()
        q('[data-padview="top"]').click()
        q('[data-padview="reset"]').click()
        assert not q("#pad-model [role=status]").filter(has_text="WebGL 2").is_visible()
        backend = "WebGL" if graphics else "Software"
        print(backend, "3D controller, ray picking, remapping, stick drag and rotation passed")
        if not graphics:
            q('[data-padcmd="group-1"]').click()
            q('[data-padbind="20"]').click()
            page.keyboard.press("y")
            assert q('[data-padbind="20"] kbd').inner_text() == "Y"
            assert q('[data-padcmd="start"]').is_enabled()
            page.keyboard.down("w")
            q("#pct-lx").filter(has_text="100%").wait_for()
            page.keyboard.up("w")
            q("#pct-lx").filter(has_text="0%").wait_for()
            print("Binding list and input meters without WebGL passed")
        only_3d()
        nav("quick")
        q(".gauge svg.switch").wait_for()
        assert q("#board .key").count() == 66
        only_flat()
        page.keyboard.down("w")
        q('#board .key.lit[data-key="14"]').wait_for()
        page.keyboard.up("w")
        nav("settings")
        assert not q('[data-do="pref-model"]').count()
        nav("gamepad")
        canvas.wait_for()
        only_3d()
        assert not errors, errors
        print("Flat 66-key layout, switch gauge and return to Gamepad passed")
        browser.close()
