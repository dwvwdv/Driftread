from unittest.mock import MagicMock

from services.source_visibility import clean_fetched_metadata, import_readable_source


def test_clean_fetched_metadata_drops_unsafe_site_and_hidden_title_characters():
    cleaned = clean_fetched_metadata({
        "title": "\u200bNews\u202e  daily",
        "url": "https://example.com/rss",
        "website_url": "javascript:alert(1)",
        "language": "en",
    })
    assert cleaned == {"title": "News daily", "url": "https://example.com/rss", "website_url": None, "language": "en"}


def test_clean_fetched_metadata_keeps_http_sites_and_falls_back_to_the_url():
    cleaned = clean_fetched_metadata({"title": "\u200b", "url": "https://example.com/rss",
                                      "website_url": " https://example.com/ "})
    assert cleaned["title"] == "https://example.com/rss"
    assert cleaned["website_url"] == "https://example.com/"


def test_import_readable_source_sends_cleaned_metadata():
    db = MagicMock()
    db.rpc.return_value.execute.return_value = MagicMock(data=[{"id": "feed-1"}])
    assert import_readable_source(db, {"title": "T", "url": "https://e.test/rss", "website_url": "data:text/html,x"}) == {"id": "feed-1"}
    sent = db.rpc.call_args[0][1]["p_metadata"]
    assert sent["website_url"] is None and sent["title"] == "T"
