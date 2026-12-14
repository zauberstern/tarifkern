"""docs/invariants.md names a test for every invariant; each must exist."""

import re

from paths import REPO


def entries():
    text = (REPO / "docs" / "invariants.md").read_text()
    return re.findall(r"\| (INV-\d\d)[^|]*\| `([^`:]+)::([^`]+)` \|", text)


def test_every_invariant_has_a_test():
    assert {inv for inv, _, _ in entries()} == {f"INV-{n:02d}" for n in range(1, 13)}


def test_every_named_test_exists():
    missing = []
    for inv, path, name in entries():
        source = (REPO / path).read_text()
        if path.endswith(".php"):
            found = re.search(rf"function {re.escape(name)}\(", source)
        elif path.endswith(".rs"):
            found = re.search(rf"fn {re.escape(name)}\(", source)
        else:
            titles = re.findall(r"""(?:test|it|describe)\(\s*["'`]([^"'`]+)""", source)
            found = any(name in title for title in titles)
        if not found:
            missing.append(f"{inv}: {path}::{name}")
    assert missing == []
