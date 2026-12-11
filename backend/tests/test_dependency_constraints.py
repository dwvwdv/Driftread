"""constraints.txt pins every backend dependency that requirements.txt lists,
and the Docker image and CI both install with it, so a new upstream release
can't change the production image without a commit here."""
from pathlib import Path
import re

ROOT = Path(__file__).parents[2]
BACKEND = ROOT / "backend"


def _name(line: str) -> str:
    return re.split(r"[\[<>=!~; ]", line, maxsplit=1)[0].strip().lower().replace("_", "-")


def _lines(path: Path) -> list[str]:
    return [line.strip() for line in path.read_text().splitlines()
            if line.strip() and not line.lstrip().startswith("#")]


def test_every_requirement_is_pinned():
    pins = {}
    for line in _lines(BACKEND / "constraints.txt"):
        assert "==" in line, f"constraints.txt entries must be exact pins: {line}"
        pins[_name(line)] = line
    missing = [_name(line) for line in _lines(BACKEND / "requirements.txt") if _name(line) not in pins]
    assert missing == []


def test_pins_satisfy_the_declared_ranges():
    from packaging.requirements import Requirement

    pins = {_name(line): line.split("==", 1)[1] for line in _lines(BACKEND / "constraints.txt")}
    for line in _lines(BACKEND / "requirements.txt"):
        req = Requirement(line)
        assert req.specifier.contains(pins[_name(line)], prereleases=True), line


def test_image_and_ci_install_with_constraints():
    assert "-c constraints.txt" in (BACKEND / "Dockerfile").read_text()
    assert "-c constraints.txt" in (ROOT / ".github/workflows/backend.yml").read_text()
