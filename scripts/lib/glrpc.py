#!/usr/bin/env python3
"""JSON-RPC helper for GenLayer nodes.

The hosted GenLayer RPC endpoints answer 403 to requests without a browser-ish
User-Agent, so every call goes through the resilient transport in fetch.py.
"""
import json
import sys

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from fetch import fetch  # noqa: E402

DEFAULT_URLS = {
    "studionet": "https://studio.genlayer.com/api",
    "studio-dev": "https://studio-dev.genlayer.com/api",
    "bradbury3": "https://rpc-genlayer-chain-testnet-cfn8m3xc6l.t.conduit.xyz/",
}


def post_json(url, payload, timeout=40, attempts=6):
    body = json.dumps(payload).encode()
    data, _ = fetch(url, timeout=timeout, attempts=attempts, method="POST", body=body)
    return json.loads(data)


def rpc(url, method, params=None, timeout=40):
    response = post_json(
        url, {"jsonrpc": "2.0", "method": method, "params": params or [], "id": 1}, timeout=timeout
    )
    if isinstance(response, dict) and "error" in response:
        raise RuntimeError(f"{method}: {response['error']}")
    return response.get("result")


if __name__ == "__main__":
    url = sys.argv[1]
    method = sys.argv[2]
    params = json.loads(sys.argv[3]) if len(sys.argv) > 3 else []
    print(rpc(url, method, params))
