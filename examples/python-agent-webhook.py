#!/usr/bin/env python3
"""Minimal stdlib-only example: gate a risky Python agent action with StampBox."""

import json
import sys
import urllib.error
import urllib.request

STAMPBOX_URL = "http://127.0.0.1:4242"


def request_approval(agent: str, action: str, target: str, risk_level: str, payload: dict) -> dict:
    body = json.dumps({
        "agent": agent,
        "source": "REST",
        "action": action,
        "target": target,
        "risk_level": risk_level,
        "payload": payload,
        "timeout_sec": 180,
    }).encode("utf-8")

    req = urllib.request.Request(
        f"{STAMPBOX_URL}/api/v1/requests",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        created = json.loads(resp.read().decode("utf-8"))["request"]

    print(f"Waiting on StampBox desk for {created['id']} (hash={created['payload_hash'][:12]}...)...")
    wait_req = urllib.request.Request(f"{STAMPBOX_URL}/api/v1/requests/{created['id']}/wait")
    try:
        with urllib.request.urlopen(wait_req, timeout=190) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return {"decision": "DENIED", "reason": f"HTTP {err.code} (fail-closed)"}


if __name__ == "__main__":
    verdict = request_approval(
        agent="python-billing-bot",
        action="stripe.refund",
        target="ch_3Qx8LpK2m9aBcDeF",
        risk_level="CRITICAL",
        payload={"amount_cents": 24000, "currency": "usd", "reason": "duplicate"},
    )
    print(json.dumps(verdict, indent=2))
    sys.exit(0 if verdict.get("decision") == "APPROVED" else 1)
