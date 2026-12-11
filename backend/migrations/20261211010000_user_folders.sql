-- TODO.md P2「資料夾與來源控制」：使用者自己的資料夾。
--
-- 模型決定：一個訂閱最多放在一個資料夾（driftread.user_feeds.folder_id），
-- 沒放的訂閱就是「未分類」。這和多數 RSS 閱讀器與 OPML 單層巢狀的實際用法一致，
-- 也讓「我的訂閱」分組、OPML 匯出都只有一種排法，不必處理同一來源出現在多個
-- 資料夾時該算幾次、匯出幾次的問題。
--
-- 資料夾和自訂名稱、靜音一樣是讀者自己的整理方式，不影響其他訂閱者或公開目錄，
-- 所以掛在 user_feeds（訂閱關係）上，不寫回 feeds。
CREATE TABLE IF NOT EXISTS driftread.user_folders (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  position   integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- 給 user_feeds 的複合外鍵用：訂閱只能指向同一個使用者的資料夾。
  CONSTRAINT user_folders_user_id_id_key UNIQUE (user_id, id)
);

-- 同一個使用者的資料夾名稱不分大小寫不可重複，OPML 匯入時也靠這個比對既有資料夾。
CREATE UNIQUE INDEX IF NOT EXISTS user_folders_user_name_key
  ON driftread.user_folders (user_id, lower(btrim(name)));

ALTER TABLE driftread.user_feeds
  ADD COLUMN IF NOT EXISTS folder_id uuid;

-- 刪除資料夾時只把 folder_id 清成 NULL（訂閱回到未分類），user_id 保持不動。
-- ON DELETE SET NULL (column) 需要 PostgreSQL 15 以上，Supabase 與 CI（17）都符合。
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'user_feeds_folder_fkey'
       AND conrelid = 'driftread.user_feeds'::regclass
  ) THEN
    ALTER TABLE driftread.user_feeds
      ADD CONSTRAINT user_feeds_folder_fkey
      FOREIGN KEY (user_id, folder_id)
      REFERENCES driftread.user_folders (user_id, id)
      ON DELETE SET NULL (folder_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS user_feeds_folder_idx
  ON driftread.user_feeds (user_id, folder_id)
  WHERE folder_id IS NOT NULL;

-- 和其他使用者資料表相同的存取模型：RLS 開啟、只看得到自己的列；後端以
-- service_role 存取並在應用層加 user_id 條件（routers/me.py）。
ALTER TABLE driftread.user_folders ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'driftread' AND tablename = 'user_folders'
       AND policyname = 'user_folders_owner'
  ) THEN
    CREATE POLICY user_folders_owner ON driftread.user_folders
      USING (
        user_id = (SELECT auth.uid())
        AND (SELECT (auth.jwt()->>'is_anonymous')::boolean) IS FALSE
      )
      WITH CHECK (
        user_id = (SELECT auth.uid())
        AND (SELECT (auth.jwt()->>'is_anonymous')::boolean) IS FALSE
      );
  END IF;
END $$;

REVOKE ALL ON driftread.user_folders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON driftread.user_folders TO authenticated;
GRANT ALL ON driftread.user_folders TO service_role;

NOTIFY pgrst, 'reload schema';
