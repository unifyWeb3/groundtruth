#!/usr/bin/env python3
"""Check whether a contract source compiles under a GenLayer runner (schema introspection).

Usage: python3 scripts/lib/check_runner.py <file.py> [rpc-url]
Prints the full stderr/VM error from the node instead of a truncated message.
"""
import ast
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glrpc import rpc  # noqa: E402

path = sys.argv[1]
url = sys.argv[2] if len(sys.argv) > 2 else "https://studio.genlayer.com/api"
code = open(path, "rb").read()
print(f"source bytes: {len(code)}")

try:
    schema = rpc(url, "gen_getContractSchemaForCode", ["0x" + code.hex()], timeout=120)
    print("SCHEMA OK")
    print(json.dumps(schema, indent=1))
    sys.exit(0)
except Exception as exc:  # noqa: BLE001
    text = str(exc)
    print("SCHEMA FAILED")
    payload = text.split(": ", 1)
    if len(payload) == 2:
        try:
            detail = ast.literal_eval(payload[1])
        except Exception:  # noqa: BLE001
            detail = None
        if isinstance(detail, tuple) and len(detail) == 2 and isinstance(detail[1], dict):
            info = detail[1]
            stderr = info.get("stderr", "")
            if stderr:
                print("STDERR:\n" + stderr[:8000])
            result = info.get("result")
            if result:
                print("RESULT:", str(result)[:4000])
            for entry in info.get("genvm_log", []):
                msg = entry.get("message", "")
                if any(k in msg.lower() for k in ("error", "malformed", "invalid", "exception", "size")):
                    print("LOG:", json.dumps(entry)[:1000])
            sys.exit(1)
    print(text[:6000])
    sys.exit(1)
