from __future__ import annotations
import logging
import asyncio
import os
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from postgrest.exceptions import APIError
from services.watchdog import run_watchdog
from starlette.responses import JSONResponse, PlainTextResponse
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from backfill import run_backfills
from errors import map_postgrest_error
import log_filters
from migrate import run_migrations
from services.mcp_server import AuthenticatedMCP, reset_transport
from services.admin_review_mcp import AuthenticatedReviewMCP, reset_review_transport
from routers import (
    admin,
    admin_cleanup,
    admin_discovery,
    admin_maintenance,
    admin_operations,
    admin_retention,
    admin_settings,
    admin_source_reviews,
    manage_auth,
    review_oauth,
    articles,
    consumption,
    discover,
    feeds,
    folders,
    events,
    personal_heat,
    me,
    mute_keywords,
    opml,
    recommendations,
    search,
    sync,
)

logging.basicConfig(level=logging.INFO)
# Private RSS tokens travel in the URL path; keep them out of the access log.
log_filters.install()

# Comfortably above the largest legitimate body (the 5 MiB OPML upload cap in
# routers/opml.py) plus multipart overhead. FastAPI/Starlette buffer a
# request's body fully in memory before any route or pydantic validation
# runs, so without this, any JSON POST endpoint — including the public,
# unauthenticated /api/discover routes — has no limit on payload size and is
# a memory-exhaustion vector.
MAX_REQUEST_BODY_BYTES = 6 * 1024 * 1024


class MaxBodySizeMiddleware:
    """Rejects a request whose body exceeds the cap. A declared
    Content-Length over the cap is rejected up front, before the body is
    read. Requests with no (or an understated) Content-Length — e.g. chunked
    transfer-encoding — are instead capped by counting bytes as they stream
    through `receive`, so they can't bypass the check FastAPI/Starlette
    would otherwise only apply after buffering the full body in memory.

    The streamed check only sees bytes the route actually asks for: a route
    with no body parameter (health check, anything rejected by an auth
    dependency before a body field would be resolved) never calls `receive`
    at all, so an oversized declared-but-unread body isn't turned into a 413
    on its own. See SECURITY.md #27 for why that's an accepted, deliberately
    scoped gap rather than something this also drains for.

    Once the streamed cap is tripped, `receive` reports a client disconnect
    to unwind whatever's reading the body, and `send` is muted so nothing
    the app does in reaction (error handlers, FastAPI's own broad
    except-Exception-around-body-parsing, ...) can reach the real ASGI
    channel — this middleware sends the single authoritative 413 itself
    once `self.app` returns or raises, from the untouched outer `send`.
    Deliberately not relying on a specific exception type surviving
    whatever FastAPI does internally with the disconnect: that's an
    implementation detail of a dependency, not a contract this can pin to.
    """

    def __init__(self, app, max_body_size: int) -> None:
        self.app = app
        self.max_body_size = max_body_size

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        for name, value in scope.get("headers", ()):
            if name == b"content-length":
                try:
                    too_large = int(value) > self.max_body_size
                except ValueError:
                    too_large = False
                if too_large:
                    response = PlainTextResponse(
                        "Request body too large", status_code=413
                    )
                    await response(scope, receive, send)
                    return
                break

        total_size = 0
        rejected = False
        responded = False

        async def limited_receive():
            nonlocal total_size, rejected
            if rejected:
                return {"type": "http.disconnect"}
            message = await receive()
            if message["type"] == "http.request":
                total_size += len(message.get("body", b""))
                if total_size > self.max_body_size:
                    rejected = True
                    return {"type": "http.disconnect"}
            return message

        async def guarded_send(message):
            nonlocal responded
            if rejected:
                return
            if message["type"] == "http.response.start":
                responded = True
            await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except Exception:
            if not rejected:
                raise
        finally:
            if rejected and not responded:
                response = PlainTextResponse(
                    "Request body too large", status_code=413
                )
                await response(scope, receive, send)


