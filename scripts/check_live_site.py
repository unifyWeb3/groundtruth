"""Checks that the console's browser-side re-derivation matches the contract.

    python3 scripts/check_live_site.py [--derive]

It opens the deployed console, walks into a service, opens the "Re-derive
these numbers" tab and reads what the page says. The console computes the
published figures a second time from the raw ledger; if the two agree, the
page says so. This is the check that makes the console's numbers checkable
rather than merely displayed.
"""
import os
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://groundtruth-oxunify.vercel.app"
positional = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
if positional:
    URL = positional[0]
DERIVE = "--derive" in sys.argv


def find_chromium() -> str | None:
    cache = os.path.expanduser("~/.cache/ms-playwright")
    if not os.path.isdir(cache):
        return None
    for entry in sorted(os.listdir(cache), reverse=True):
        for relative in (
            "chrome-linux64/chrome",
            "chrome-headless-shell-linux64/chrome-headless-shell",
        ):
            path = os.path.join(cache, entry, relative)
            if os.path.isfile(path):
                return path
    return None


def main() -> int:
    console_errors = []
    page_errors = []

    with sync_playwright() as playwright:
        executable = find_chromium()
        args = ["--no-sandbox", "--disable-dev-shm-usage"]
        if executable:
            browser = playwright.chromium.launch(executable_path=executable, args=args)
        else:
            browser = playwright.chromium.launch(args=args)
        page = browser.new_page(viewport={"width": 1440, "height": 1200})
        page.on(
            "console",
            lambda m: console_errors.append(m.text) if m.type == "error" else None,
        )
        page.on("pageerror", lambda e: page_errors.append(str(e)))

        page.goto(URL, wait_until="domcontentloaded", timeout=60_000)
        deadline = time.time() + 90
        while time.time() < deadline:
            if "JSONPlaceholder" in page.inner_text("body"):
                break
            time.sleep(2)

        page.get_by_text("JSONPlaceholder").first.click()
        page.wait_for_timeout(4000)

        if DERIVE:
            tab = page.get_by_text("Re-derive these numbers").first
            if tab.count() == 0:
                print("FAIL: the re-derivation tab is not on the page")
                browser.close()
                return 1
            tab.click()
            page.wait_for_timeout(3000)
            page.screenshot(path="/tmp/opencode/groundtruth-derive.png", full_page=True)
            body = page.inner_text("body")
            print("--- the re-derivation view ---")
            print(body[:4000])
            # The page prints one badge per comparison: "match" when the
            # browser's own arithmetic agrees with the contract's, "differs"
            # when it does not. A checker that only looked for errors would
            # pass a console that disagrees with the contract, so the badges
            # are read.
            matches = body.count("match")
            differs = body.count("differs")
            print(f"\ncomparisons: {matches} match, {differs} differs")
            if matches == 0:
                print("FAIL: the page shows no comparison at all")
                browser.close()
                return 1
            if differs != 0:
                print("FAIL: the console's own figures disagree with the contract")
                browser.close()
                return 1
        else:
            page.screenshot(path="/tmp/opencode/groundtruth-service.png", full_page=True)
            print("--- the service view ---")
            print(page.inner_text("body")[:2500])

        browser.close()

    print("\n--- console errors ---")
    print("\n".join(console_errors) if console_errors else "(none)")
    print("--- page errors ---")
    print("\n".join(page_errors) if page_errors else "(none)")
    if console_errors or page_errors:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
