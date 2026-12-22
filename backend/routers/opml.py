import asyncio
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

from defusedxml.common import DefusedXmlException
from defusedxml.ElementTree import fromstring as safe_fromstring
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from supabase import Client

from auth import AuthUser, get_current_user
from database import get_client
from models import OpmlImportResult
from routers.folders import (MAX_FOLDERS, create_user_folder, folder_key,
                             list_user_folders, normalize_folder_name)
from rate_limit import rate_limit
from rss_parser import fetch_and_parse
from services.feed_discovery import DiscoveryError, reader_message, validate_fetch_url
from services.language import resolve_feed_language
from services.source_identity import canonical_item_urls, same_items
from services.source_visibility import import_readable_source, screen_new_source

router = APIRouter(prefix="/me", tags=["me"])

MAX_OPML_BYTES = 5 * 1024 * 1024
MAX_OPML_OUTLINES = 200
# One file can make the server fetch up to MAX_OPML_OUTLINES client-chosen
# URLs, so repeated uploads are the same amplifier rate_limit.py guards
# against on /discover. Importing is a once-in-a-while action; a few files
# per window covers retrying after fixing one.
OPML_IMPORTS_PER_WINDOW = 5
OPML_IMPORT_WINDOW_SECONDS = 600


def _outline_label(outline: ET.Element) -> str:
    return normalize_folder_name(outline.get("title") or outline.get("text") or "")


def _collect_outlines(node: ET.Element, folder: str | None = None) -> list[tuple[ET.Element, str | None]]:
    """Recursively collect outline elements that look like feeds, each with
    the folder it sits in. An outline without xmlUrl that holds other
    outlines is a folder; nested folders are joined with " / " because
    Driftread folders are one level deep. Feeds at the top level have no
    folder."""
    out: list[tuple[ET.Element, str | None]] = []
    for child in node.findall("outline"):
        if child.get("xmlUrl"):
            out.append((child, folder))
            continue
        label = _outline_label(child)
        inner = f"{folder} / {label}" if folder and label else (label or folder)
        out.extend(_collect_outlines(child, inner[:100] if inner else None))
    return out


