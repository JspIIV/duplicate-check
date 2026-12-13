"""Builds docs/index.html from page_body.html, page_script.html and design.css, with the deployed address and the proof.

    python docs/build_page.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")


def read(*p):
    with open(os.path.join(*p), encoding="utf-8") as f:
        return f.read()


dep = json.loads(read(ROOT, "deployment.json"))
proof_path = os.path.join(ROOT, "results", "proof.json")
proof = json.loads(read(proof_path)) if os.path.exists(proof_path) else {}
keep = {"address": dep["address"]}
page_proof = {"checks": [{"label": c["label"], "ok": c["ok"]} for c in proof.get("checks", [])]}
script = read(HERE, "page_script.html").replace("__DEP__", json.dumps(keep)).replace("__PROOF__", json.dumps(page_proof))
head = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Duplicate Check: ask before you open the pull request</title>
<meta name="description" content="An open source GenLayer testnet project: before an ETHPQ pull request, validators read the repository's own pull requests and rule DUPLICATE, OVERLAPS or NOVEL, on chain." />
<link rel="icon" href="logo.svg" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet" />
<style>
""" + read(HERE, "design.css") + """
</style>
</head>
"""
with open(os.path.join(HERE, "index.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write(head + read(HERE, "page_body.html") + script)
print("docs/index.html written,", len(page_proof["checks"]), "checks")
