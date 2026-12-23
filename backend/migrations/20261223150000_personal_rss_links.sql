-- 個人 RSS 的私人訂閱網址：讓一般 RSS 閱讀器不帶 Authorization header 也能訂閱
-- /api/me/rss 的同一份內容。每個帳號最多一條；重新產生會換掉舊網址。
--
-- 只存 token 的 SHA-256，網址本身只在產生當下回給使用者一次。這是 service_role
-- 專用的憑證表：RLS 開啟、沒有 policy，anon／authenticated 都沒有權限，讓 Data
-- API 的使用者 JWT 也讀不到別人（或自己）的 hash。見 docs/SECURITY.md #46。
CREATE TABLE IF NOT EXISTS driftread.user_rss_links (
  user_id      uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

ALTER TABLE driftread.user_rss_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON driftread.user_rss_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON driftread.user_rss_links TO service_role;

NOTIFY pgrst, 'reload schema';
