"""Offline behavior of Input Lab. Use Python Playwright and Chromium.
LAB_PAGE overrides the built HTML when testing an isolated development copy."""
from pathlib import Path
import csv
import os
import tempfile
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
page_path = Path(os.environ.get("LAB_PAGE", root / "dist" / "Opentility.html")).resolve()


def test_lab():
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), args=["--no-sandbox"])
        w = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        w.on("pageerror", lambda e: errors.append(str(e)))
        w.goto(page_path.as_uri())
        q = w.locator
        w.set_default_timeout(7000)
        q('[data-do="nav-lab"]').first.click()
        q("#lab-work").wait_for()
        w.wait_for_timeout(250)
        stored = w.evaluate("JSON.stringify(localStorage)")
        assert q('[data-lab="csv"]').is_disabled()
        w.keyboard.press("p")
        assert q("#lab-count").inner_text() == "0"
        # Explicit keyboard times allow exact checks without scheduler jitter.
        w.evaluate("""()=>{
          const t=performance.now()-220;
          for (const [code,pressed,ms,repeat=false] of [
            ['KeyA',true,0],['KeyA',true,15,true],['KeyD',true,40],
            ['KeyA',false,80],['KeyD',false,120]
          ]){
            const e=new KeyboardEvent(pressed?'keydown':'keyup',{code,repeat,bubbles:true});
            Object.defineProperty(e,'timeStamp',{value:t+ms});
            document.body.dispatchEvent(e);
          }
        }""")
        assert q("#lab-count").inner_text() == "2"
        assert q("#lab-delay").inner_text() == "40 ms overlap"
        assert q("#lab-forward b").inner_text() == "1"
        assert q("#lab-peak").inner_text() == "2"

        def output():
            return q("#lab-chart rect").evaluate_all("""nodes=>nodes.filter(n=>+n.getAttribute('y')>100)
              .map(n=>[n.getAttribute('class'), +n.getAttribute('width')])""")

        a, d = "lab-bar-0", "lab-bar-1"
        assert output() == [[a, 20], [d, 40]], output()
        q("#lab-rule").select_option("first")
        assert output() == [[a, 40], [d, 20]], output()
        q("#lab-rule").select_option("neutral")
        assert output() == [[a, 20], [d, 20]], output()
        w.keyboard.press("a", delay=40)
        assert "gap" in q("#lab-delay").inner_text()
        with w.expect_download() as download:
            q('[data-lab="csv"]').click()
        file = Path(tmp, "lab.csv")
        download.value.save_as(file)
        with file.open(newline="") as f:
            rows = list(csv.DictReader(f))
        assert [r["key"] for r in rows] == ["KeyA", "KeyD", "KeyA"]
        assert float(rows[1]["direction_overlap_ms"]) == 40
        assert float(rows[2]["direction_gap_ms"]) >= 0
        assert float(rows[2]["release_gap_ms"]) > float(rows[2]["direction_gap_ms"])
        print("Input Lab timings, overlap rules, ignored repeats and CSV passed")
        q('[data-lab-remap="0"]').click()
        w.keyboard.press("d")
        assert "different" in q("#lab-tip").inner_text()
        w.keyboard.press("x")
        w.keyboard.press("a")
        w.keyboard.press("x")
        assert q("#lab-count").inner_text() == "1"
        q("#lab-pause").click()
        w.keyboard.press("x")
        assert q("#lab-count").inner_text() == "1"
        q('[data-lab-pair="3"]').click()
        w.keyboard.press("ArrowUp")
        w.keyboard.press("Space")
        assert q("#lab-count").inner_text() == "2"
        for duration in (30, 10, 5):
            q(f'[data-lab-length="{duration}"]').click()
            assert str(duration) in q("#lab-run").inner_text()
        q("#lab-run").click()
        assert q("#lab-status").inner_text() == "Ready"
        for key in ("Space", "ArrowUp", "Space", "ArrowUp", "Space"):
            w.keyboard.press(key)
        assert q("#lab-count").inner_text() == "5"
        q("#lab-status").filter(has_text="Complete").wait_for(timeout=6500)
        assert q("#lab-cps").inner_text() == "1.0"
        w.keyboard.press("Space")
        assert q("#lab-count").inner_text() == "5"
        print("Input Lab custom keys, pause and five-second CPS test passed")
        q("#lab-run").click()
        w.keyboard.down("Space")
        w.evaluate("window.dispatchEvent(new Event('blur'))")
        w.keyboard.up("Space")
        assert q("#lab-status").inner_text() == "Stopped"
        assert not q(".lab-on").count()
        q('[data-lab="reset"]').click()
        w.evaluate("document.querySelector('dialog').showModal()")
        w.keyboard.press("Space")
        w.evaluate("document.querySelector('dialog').close()")
        assert q("#lab-count").inner_text() == "0"
        assert w.evaluate("JSON.stringify(localStorage)") == stored
        q('[data-do="nav-gamepad"]').first.click()
        w.keyboard.press("a")
        q('[data-do="nav-lab"]').first.click()
        assert q("#lab-count").inner_text() == "0"
        w.keyboard.press("a")
        assert q("#lab-count").inner_text() == "1"
        for size in (1440, 1280, 1120, 880, 786, 640, 400):
            w.set_viewport_size({"width": size, "height": 740})
            assert q("#lab-work").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        assert not errors, errors
        print("Input Lab focus loss, dialog, storage, remount and responsive checks passed")
        browser.close()


if __name__ == "__main__":
    test_lab()
