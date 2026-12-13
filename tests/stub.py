"""A stub of the GenLayer runtime, enough to run contracts/duplicate_check.py in plain Python.

GitHub's issue search is served from memory over pull requests the test writes; the leader's and the validators'
juries are functions the test sets, and a test can make the leader lie about any field before validators see it.
"""

import io
import json
import os
import re
import sys
import types
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
CONTRACT = os.path.join(HERE, "..", "contracts", "duplicate_check.py")
CALLER = "0x" + "ab" * 20


class _Store:
    def __init__(self, kind): self.kind = kind
    def __class_getitem__(cls, item): return cls("map" if isinstance(item, tuple) else "list")
    def make(self): return {} if self.kind == "map" else []


class _Address:
    def __init__(self, h): self.as_hex = str(h.as_hex if isinstance(h, _Address) else h)


class _Return:
    def __init__(self, calldata): self.calldata = calldata


class RoundFailed(Exception):
    pass


class _Resp:
    def __init__(self, status, doc):
        self.status = status
        self.body = doc if isinstance(doc, bytes) else json.dumps(doc).encode("utf-8")


class GitHub:
    """Pull requests per repository, and GitHub's search over them (title and body, AND of words, phrase match)."""

    def __init__(self):
        self.prs = {}          # repo -> list of dicts
        self.status = 200      # 403 = rate limited
        self.incomplete = False
        self.garbage = False
        self.urls = []

    def pr(self, repo, n, title, body="", state="open", merged=False, user="someone", created="2026-12-01T00:00:00Z"):
        self.prs.setdefault(repo, []).append(dict(number=n, title=title, body=body, state=state, user={"login": user},
                                                  created_at=created,
                                                  pull_request={"merged_at": "2026-12-02T00:00:00Z" if merged else None}))

    def search(self, url):
        self.urls.append(url)
        if self.status != 200:
            return _Resp(self.status, {"message": "API rate limit exceeded"})
        if self.garbage:
            return _Resp(200, b"<html>not json</html>")
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
        q, per, order = qs["q"][0], int(qs["per_page"][0]), qs["order"][0]
        repo = re.search(r"repo:\S+/(\S+)", q).group(1)
        cut = re.search(r"created:<=(\S+)", q).group(1)
        rest = re.sub(r"repo:\S+|is:pr|created:<=\S+", " ", q)
        phrases = re.findall(r'"([^"]*)"', rest)
        words = re.sub(r'"[^"]*"', " ", rest).split()
        hits = []
        for p in self.prs.get(repo, []):
            text = (p["title"] + " " + p["body"]).lower()
            if p["created_at"] > cut:
                continue
            if all(ph.lower() in text for ph in phrases) and all(w.lower() in text for w in words):
                hits.append(p)
        hits.sort(key=lambda p: p["number"], reverse=(order == "desc"))
        return _Resp(200, {"total_count": len(hits), "incomplete_results": self.incomplete, "items": hits[:per]})


class _Web:
    def __init__(self, gh): self.gh = gh

    def get(self, url, headers=None):
        if not url.startswith("https://api.github.com/search/issues?"):
            raise IOError("unexpected url " + url)
        return self.gh.search(url)


class _Nondet:
    def __init__(self, gh):
        self.judge = None      # leader's jury: task -> reply text
        self.vjudge = None     # validators' jury, if different; default the same
        self.role = "leader"
        self.tasks = []
        self.web = _Web(gh)

    def exec_prompt(self, task):
        self.tasks.append(task)
        fn = self.vjudge if (self.role == "validator" and self.vjudge is not None) else self.judge
        return fn(task)


class _VM:
    Return = _Return

    def __init__(self, nondet):
        self.nondet = nondet
        self.tamper = None     # leader's result -> what the leader claims instead
        self.skip_agree = False

    def run_nondet(self, lead, agree):
        self.nondet.role = "leader"
        leader = lead()
        if self.tamper is not None:
            leader = self.tamper(json.loads(json.dumps(leader)))
        self.nondet.role = "validator"
        try:
            ok = True if self.skip_agree else agree(_Return(leader))
        finally:
            self.nondet.role = "leader"
        if not ok:
            raise RoundFailed("validators did not agree")
        return leader


def load():
    gh = GitHub()
    gl = types.ModuleType("genlayer")
    gl.public = types.SimpleNamespace(write=lambda fn: fn, view=lambda fn: fn)
    gl.message = types.SimpleNamespace(sender_address=_Address(CALLER))
    gl.nondet = _Nondet(gh)
    gl.vm = _VM(gl.nondet)
    gl.storage = types.SimpleNamespace(TreeMap=_Store, DynArray=_Store)
    gl.contract = types.SimpleNamespace(Contract=object)
    gl.Address = _Address
    sys.modules["genlayer"] = gl
    module = types.ModuleType("duplicate_check_under_test")
    exec(compile(io.open(CONTRACT, encoding="utf-8").read(), CONTRACT, "exec"), module.__dict__)
    return module, gl, gh


def fresh(module):
    c = module.DuplicateCheck.__new__(module.DuplicateCheck)
    for field, declared in module.DuplicateCheck.__annotations__.items():
        if isinstance(declared, _Store):
            setattr(c, field, declared.make())
    c.__init__()
    return c
