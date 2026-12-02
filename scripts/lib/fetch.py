#!/usr/bin/env python3
"""Resilient HTTPS GET for hosts with flaky DNS in this environment.

Resolves via getent (with retries), then connects by IP with TLS SNI so the
request still carries the correct certificate hostname. Writes the body to a
file when an output path is given.
"""
import http.client
import ipaddress
import socket
import ssl
import subprocess
import sys
import time


def resolve(host, tries=40):
    for _ in range(tries):
        for flag in ("ahostsv4", "ahostsv6"):
            try:
                out = subprocess.run(
                    ["getent", flag, host], capture_output=True, text=True, timeout=25
                ).stdout
                ips = []
                for line in out.splitlines():
                    parts = line.split()
                    if len(parts) < 2:
                        continue
                    ip = parts[0]
                    try:
                        ipaddress.ip_address(ip)
                    except ValueError:
                        continue
                    if ip not in ips:
                        ips.append(ip)
                if ips:
                    return ips
            except Exception:
                pass
        time.sleep(2)
    raise RuntimeError(f"could not resolve {host}")


def fetch(url, timeout=60, attempts=10, method="GET", body=None, extra_headers=None):
    assert url.startswith("https://"), url
    host, _, path = url[len("https://"):].partition("/")
    path = "/" + path
    addrs = resolve(host)
    headers = {
        "Host": host,
        "User-Agent": "Mozilla/5.0 (compatible; groundtruth-research/1.0)",
        "Accept": "*/*",
        "Connection": "close",
    }
    if body is not None:
        headers["Content-Type"] = "application/json"
        headers["Content-Length"] = str(len(body))
    if extra_headers:
        headers.update(extra_headers)
    last = None
    for _ in range(attempts):
        for ip in addrs:
            try:
                ctx = ssl.create_default_context()
                raw = socket.create_connection((ip, 443), timeout=timeout)
                sock = ctx.wrap_socket(raw, server_hostname=host)
                conn = http.client.HTTPConnection(host, 443, timeout=timeout)
                conn.sock = sock
                conn.request(method, path, body=body, headers=headers)
                resp = conn.getresponse()
                data = resp.read()
                status = resp.status
                conn.close()
                if status >= 500:
                    last = RuntimeError(f"HTTP {status}")
                    continue
                return data, status
            except Exception as exc:  # noqa: BLE001
                last = exc
                continue
        time.sleep(2)
    raise RuntimeError(f"failed {url}: {last}")


if __name__ == "__main__":
    url = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else None
    data, status = fetch(url)
    if out:
        with open(out, "wb") as handle:
            handle.write(data)
        print(out, len(data), status)
    else:
        sys.stdout.buffer.write(data)
