#!/usr/bin/env python3
"""Sync events.proto copies from the canonical realworld/proto/events.proto.

The canonical file carries no go_package option. Only the two Go consumers
need one, with different module paths, so the sync stamps it per-target:
  - apps/go       -> rwgo/events;events
  - loadgen       -> rwtools/loadgen/events;events
Every other copy (Dart/Java/C#/...) gets the option-free text: their
generators ignore go_package, and checked-in stubs are unaffected.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CANONICAL = ROOT / "realworld/proto/events.proto"

STAMPS = {
    "apps/go/events.proto": 'option go_package = "rwgo/events;events";',
    "loadgen/events.proto": 'option go_package = "rwtools/loadgen/events;events";',
}


def stamped(text: str, stamp: str) -> str:
    lines = text.splitlines(keepends=True)
    out = []
    for line in lines:
        if line.strip().startswith("option go_package"):
            continue
        out.append(line)
        if line.strip() == "package bench.events;":
            out.append("\n")
            out.append(stamp + "\n")
    return "".join(out)


def main() -> None:
    text = CANONICAL.read_text()
    assert "option go_package" not in text, "canonical proto must not carry go_package"
    targets = sorted(ROOT.glob("realworld/apps/*/events.proto")) + [
        ROOT / "realworld/loadgen/events.proto"
    ]
    for path in targets:
        rel = str(path.relative_to(ROOT / "realworld"))
        new = stamped(text, STAMPS[rel]) if rel in STAMPS else text
        old = path.read_text() if path.exists() else None
        if old != new:
            path.write_text(new)
            print(f"synced {rel}")
    # assert: stripped copies are identical to canonical
    for path in targets:
        body = "\n".join(
            line
            for line in path.read_text().splitlines()
            if not line.strip().startswith("option go_package")
        )
        canon = "\n".join(line for line in text.splitlines() if line.strip())
        stripped = "\n".join(line for line in body.splitlines() if line.strip())
        assert stripped == canon, f"proto drift in {path}"
    print(f"proto synced: {len(targets)} copies + canonical OK")


if __name__ == "__main__":
    main()
