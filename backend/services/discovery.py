"""The discovery cycle: the single entry point worker.py and the admin endpoint share.

Exactly the relationship services/feed_refresh.py::refresh_due() has with the
worker and POST /admin/feeds/refresh-due today — one implementation, two ways to
trigger it, so a hand-kicked cycle behaves identically to a scheduled one.

Each stage is wrapped individually. The worker's per-cycle try/except is the outer
net; this is the inner one, so a directory source that explodes doesn't cost us
the harvest, probe and promotion that would otherwise have run after it.
"""
from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from services.crawl_policy import make_gate
from services.directory_sources import harvest_sources_due, summarize_sources
from services.discovery_candidates import auto_promote_due, promote_approved
from services.discovery_config import directory_enabled
from services.discovery_probe import probe_due, summarize_probes
from services.feed_discovery import user_agent
from services.link_harvest import build_host_index, harvest_due, summarize_harvest
from services.settings import load_source_review_settings
from services.discovery_control import DiscoveryPaused, backlog_state, while_enabled

if TYPE_CHECKING:
    from supabase import Client

logger = logging.getLogger(__name__)

_EMPTY_DIRECTORY = {
    "processed": 0, "targets_created": 0, "feed_targets_created": 0, "failed": 0,
}
_EMPTY_HARVEST = {
    "processed": 0, "articles_scanned": 0, "anchors_seen": 0, "hosts_kept": 0,
    "targets_created": 0, "referrers_recorded": 0, "failed": 0,
}
_EMPTY_PROBE = {
    "processed": 0, "found": 0, "none_found": 0, "blocked": 0, "failed": 0,
    "exhausted": 0, "candidates_new": 0,
}


@dataclass(frozen=True)
class CycleSummary:
    paused: bool = False
    directory: dict = field(default_factory=lambda: dict(_EMPTY_DIRECTORY))
    harvest: dict = field(default_factory=lambda: dict(_EMPTY_HARVEST))
    probe: dict = field(default_factory=lambda: dict(_EMPTY_PROBE))
    auto_promoted: int = 0
    imported: int = 0
    # True when the review backlog limit skipped this cycle's probe.
    backlog_paused: bool = False
    errors: list[str] = field(default_factory=list)


async def run_cycle(
    db: "Client",
    harvest_limit: int | None = None,
    probe_limit: int | None = None,
    max_concurrency: int | None = None,
    directory_limit: int | None = None,
) -> CycleSummary:
    try:
        return await while_enabled(db, lambda: _run_cycle(
            db, harvest_limit, probe_limit, max_concurrency, directory_limit,
        ))
    except DiscoveryPaused:
        return CycleSummary(paused=True)


async def _run_cycle(
    db: "Client", harvest_limit=None, probe_limit=None,
    max_concurrency=None, directory_limit=None,
) -> CycleSummary:
    """One full pass: directories → article harvest → probe → promote.

    The order matters. Directories and harvesting both feed the frontier, so they
    run before the probe that drains it; a host discovered this cycle is probed in
    the same cycle rather than waiting for the next tick. Promotion runs last so a
    candidate found moments ago can still be auto-imported if it clears the
    threshold.
    """
    directory = dict(_EMPTY_DIRECTORY)
    harvest = dict(_EMPTY_HARVEST)
    probe = dict(_EMPTY_PROBE)
    auto_promoted = imported = 0
    backlog_paused = False
    errors: list[str] = []

    # Both harvest stages make outbound requests — the blogroll hop and the
    # directory-page fetch — so both are gated; without this,
    # FEED_DISCOVERY_RESPECT_ROBOTS would only apply to the probe and quietly
    # mean nothing for the other two.
    #
    # They get the gate *without* the target denylist, though. These stages read
    # from a place we chose (an admin-configured directory, or the homepage of a
    # feed already in the catalog), and DENY_HOST_SUFFIXES answers a different
    # question: "is this host ever worth cataloguing as a blog?" Applying it here
    # would permanently block the shipped default directory list, which is hosted
    # on github.com. The links extracted from those pages are still filtered
    # normally, and the probe — which really is chasing a candidate — keeps the
    # full gate.
    source_gate = make_gate(user_agent(), apply_denylist=False)

    # One index for the whole cycle, shared by both harvest stages: a host a
    # directory contributes is then visible to article harvesting instead of
    # being inserted twice.
    try:
        index = await asyncio.to_thread(build_host_index, db)
    except Exception:
        errors.append("host_index")
        logger.exception("Could not build host index — skipping harvest stages")
        index = None

    if index is not None and directory_enabled():
        try:
            directory = summarize_sources(
                await harvest_sources_due(
                    db, index, limit=directory_limit, allow_url=source_gate
                )
            )
        except Exception:
            errors.append("directory")
            logger.exception("Directory harvest stage failed")

    if index is not None:
        try:
            harvest = summarize_harvest(
                await harvest_due(
                    db, limit=harvest_limit, allow_url=source_gate, index=index
                )
            )
        except Exception:
            errors.append("harvest")
            logger.exception("Article harvest stage failed")

    # The probe is the stage that proposes candidates. While enough of them
    # already wait for review, skip it (docs/GLOBAL_SETTINGS.md「待審核上限」);
    # harvesting only grows the frontier and keeps running, and promotion
    # below still drains approved candidates.
    try:
        backlog = await asyncio.to_thread(backlog_state, db)
        backlog_paused = backlog["paused"]
    except Exception:
        errors.append("backlog")
        backlog_paused = True
        logger.exception("Could not read the review backlog — skipping the probe")

    if backlog_paused:
        logger.info("Review backlog limit reached — probe skipped this cycle")
    else:
        try:
            probe = summarize_probes(
                await probe_due(db, limit=probe_limit, max_concurrency=max_concurrency)
            )
        except Exception:
            errors.append("probe")
            logger.exception("Probe stage failed")

    try:
        # Model review owns automated admission while enabled. Human approvals
        # and their import recovery remain independent below. Corrupt settings
        # fail closed rather than restoring the legacy bypass.
        review_settings = await asyncio.to_thread(load_source_review_settings, db)
        if not review_settings.enabled:
            auto_promoted = len(await asyncio.to_thread(auto_promote_due, db))
    except Exception:
        errors.append("auto_promote")
        logger.exception("Auto-promote stage failed")

    try:
        imported = len(await asyncio.to_thread(promote_approved, db))
    except Exception:
        errors.append("promote")
        logger.exception("Approved-candidate promotion stage failed")

    return CycleSummary(
        directory=directory,
        harvest=harvest,
        probe=probe,
        auto_promoted=auto_promoted,
        imported=imported,
        backlog_paused=backlog_paused,
        errors=errors,
    )
