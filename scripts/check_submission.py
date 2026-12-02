"""Checks the Portal submission text against the Portal's own limits.

    python3 scripts/check_submission.py

The submission text lives in `docs/PORTAL_SUBMISSION.md`. This script pulls
the fenced blocks out of it and measures them, so the text that ships cannot
silently outgrow a field. The limits are the ones the Portal's form bundle
and its live configuration enforce.

It also takes the URLs *out of the document* and checks those, rather than
checking a copy of them that lives in this script: a document whose explorer
URL was replaced with the wrong one has to fail here.

It exits non-zero if any field is over its limit, if a required URL does not
match the Portal's own evidence pattern, if the document points at a contract
other than the one that is deployed, or if one of the URLs does not answer.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOC = os.path.join(ROOT, "docs", "PORTAL_SUBMISSION.md")
DEPLOYMENT = os.path.join(ROOT, "deployments", "studionet.json")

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
    "Demo video URL placeholder": 500,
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

# The Portal's own deployment URL rule: an address page on an accepted
# explorer origin.
DEPLOYMENT_URL = re.compile(
    r"^https?://explorer[.-][a-z0-9.-]+\.genlayer\.com/address/(0x[0-9a-fA-F]{40})/?$"
)

# The demo has to be an HTTPS YouTube video or an X post.
DEMO_URL = re.compile(
    r"^https://(?:www\.)?(?:youtube\.com/watch\?v=|youtu\.be/|x\.com/[^/]+/status/\d+)"
)


def blocks(text: str):
    """Every fenced code block in the document, in order."""
    return re.findall(r"```\n(.*?)```", text, flags=re.DOTALL)


def section(text: str, heading: str):
    """The body of a `### heading` section."""
    match = re.search(
        r"^#{2,4}\s+" + re.escape(heading) + r"\s*$", text, flags=re.MULTILINE
    )
    if match is None:
        return ""
    rest = text[match.end() :]
    stop = re.search(r"^#{2,4}\s+", rest, flags=re.MULTILINE)
    return rest[: stop.start()] if stop else rest


def table_urls(text: str):
    """The URLs of a markdown table, keyed by the first column."""
    found = {}
    for row in re.findall(r"^\|(.+)\|\s*$", text, flags=re.MULTILINE):
        cells = [cell.strip() for cell in row.split("|")]
        if len(cells) < 2:
            continue
        label = re.sub(r"\*+", "", cells[0]).strip()
        urls = re.findall(r"`(https?://[^`]+)`", cells[1])
        if not urls:
            continue
        found[label] = urls[0]
    return found


def http_status(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return str(response.status)
    except urllib.error.HTTPError as error:
        return str(error.code)
    except Exception as error:  # noqa: BLE001
        return f"error: {error}"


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
    values = {}
    for name, body in zip(order, found):
        value = body.strip("\n")
        values[name] = value
        length = len(value)
        limit = LIMITS.get(name.replace(" 1", "").replace(" 2", "").replace(" 3", ""))
        if limit is None:
            print(f"  {name:38} {length:5}  (no limit)")
            continue
        ok = length <= limit
        if not ok:
            failures.append(f"{name} is {length}, over the limit of {limit}")
        print(f"  {name:38} {length:5} / {limit:<5} {'ok' if ok else 'OVER'}")

    # --- the URLs the document itself carries ------------------------------
    print()
    print("evidence URLs (taken from the document)")
    print("-" * 62)
    evidence_rows = table_urls(section(text, "Evidence URLs"))
    links = table_urls(section(text, "Links"))

    github = evidence_rows.get("GitHub Repository (required)")
    explorer = evidence_rows.get("GenLayer Explorer Contract")
    studio = evidence_rows.get("GenLayer Studio Contract")
    console = links.get("Website")
    deployment_url = values["Deployment URL"].strip()
    demo_url = values["Demo video URL placeholder"].strip()

    wanted = [
        ("GitHub Repository", github, True),
        ("GenLayer Explorer Contract", explorer, True),
        ("GenLayer Studio Contract", studio, True),
        ("X Post", links.get("X"), False),
    ]
    for evidence_type, url, required in wanted:
        if not url:
            if required:
                failures.append(f"{evidence_type} URL is missing from the document")
                print(f"  {evidence_type:30} MISSING")
            else:
                print(f"  {evidence_type:30} not published yet")
            continue
        if "<" in url:
            print(f"  {evidence_type:30} placeholder - fill it in after publishing")
            continue
        ok = re.match(EVIDENCE_PATTERNS[evidence_type], url) is not None
        if not ok:
            failures.append(f"{evidence_type} URL does not match the Portal's pattern: {url}")
        print(f"  {evidence_type:30} {'matches' if ok else 'DOES NOT MATCH'}")

    # The deployment URL has to be an address page on an accepted explorer.
    deployment_match = DEPLOYMENT_URL.match(deployment_url)
    if deployment_match is None:
        failures.append(f"the deployment URL is not an explorer address page: {deployment_url}")
        deployed_address = ""
    else:
        deployed_address = deployment_match.group(1)
        print(f"  {'Deployment URL':30} matches the explorer address rule")

    # The document has to point at the contract that is actually deployed.
    if os.path.isfile(DEPLOYMENT):
        record = json.load(open(DEPLOYMENT, encoding="utf-8"))
        if deployed_address and deployed_address.lower() != record["address"].lower():
            failures.append(
                f"the document points at {deployed_address}, the deployment record says "
                f"{record['address']}"
            )
        else:
            print(f"  {'Deployed contract':30} the document agrees with deployments/studionet.json")
    else:
        failures.append("missing deployments/studionet.json")

    if explorer and deployed_address and deployed_address.lower() not in explorer.lower():
        failures.append("the explorer evidence URL and the deployment URL name different contracts")

    # The demo video: optional for a Project, but it is worth points and it
    # has a limit.
    if "<" in demo_url:
        print(f"  {'Demo video URL':30} placeholder - fill it in after publishing")
    else:
        ok = DEMO_URL.match(demo_url) is not None
        if not ok:
            failures.append(f"the demo video URL is not an HTTPS YouTube video or X post: {demo_url}")
        print(f"  {'Demo video URL':30} {'matches' if ok else 'DOES NOT MATCH'}")

    # --- the URLs answer ---------------------------------------------------
    print()
    print("the URLs answer")
    print("-" * 62)
    for label, url in (
        ("console", console),
        ("explorer", deployment_url),
        ("github", github),
        ("studio import", studio),
    ):
        if not url or "<" in url:
            print(f"  {label:30} not checked (no URL in the document)")
            continue
        status = http_status(url)
        ok = status == "200"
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
