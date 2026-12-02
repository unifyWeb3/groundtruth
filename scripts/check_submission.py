"""Checks the Portal submission text against the Portal's own limits.

    python3 scripts/check_submission.py

The submission text lives in `docs/PORTAL_SUBMISSION.md`. This script pulls
the fenced blocks out of it and measures them, so the text that ships cannot
silently outgrow a field. The limits are the ones the Portal's form bundle
and its live configuration enforce.

It exits non-zero if any field is over its limit, or if a required URL does
not match the Portal's own evidence pattern.
"""
import json
import os
import re
import sys
import urllib.request

DOC = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "docs",
    "PORTAL_SUBMISSION.md",
)

ADDRESS = "0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982"
GITHUB = "https://github.com/unifyWeb3/groundtruth"
EXPLORER = f"https://explorer-studio.genlayer.com/address/{ADDRESS}"
STUDIO = f"https://studio.genlayer.com/?import-contract={ADDRESS}"
CONSOLE = "https://groundtruth-oxunify.vercel.app"

# The limits, as read out of the Portal's form bundle.
LIMITS = {
    "Contribution title": 200,
    "Contribution notes": 1000,
    "Explorer project name": 120,
    "try_it": 1000,
    "expected_result": 180,
    "verification_outcome": 500,
    "Instruction step title": 120,
    "Instruction step description": 1000,
}

# The evidence URL patterns, from contribution type 41.
EVIDENCE_PATTERNS = {
    "GitHub Repository": r"^https?://github\.com/[^/]+/[^/]+/?$",
    "GenLayer Explorer Contract": (
        r"^https?://explorer[.-][a-z0-9.-]+\.genlayer\.com/address/0x[0-9a-fA-F]{40}\b"
    ),
    "GenLayer Studio Contract": (
        r"^https?://studio\.genlayer\.com/\?(?:[^#]*&)?import-contract=0x[0-9a-fA-F]{40}\b"
    ),
    "X Post": r"^https?://(www\.)?x\.com/[^/]+/status/\d+",
}


def blocks(text: str):
    """Every fenced code block in the document, in order."""
    return re.findall(r"```\n(.*?)```", text, flags=re.DOTALL)


def main() -> int:
    if not os.path.isfile(DOC):
        print(f"missing {DOC}")
        return 2
    text = open(DOC, encoding="utf-8").read()
    found = blocks(text)

    # The blocks appear in this order in the document.
    order = [
        "Contribution title",
        "Contribution notes",
        "Explorer project name",
        "try_it",
        "expected_result",
        "verification_outcome",
        "Instruction step 1 title",
        "Instruction step 1 description",
        "Instruction step 2 title",
        "Instruction step 2 description",
        "Instruction step 3 title",
        "Instruction step 3 description",
        "Deployment URL",
        "Demo video URL placeholder",
        "X launch post (long)",
        "X launch post (short)",
    ]

    if len(found) != len(order):
        print(f"expected {len(order)} fenced blocks, found {len(found)}")
        print("the document and this script have drifted apart")
        return 2

    failures = []
    print("field lengths")
    print("-" * 62)
    for name, body in zip(order, found):
        value = body.strip("\n")
        length = len(value)
        limit = LIMITS.get(name.replace(" 1", "").replace(" 2", "").replace(" 3", ""))
        if limit is None:
            print(f"  {name:38} {length:5}  (no limit)")
            continue
        ok = length <= limit
        if not ok:
            failures.append(f"{name} is {length}, over the limit of {limit}")
        print(f"  {name:38} {length:5} / {limit:<5} {'ok' if ok else 'OVER'}")

    print()
    print("evidence URLs")
    print("-" * 62)
    urls = {
        "GitHub Repository": GITHUB,
        "GenLayer Explorer Contract": EXPLORER,
        "GenLayer Studio Contract": STUDIO,
        "X Post": "https://x.com/<handle>/status/<id>",
    }
    for evidence_type, url in urls.items():
        pattern = EVIDENCE_PATTERNS[evidence_type]
        if "<" in url:
            print(f"  {evidence_type:30} placeholder - fill it in after publishing")
            continue
        ok = re.match(pattern, url) is not None
        if not ok:
            failures.append(f"{evidence_type} URL does not match the Portal's pattern: {url}")
        print(f"  {evidence_type:30} {'matches' if ok else 'DOES NOT MATCH'}")

    print()
    print("the console and the contract")
    print("-" * 62)
    for label, url in (("console", CONSOLE), ("explorer", EXPLORER)):
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                status = response.status
        except Exception as error:  # noqa: BLE001
            status = f"error: {error}"
        ok = status == 200
        if not ok:
            failures.append(f"the {label} URL returned {status}")
        print(f"  {label:30} HTTP {status}")

    print()
    if failures:
        print("FAILED:")
        for failure in failures:
            print(f"  - {failure}")
        return 1
    print("OK: every field is within its limit and every URL checks out.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