async def _reload_runtime_settings(stop: asyncio.Event) -> None:
    """Keep this process's copy of the admin runtime overrides current
    (services/runtime_config.py); a save in this process applies at once."""
    from database import get_client
    from services import runtime_config

    while not stop.is_set():
        try:
            await asyncio.to_thread(runtime_config.load, get_client())
        except Exception:
            logging.getLogger(__name__).warning("Runtime settings reload failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=runtime_config.RELOAD_SECONDS)
        except asyncio.TimeoutError:
            pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    run_migrations()
    # After the schema is in place, and separately: these need the parser's own
    # html.unescape()-backed logic, which is not expressible as SQL.
    run_backfills()
    async with reset_transport().run(), reset_review_transport().run():
        stop = asyncio.Event()
        watchdog = asyncio.create_task(run_watchdog(stop))
        runtime = asyncio.create_task(_reload_runtime_settings(stop))
        try:
            yield
        finally:
            stop.set()
            watchdog.cancel()
            runtime.cancel()
            with suppress(asyncio.CancelledError):
                await watchdog
            with suppress(asyncio.CancelledError):
                await runtime


app = FastAPI(
    title="Driftread API",
    description="RSS 推薦平台 API",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS_ORIGINS defaults to "*" (open) — restrict to specific origins in production.
# Note: credentials (cookies) cannot be used with wildcard origins per the CORS spec.
_cors_origins = os.getenv("CORS_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials="*" not in _cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Added after CORSMiddleware so it runs outermost (Starlette executes the
# most-recently-added middleware first), rejecting oversized requests before
# CORS or routing does any work.
app.add_middleware(MaxBodySizeMiddleware, max_body_size=MAX_REQUEST_BODY_BYTES)

# docker-compose.yml never publishes a port for this service — the only way
# to reach it at all is through the frontend nginx container, which sets
# X-Forwarded-For/X-Real-IP (frontend/nginx.conf). Without this, every
# request's scope["client"] is the nginx container's own address (uvicorn
# doesn't trust proxy headers by default), so anything keyed on request.client
# — e.g. rate_limit.py's per-IP limiter — sees one shared "client" for every
# real user behind the proxy instead of distinguishing them. trusted_hosts="*"
# is safe specifically because nginx is the only possible peer here; it would
# NOT be safe if this API were ever also reachable directly from the internet.
app.add_middleware(ProxyHeadersMiddleware, trusted_hosts="*")


@app.exception_handler(APIError)
async def handle_postgrest_api_error(request: Request, exc: APIError) -> JSONResponse:
    status_code, body = map_postgrest_error(exc)
    if status_code >= 500:
        # Only the unmapped case is logged — mapped cases (409/400/403/404)
        # are ordinary request-shaped outcomes, not operational problems.
        # This handler otherwise replaces Starlette's default "log the
        # traceback" behavior for the exception, so exc_info plus every
        # postgrest-supplied diagnostic field (not just code/message) is
        # kept here, or the one detail an investigation actually needs
        # (why it was multi-row, what constraint fired, ...) is lost.
        logging.getLogger(__name__).error(
            "Unhandled PostgREST error: %s %s code=%s message=%s hint=%s details=%s",
            request.method,
            request.url.path,
            getattr(exc, "code", None),
            getattr(exc, "message", None),
            getattr(exc, "hint", None),
            getattr(exc, "details", None),
            exc_info=exc,
        )
    return JSONResponse(status_code=status_code, content=body)


app.include_router(feeds.router, prefix="/api")
app.include_router(events.router, prefix="/api")
app.include_router(personal_heat.router, prefix="/api")
app.include_router(articles.router, prefix="/api")
app.include_router(recommendations.router, prefix="/api")
app.include_router(manage_auth.router, prefix="/api")
app.include_router(review_oauth.router)
app.include_router(admin.router, prefix="/api")
app.include_router(admin_cleanup.router, prefix="/api")
app.include_router(admin_discovery.router, prefix="/api")
app.include_router(admin_operations.router, prefix="/api")
app.include_router(admin_retention.router, prefix="/api")
app.include_router(admin_maintenance.router, prefix="/api")
app.include_router(admin_settings.router, prefix="/api")
app.include_router(admin_source_reviews.router, prefix="/api")
app.include_router(me.router, prefix="/api")
app.include_router(folders.router, prefix="/api")
app.include_router(mute_keywords.router, prefix="/api")
app.include_router(consumption.router, prefix="/api")
app.include_router(consumption.public_router, prefix="/api")
app.include_router(sync.router, prefix="/api")
app.mount("/api/mcp", AuthenticatedMCP())
app.mount("/api/admin/mcp", AuthenticatedReviewMCP())
app.include_router(opml.router, prefix="/api")
app.include_router(discover.router, prefix="/api")
app.include_router(search.router, prefix="/api")


@app.get("/api/health")
async def health() -> dict:
    return {"status": "ok"}
