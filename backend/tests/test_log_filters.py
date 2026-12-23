import logging

import log_filters


def _record(args):
    return logging.LogRecord("uvicorn.access", logging.INFO, __file__, 1,
                             '%s - "%s %s HTTP/%s" %d', args, None)


def test_private_rss_token_is_redacted_from_access_log_args():
    token = "A" * 43
    record = _record(("10.0.0.1:5000", "GET", f"/api/rss/personal/{token}", "1.1", 200))
    assert log_filters.RedactPrivatePaths().filter(record) is True
    assert token not in record.getMessage()
    assert "/api/rss/personal/[redacted]" in record.getMessage()


def test_other_paths_are_left_alone():
    record = _record(("10.0.0.1:5000", "GET", "/api/me/rss?limit=5", "1.1", 200))
    log_filters.RedactPrivatePaths().filter(record)
    assert "/api/me/rss?limit=5" in record.getMessage()


def test_install_is_idempotent_and_targets_the_access_logger():
    log_filters.install()
    log_filters.install()
    filters = [f for f in logging.getLogger("uvicorn.access").filters
               if isinstance(f, log_filters.RedactPrivatePaths)]
    assert len(filters) == 1
