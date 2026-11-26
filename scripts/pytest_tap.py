#!/usr/bin/env python3
from __future__ import annotations

import inspect
import io
import os
from pathlib import Path
import re
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
VENV_DIR = BACKEND_DIR / ".venv"
VENV_PYTHON = VENV_DIR / "bin" / "python"
TESTS_DIR = BACKEND_DIR / "tests"


def _ensure_venv() -> None:
    if VENV_PYTHON.exists() and Path(sys.prefix).resolve() != VENV_DIR.resolve():
        os.execv(str(VENV_PYTHON), [str(VENV_PYTHON), str(Path(__file__).resolve()), *sys.argv[1:]])


def _collapse_ws(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _extract_object_metadata(obj: object | None) -> list[str]:
    if obj is None:
        return []
    parts: list[str] = []
    comments = inspect.getcomments(obj)
    if comments:
        cleaned_comments = " ".join(
            line.lstrip("#").strip() for line in comments.splitlines() if line.lstrip("#").strip()
        )
        if cleaned_comments:
            parts.append(cleaned_comments)
    doc = inspect.getdoc(obj)
    if doc:
        parts.append(doc)
    return parts


def _build_tap_title(item: object) -> str:
    nodeid = getattr(item, "nodeid", str(item))
    segments = [nodeid]
    cls_obj = getattr(item, "cls", None)
    fn_obj = getattr(item, "obj", None)
    segments.extend(_extract_object_metadata(cls_obj))
    segments.extend(_extract_object_metadata(fn_obj))

    own_markers = getattr(item, "own_markers", [])
    for marker in own_markers:
        marker_args = " ".join(str(arg) for arg in getattr(marker, "args", ()) if arg)
        if "@spec:" in marker_args or "@principle:" in marker_args:
            segments.append(marker_args)

    cleaned = [_collapse_ws(seg) for seg in segments if _collapse_ws(seg)]
    return " - ".join(cleaned)


class TapCollectorPlugin:
    def __init__(self) -> None:
        self.item_order: list[str] = []
        self.titles: dict[str, str] = {}
        self.outcomes: dict[str, str] = {}
        self.diagnostics: dict[str, str] = {}
        self.collection_errors: list[tuple[str, str]] = []

    def pytest_collection_modifyitems(self, session: object, config: object, items: list[object]) -> None:
        for item in items:
            nodeid = getattr(item, "nodeid", str(item))
            self.item_order.append(nodeid)
            self.titles[nodeid] = _build_tap_title(item)

    def pytest_collectreport(self, report: object) -> None:
        if getattr(report, "failed", False):
            nodeid = getattr(report, "nodeid", "") or "collection"
            longrepr = getattr(report, "longreprtext", "") or "Collection failed"
            self.collection_errors.append((nodeid, longrepr))

    def pytest_runtest_logreport(self, report: object) -> None:
        nodeid = getattr(report, "nodeid", "")
        if nodeid not in self.titles:
            self.item_order.append(nodeid)
            self.titles[nodeid] = nodeid

        when = getattr(report, "when", "")
        if getattr(report, "failed", False):
            self.outcomes[nodeid] = "failed"
            self.diagnostics[nodeid] = getattr(report, "longreprtext", "")
        elif getattr(report, "skipped", False) and self.outcomes.get(nodeid) != "failed":
            self.outcomes[nodeid] = "skipped"
        elif when == "call" and getattr(report, "passed", False) and nodeid not in self.outcomes:
            self.outcomes[nodeid] = "passed"


def main() -> int:
    _ensure_venv()

    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))

    user_args = sys.argv[1:]
    if not user_args and not TESTS_DIR.exists():
        print("TAP version 13")
        print("1..0")
        return 0

    import pytest

    plugin = TapCollectorPlugin()
    targets = user_args if user_args else [str(TESTS_DIR)]
    pytest_args = ["-q", "--tb=short", "--no-header", "--no-summary", *targets]
    captured = io.StringIO()
    old_stdout, old_stderr = sys.stdout, sys.stderr
    try:
        sys.stdout = captured
        sys.stderr = captured
        exit_code = int(pytest.main(pytest_args, plugins=[plugin]))
    finally:
        sys.stdout = old_stdout
        sys.stderr = old_stderr

    print("TAP version 13")

    if plugin.collection_errors:
        total = len(plugin.collection_errors) + len(plugin.item_order)
        print(f"1..{total}")
        idx = 1
        for nodeid, diag in plugin.collection_errors:
            print(f"not ok {idx} - collection error: {_collapse_ws(nodeid)}")
            for line in diag.splitlines():
                print(f"# {line}")
            idx += 1
        for nodeid in plugin.item_order:
            title = plugin.titles.get(nodeid, nodeid)
            print(f"not ok {idx} - {title}")
            idx += 1
        return exit_code if exit_code != 0 else 2

    if exit_code == 5 and not plugin.item_order:
        print("1..0")
        return 0

    print(f"1..{len(plugin.item_order)}")
    for idx, nodeid in enumerate(plugin.item_order, start=1):
        title = plugin.titles.get(nodeid, nodeid)
        outcome = plugin.outcomes.get(nodeid, "passed")
        if outcome == "passed":
            print(f"ok {idx} - {title}")
        elif outcome == "skipped":
            print(f"ok {idx} - {title} # SKIP")
        else:
            print(f"not ok {idx} - {title}")
            diag = plugin.diagnostics.get(nodeid, "")
            for line in diag.splitlines():
                print(f"# {line}")

    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