@router.post(
    "/import/opml",
    response_model=OpmlImportResult,
    dependencies=[Depends(rate_limit("opml_import", OPML_IMPORTS_PER_WINDOW, OPML_IMPORT_WINDOW_SECONDS))],
)
async def import_opml(
    file: UploadFile = File(...),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> OpmlImportResult:
    raw = await file.read()
    if len(raw) > MAX_OPML_BYTES:
        raise HTTPException(status_code=413, detail="OPML 檔案太大")
    try:
        # defusedxml rejects DTD entity declarations and external references,
        # closing the billion-laughs / quadratic-blowup and XXE holes that
        # plain xml.etree.ElementTree.fromstring leaves open for this
        # authenticated-but-untrusted upload.
        root = safe_fromstring(raw)
    except (ET.ParseError, DefusedXmlException) as e:
        raise HTTPException(status_code=400, detail="OPML 檔案格式不正確") from e

    body = root.find("body")
    if body is None:
        raise HTTPException(status_code=400, detail="OPML 檔案缺少 <body>")

    all_outlines = _collect_outlines(body)
    outlines = all_outlines[:MAX_OPML_OUTLINES]

    # Folders and custom names in the file only fill gaps: a subscription the
    # caller already filed or renamed keeps their choice. Loaded on the first
    # feed that gets subscribed, so a file of only rejected URLs never
    # touches the database.
    existing_subs: dict[str, dict] | None = None
    folders: list[dict] = []
    folder_ids: dict[str, str] = {}
    folder_limit_hit = False

    imported = 0
    subscribed = 0
    failed: list[str] = []
    skipped = len(all_outlines) - len(outlines)
    if skipped:
        failed.append(
            f"另有 {skipped} 個來源沒有匯入：每個檔案最多 {MAX_OPML_OUTLINES} 個"
        )

    # Feeds created by this import have no stored articles yet, so the
    # catalog check cannot see that two outlines (e.g. /feed and /rss) are
    # the same source. Compare against what this file already brought in.
    seen: list[tuple[str, str, set[str]]] = []

    for outline, folder_name in outlines:
        raw_url = outline.get("xmlUrl")
        if not raw_url:
            continue
        try:
            feed_url = await validate_fetch_url(raw_url)
            parsed = await fetch_and_parse(feed_url)
        except DiscoveryError as e:
            failed.append(f"{raw_url}: {reader_message(e)}")
            continue
        except Exception:
            failed.append(f"{raw_url}: 無法抓取")
            continue

        screened = await asyncio.to_thread(screen_new_source, db, feed_url, parsed)
        if screened and screened[0] == "comment_feed":
            failed.append(f"{feed_url}: 這是留言的 feed，不能匯入")
            continue

        outline_title = normalize_folder_name(outline.get("title") or outline.get("text") or "")
        # The catalog is shared, so a new source takes the feed's own title.
        # The name in the file may be another reader's nickname (Driftread's
        # own export writes custom names); it becomes this reader's
        # custom_title below instead of everyone's title.
        # A feed that names itself nothing only has a stand-in title (its
        # host); the outline's own name is the better one then.
        own_title = normalize_folder_name(parsed.title or "") if getattr(parsed, "has_title", True) else ""
        title = own_title or outline_title or normalize_folder_name(parsed.title or "") or feed_url
        feed_data = {
            "title": title,
            "url": feed_url,
            "description": parsed.description,
            "website_url": parsed.website_url or outline.get("htmlUrl"),
            # Same policy as a scheduled refresh, so an imported source lands in
            # the right language filter now instead of after its first fetch.
            "language": await asyncio.to_thread(resolve_feed_language, parsed),
            # Articles aren't upserted here — an import of up to
            # MAX_OPML_OUTLINES feeds would take far too long inside one
            # request. Mark each feed due so the scheduler fetches it next pass.
            "next_fetch_at": datetime.now(timezone.utc).isoformat(),
        }
        items = set(canonical_item_urls([article.url for article in parsed.articles]))
        twin = next((entry for entry in seen if same_items(items, entry[2])), None)
        if twin:
            failed.append(f"{feed_url}: 與 {twin[1]} 的文章相同，只訂閱了那一個")
            continue
        if screened:
            # A mirror of an existing source: subscribe to that one instead.
            feed_id = screened[1]["id"]
            catalog_title = screened[1].get("title")
        else:
            row = await asyncio.to_thread(import_readable_source, db, feed_data)
            if not row:
                failed.append(f"{feed_url}: 這個來源目前不開放匯入")
                continue
            feed_id = row["id"]
            catalog_title = row.get("title")
            fetched_at = datetime.now(timezone.utc).isoformat()
            await asyncio.to_thread(lambda: db.rpc("record_source_fetch", {"p_feed_id": feed_id, "p_at": fetched_at, "p_ok": True}).execute())
        imported += 1
        seen.append((feed_id, feed_url, items))

        if existing_subs is None:
            existing = await asyncio.to_thread(lambda: db.table("user_feeds")
                .select("feed_id, custom_title, folder_id")
                .eq("user_id", user.id)
                .execute())
            existing_subs = {row["feed_id"]: row for row in (existing.data or [])}
            folders = await asyncio.to_thread(list_user_folders, db, user.id)
            folder_ids = {folder_key(r["name"]): r["id"] for r in folders}
        current = existing_subs.get(feed_id) or {}
        subscription = {"user_id": user.id, "feed_id": feed_id}
        if folder_name and not current.get("folder_id"):
            key = folder_name.lower()
            if key not in folder_ids and len(folder_ids) >= MAX_FOLDERS:
                folder_limit_hit = True
            elif key not in folder_ids:
                try:
                    created = await asyncio.to_thread(
                        create_user_folder, db, user.id, folder_name, folders)
                    folders.append(created)
                    folder_ids[key] = created["id"]
                except Exception:
                    # Most likely the same name created concurrently (unique
                    # index): pick that folder up instead of failing the file.
                    folders = await asyncio.to_thread(list_user_folders, db, user.id)
                    folder_ids = {folder_key(r["name"]): r["id"] for r in folders}
            if key in folder_ids:
                subscription["folder_id"] = folder_ids[key]
        if (outline_title and catalog_title and outline_title != catalog_title
                and not current.get("custom_title")):
            subscription["custom_title"] = outline_title[:200]
        sub = await asyncio.to_thread(lambda: db.table("user_feeds").upsert(
            subscription,
            on_conflict="user_id,feed_id",
        ).execute())
        if sub.data:
            subscribed += 1
        existing_subs[feed_id] = {**current, **subscription}

    if folder_limit_hit:
        failed.append(f"資料夾超過 {MAX_FOLDERS} 個的部分沒有建立，那些來源放在未分類")

    return OpmlImportResult(imported=imported, subscribed=subscribed, failed=failed)


@router.get("/export/opml")
def export_opml(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> Response:
    """Folders become parent outlines in the caller's folder order, 未分類
    feeds stay at the top level, and each feed is named by the caller's
    custom_title when they set one (TODO.md「OPML 匯出保留資料夾與自訂名稱」).
    Importing the file back restores both (see import_opml)."""
    rows = (
        db.table("user_feeds")
        .select("custom_title, folder_id, feeds!inner(title,url,website_url,participation_mode)")
        .eq("user_id", user.id)
        .eq("feeds.participation_mode", "normal")
        .execute()
    )
    folders = list_user_folders(db, user.id)

    opml = ET.Element("opml", version="2.0")
    head = ET.SubElement(opml, "head")
    ET.SubElement(head, "title").text = "Driftread Subscriptions"
    ET.SubElement(head, "dateCreated").text = datetime.now(timezone.utc).isoformat()
    body = ET.SubElement(opml, "body")

    by_folder: dict[str | None, list[dict]] = {}
    for row in rows.data:
        feed = row.get("feeds") or {}
        if not feed.get("url") or feed.get("participation_mode", "normal") != "normal":
            continue
        by_folder.setdefault(row.get("folder_id"), []).append(row)

    def add_feeds(parent: ET.Element, entries: list[dict]) -> None:
        for row in sorted(entries, key=lambda r: ((r.get("custom_title") or r["feeds"].get("title") or "").lower())):
            feed = row["feeds"]
            name = row.get("custom_title") or feed.get("title") or ""
            ET.SubElement(
                parent,
                "outline",
                type="rss",
                text=name,
                title=name,
                xmlUrl=feed["url"],
                htmlUrl=feed.get("website_url") or "",
            )

    known = {folder["id"] for folder in folders}
    # A folder id that isn't in the folder list (deleted between the two
    # reads) is exported at the top level rather than dropped.
    add_feeds(body, [row for key, entries in by_folder.items() if key not in known for row in entries])
    for folder in folders:
        entries = by_folder.get(folder["id"])
        if not entries:
            continue
        group = ET.SubElement(body, "outline", text=folder["name"], title=folder["name"])
        add_feeds(group, entries)

    xml_bytes = ET.tostring(opml, encoding="utf-8", xml_declaration=True)
    return Response(
        content=xml_bytes,
        media_type="text/x-opml",
        headers={"Content-Disposition": 'attachment; filename="driftread.opml"'},
    )
