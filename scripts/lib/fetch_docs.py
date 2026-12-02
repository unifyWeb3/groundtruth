#!/usr/bin/env python3
"""Download the GenLayer documentation pages used as research sources.

    python3 scripts/lib/fetch_docs.py [output directory]

The pages are the sources cited in `research.md`. They are written outside the
repository by default, because they are a mirror of somebody else's writing,
not part of this project.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import fetch  # noqa: E402

OUT = (
    sys.argv[1]
    if len(sys.argv) > 1
    else os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.path.abspath(__file__)))),
        "research-docs",
    )
)

PAGES = [
    ("features/non-determinism", "https://docs.genlayer.com/developers/intelligent-contracts/features/non-determinism.md"),
    ("features/web-access", "https://docs.genlayer.com/developers/intelligent-contracts/features/web-access.md"),
    ("features/calling-llms", "https://docs.genlayer.com/developers/intelligent-contracts/features/calling-llms.md"),
    ("features/error-handling", "https://docs.genlayer.com/developers/intelligent-contracts/features/error-handling.md"),
    ("features/messages", "https://docs.genlayer.com/developers/intelligent-contracts/features/messages.md"),
    ("equivalence-principle", "https://docs.genlayer.com/developers/intelligent-contracts/equivalence-principle.md"),
    ("deploying", "https://docs.genlayer.com/developers/intelligent-contracts/deploying.md"),
    ("deploying/network-configuration", "https://docs.genlayer.com/developers/intelligent-contracts/deploying/network-configuration.md"),
    ("deploying/deploy-scripts", "https://docs.genlayer.com/developers/intelligent-contracts/deploying/deploy-scripts.md"),
    ("tooling-setup", "https://docs.genlayer.com/developers/intelligent-contracts/tooling-setup.md"),
    ("storage", "https://docs.genlayer.com/developers/intelligent-contracts/storage.md"),
    ("types/address", "https://docs.genlayer.com/developers/intelligent-contracts/types/address.md"),
    ("first-intelligent-contract", "https://docs.genlayer.com/developers/intelligent-contracts/first-intelligent-contract.md"),
    ("writing-data", "https://docs.genlayer.com/developers/decentralized-applications/writing-data.md"),
    ("networks", "https://docs.genlayer.com/developers/networks.md"),
    ("genlayer-js", "https://docs.genlayer.com/developers/decentralized-applications/genlayer-js.md"),
]

os.makedirs(OUT, exist_ok=True)
for name, url in PAGES:
    target = os.path.join(OUT, name.replace("/", "__") + ".md")
    if os.path.exists(target) and os.path.getsize(target) > 500:
        print("skip", name)
        continue
    try:
        data, status = fetch(url)
        with open(target, "wb") as handle:
            handle.write(data)
        print("ok", name, len(data), status)
    except Exception as exc:  # noqa: BLE001
        print("FAIL", name, exc)
