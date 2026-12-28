#!/usr/bin/env python3
"""Regression for issue #30: privacy gate length keys are strings.

push_repo.py runs on import, so extract _privacy_hit and
_PRIVACY_HASHES via AST and exercise the real function.
"""
import ast
import hashlib
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, "push_repo.py"), encoding="utf-8").read()
tree = ast.parse(src)
ns = {"hashlib": hashlib}
hashes = None
for node in tree.body:
    if isinstance(node, ast.FunctionDef) and node.name == "_privacy_hit":
        exec(compile(ast.Module([node], []), "push_repo.py", "exec"), ns)
    if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == "_PRIVACY_HASHES"
            for t in node.targets):
        hashes = ast.literal_eval(node.value)
assert "_privacy_hit" in ns, "_privacy_hit not found in push_repo.py"
assert hashes, "_PRIVACY_HASHES not found in push_repo.py"
hit = ns["_privacy_hit"]

fails = []
def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)

# Real gate table: string keys must not raise TypeError (the #30 bug).
try:
    check("real table scans clean text", hit("ordinary release notes", hashes) is False)
except TypeError as e:
    check(f"real table scans clean text (TypeError: {e})", False)
check("real keys are positive ints", all(int(k) > 0 for k in hashes))

sample = {"2": [hashlib.sha256("ab".encode()).hexdigest()]}
check("hit detected", hit("xxabyy", sample) is True)
check("miss passes", hit("xxcdyy", sample) is False)
check("short text passes", hit("a", sample) is False)
for bad in ("x", "0", "-3", "", None):
    try:
        hit("hello", {bad: []})
        check(f"invalid key {bad!r} rejected", False)
    except ValueError:
        check(f"invalid key {bad!r} rejected", True)

if fails:
    print(f"{len(fails)} FAIL")
    sys.exit(1)
print("privacy-gate: all PASS")
