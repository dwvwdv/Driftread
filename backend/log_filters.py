"""Keep credentials that travel in URL paths out of the access log.

The private RSS address (/api/rss/personal/{token}, docs/SECURITY.md #46) has
its token in the path, because RSS readers cannot send headers. uvicorn's
access log would otherwise write every reader's poll, token included.
"""
from __future__ import annotations

import logging
import re

_PRIVATE_PATH = re.compile(r"(/api/rss/personal/)[^/?#\s\"]+")


def redact(text: str) -> str:
    return _PRIVATE_PATH.sub(r"\1[redacted]", text)


class RedactPrivatePaths(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(redact(a) if isinstance(a, str) else a for a in record.args)
        elif isinstance(record.msg, str):
            record.msg = redact(record.msg)
        return True


def install() -> None:
    logger = logging.getLogger("uvicorn.access")
    if not any(isinstance(f, RedactPrivatePaths) for f in logger.filters):
        logger.addFilter(RedactPrivatePaths())
