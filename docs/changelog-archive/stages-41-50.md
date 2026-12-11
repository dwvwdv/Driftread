# 變更紀錄歸檔：階段四十一～五十

原文搬移自 [CHANGELOG.md](../CHANGELOG.md)，僅調整相對連結。

## 階段四十一：關閉 Driftread 自助註冊，後台移至 /manage 並加入 Telegram OTP（PR #94，2026-10-12）

原後台以共享 API Key 解鎖分頁，沒有帳號綁定與第二因素。依使用者指定，改為既有 Supabase 帳密登入 + 本人 Telegram OTP，限定唯一管理員 UUID，沿用 seamless_track 的 Vault 固定私人收件人，reference schema 未修改。

- 移除 Driftread 註冊切換與 `AuthService.signUp`；依使用者確認不關閉共用 Supabase Auth 的全域註冊。
- 前端 `/admin` 入口移除，後台改 `/manage`，登入 `/manage/login`。OTP 5 分鐘、重送 60 秒、最多錯 5 次後鎖 15 分鐘；管理 session 8 小時，綁帳號與 Supabase session，每次後台呼叫驗證、登出撤銷。API Key 不再提供給瀏覽器。
- owner row lock 原子消耗 OTP／建立 session，錯誤嘗試先提交再回錯誤。OTP bcrypt、管理 token SHA-256；新表 RLS 並撤銷所有 Data API roles（含 service_role）存取。既有 privileged DATABASE_URL 執行驗證，Vault 密鑰留在 SQL，pg_net 非同步送信並確認 Telegram 成功回應。
- 新增 `MANAGE_OWNER_USER_ID`，同步 `.env.example`、compose api、gen_env missing 檢查。部署者需填指定帳號 UUID；空白時拒絕管理登入。正式部署與驗收順序見 [RUNBOOK](../RUNBOOK.md#後台-telegram-兩步驟驗證)。
- 既有 `/api/admin/*` 機器 API Key 接口保留供腳本／擴充使用；它仍是獨立授權，不經 OTP。帶管理登入 header 時不回退到 key。若要所有機器接口也強制 OTP，需另設整合認證；本次未變更該契約，也未旋轉既有 key。

### 驗證與部署界限

- 完整 backend：1026 tests 通過，包含隔離 PostgreSQL 17 的真 bcrypt、並發 OTP 一次消耗、重送冷卻、錯誤次數提交／鎖定、過期／換 session／撤銷與 Data API grants；migration runner 與新增檔重跑通過。
- Frontend：34 files、296 tests 通過；production build 通過，initial 507.91 kB 相對既有 500 kB warning budget 超出 7.91 kB，未修改預算。覆蓋無註冊入口、兩階段登入、錯碼與 cooldown、redirect、reload 還原、帳號／session 切換與登出。
- 文件檢查與 `git diff --check` 通過。唯讀查詢確認正式 Supabase 指定帳號為永久帳號且已有密碼、Vault 收件為私人 chat、pg_net／pgcrypto 既有設定；未部署正式 schema／API／frontend，未以本人帳密走查、未發送正式 Telegram 測試 OTP。真 PG 測試使用假的 Vault／pg_net 送信端，不能當成已驗證實際 Telegram 收件。
- 整合 master 已合併的 PR #93（文章版本保存上限），保留最新 migration reload 測試，真 PG 全套重跑通過；階段編號接續為四十一，依專案規則原文歸檔二十一～三十（僅相對連結調整）。
- Review 事件 hook 工具不可用；沒有建立替代輪詢排程。

### Review 過程中修掉的問題

- 原本只有同一組驗證碼錯滿 5 次才上鎖，`issue()` 每次發新碼都把 `attempts` 歸零：知道密碼的人每組只猜 4 次、等 60 秒重送，就能無限猜下去（本機真 PostgreSQL 重現：錯 12 次仍未鎖定，下一組照樣登入成功）。改為錯誤次數跨重送累計，只在上一輪鎖定期滿時歸零，驗證成功時清零。新增 `test_resend_does_not_reset_wrong_attempts`（錯 4 次 → 重送 → 再錯 1 次即鎖定）與 `test_success_and_expired_lock_reset_wrong_attempts`；原程式碼下兩項都會失敗。
- 已知取捨：錯誤次數沒有隨時間衰減，本人隔天再打錯也會延續計數，達 5 次仍會鎖 15 分鐘；成功登入一次即歸零，不另加衰減邏輯。

## 階段四十二：可替換來源收錄評審、管理 MCP 與可選人工覆核（PR #97，#96，2026-10-13）

原主動發現只提供人工候選審核及 referrer 數達標直接入庫，無法用內容樣本判斷來源價值。依使用者批准新增來源評審，作為 #84–#87 共用 AI 基礎的第一個用途，後續分類、事件與摘要可以沿用版本與付費請求語義。

- 在 `/manage/settings` 設定外部 agent／Jev 引擎、政策與門檻，人工覆核可關閉；新有效通過結果直接入庫，既有待人工結果不批次放行。人工 hold／reject／approve 與來源 metadata 始終優先。
- 專用 `/api/admin/mcp/` 使用獨立機器 key，提供 policy／request／claim／packet／submit；個人 MCP 保持原唯讀權限。官方 SDK protocol tests 驗證完整流程、strict inputs、結構化結果及無參數工具相容性。
- 候選樣本走有界 SSRF／robots／DB host-block gate，不公開 preview articles。以快照、policy／candidate version、lease token 和同交易入庫保護並發。原人工批准改為原子 RPC，不再把新核准留在半提交 approved；舊 approved recovery 保留。重複 URL 只連結，不覆寫人工整理來源。
- `source_review` queue 隨 discovery 主開關啟用，後台設定熱更新；啟用評審時阻止 referrer 自動入庫繞過。樣本／provider 工作有界退避，預算等待不發送付費請求，人工封鎖與逾期結果無法寫入。
- Jev 固定官方 endpoint／版本，以獨立品質、相關性與垃圾訊號評分，不生成文字理由。receipt 保存回應後才解析，並發安全預留滾動 minute/hour/day 預算；unknown／429／5xx 額外發送最多一次。分析結果連結 receipt、provider input／prompt／rubric hash 與 adapter version。
- 新增離線 development／holdout 比較工具；隨附資料是合成測試，不冒稱已校準的正式 gold set。快照／原始回應／快取有保存期，API watchdog 在停用評審後仍清理有限 payload。
- 新增 `SOURCE_REVIEW_MCP_KEY`、`JEV_API_KEY`，同步 `.env.example`／compose／gen_env；新增三支 service-only、RLS 零 policy、SECURITY INVOKER migration，最後一支送 schema reload。操作與回滾見 [來源評審](../SOURCE_REVIEW.md) 與 [RUNBOOK](../RUNBOOK.md#來源收錄評審升級96)。

### 驗證與範圍

- 本機 backend 1014 passed／130 skipped；前端 318 tests 通過，production build 通過並保留既有 initial bundle warning（507.91 kB／500 kB），沒有放寬預算。文件檢查、diff check、環境 key 產生冪等性及離線示例 CLI 通過。
- 程式 commit `a547647` 的 GitHub CI 全數通過：backend 1144 passed（含 PostgreSQL 17.11 的真 SQL／角色／交易／migration 重跑）、frontend 318 tests／production build、文件與兩個 Docker image build；PR workflow 未推送正式 image。
- 本機沒有 PostgreSQL 測試資料庫，真 SQL fixture／角色／交易／migration 重跑未在本機執行，交 GitHub CI 的 PostgreSQL 17 service 驗證。普通沙箱的 asyncio 跨執行緒喚醒限制，以 repo 外的 selector bounded polling runner 完成測試，不修改產品 async 邏輯。
- 正式 Supabase、Docker、實際瀏覽器／Jev key、付費 API 與中文評審品質未驗證；正式部署銜接 #83。未發送通知或使用正式資料庫。
- 本批只提供來源評審需要的 #84–#87 部分：文章／Story 模型 analysis publication 合成、其他模型能力／付費服務、分類／事件／推薦 gold sets 與 #88–#91 的 embedding／事件／生成摘要仍待後續實作。來源評審不取代個人推薦，不將外部 agent 的模型／prompt／成本冒稱已由本後台驗證。
- Review 事件 hook 工具不可用，沒有建立替代輪詢排程。

### CI 過程中修掉的問題

- 真 PostgreSQL fixture 發現收錄 INSERT 指定六欄但只有五個值，補上 `next_fetch_at=now()`，確保新收錄會進抓取排程。
- 政策熱更新測試的 helper 原本領取全域最舊準備任務，會誤取先建立的其他 review；改為指定 request 回傳 ID，並檢查 candidate ID，保留原本的過期任務重排與人工結果不自動放行 assertions。
- 人工保留／拒絕原本是無條件 PostgREST 更新，可能在模型已收錄後顯示拒絕成功。改為候選鎖與版本檢查的原子 RPC；已收錄時回 409，前端提示前往來源管理並重讀，不動既有 feed。補上真 PostgreSQL 兩種順序的鎖等待、rollback、版本與 alias 測試。
- Jev 認證錯誤或無效回應原本永久命中 failed receipt，修正 key 後也無法明確重試。新增 server-only 任務 retry key、已知終態失敗的新 generation 及 durable receipt binding；保留舊費用與回應，預算照常生效，背景重跑與 unknown 不解除原重試上限。
- Review 修正後本機 backend 1024 passed／142 skipped、前端 323 tests／production build 通過；最新 head PostgreSQL CI 結果由 PR 追蹤。

### 後續 review 修正

- 模型建議的分類與標籤原本原樣寫進新來源；開啟跳過人工覆核時，外部 agent 自創的分類（例如 `Technology` 對上既有 `科技`）會直接進公開目錄與推薦分類。新增 `source_review_known_category()`／`source_review_known_tags()`：分類必須已被某個來源或探測方向使用、標籤必須已被某個來源使用，否則捨棄。自動收錄與「覆核通過」都套用；人工「核准」時指定的分類不受限。沒有改為讓模型從清單中選擇，也沒有在 MCP 暴露分類清單（不在此 PR 範圍）。
- `request_due_source_reviews` 原本以 `request_source_review(cid,true)` 重新排入，連帶替每個排程任務產生 `paid_retry_key`，與「只有明確重試才有 retry key」的契約不符。`request_source_review` 新增 `p_paid_retry`（預設沿用 `p_retry`），排程傳 `false`；同一支未合併的 migration 內先 `DROP` 舊的兩參數版本，避免重載歧義。
- 結果快取 90 天後清空 `result` 但保留 identity，同輸入的明確重試會一直拿到 `receipt_cache_expired`。`reserve_ai_retry` 對「完成但 result 已清除」的 receipt 也建立新 generation；背景工作仍不靜默重新付費。候選頁提示改為說明重試會重新付費。
- 驗證：本機 PostgreSQL 16 執行 `test_source_review_postgres.py`、`test_ai_runtime_postgres.py` 共 51 passed；四個新測試在修正前皆失敗。PostgreSQL 17 交 CI。

## 階段四十三：每日文章容量歷史與平均成長率（PR #95，2026-10-13）

#64 的正文縮減與即時容量統計已由 PR #65 完成，但即時快照無法回答文章數與 DB 用量每天增加多少。本次補上獨立 `storage` queue 工作、每日持久化採樣與管理首頁歷史顯示。

- 任一既有 scheduler 啟用時，每小時檢查並保存 UTC 每天第一筆成功的 aggregate；交易 advisory lock 防止並行採樣／重試覆寫，同日已有紀錄不再掃描文章。保留最近 90 個 UTC 日，不補造停機期間的資料；沒有新增環境變數、不啟用正文縮減，全部 scheduler 關閉仍正常退出。
- `GET /api/admin/retention/history?days=30` 只讀已存紀錄，最多 90 天；兩筆採樣跨滿 24 小時才提供平均每日淨增量，按實際時間計算，保留負增量。後台顯示文章數、table／index／total／database bytes、採樣區間與最近 30 天表格；紀錄不足、沒有紀錄與載入失敗各自呈現，舊請求不得蓋掉重新整理的結果。
- 新表 RLS 零 policy、僅 service_role 存取，RPC 使用 INVOKER 與固定 search_path；新 migration 由 Supabase CLI 2.81.3 產生時間戳後移到既有 backend runner 目錄。既有 migration 不修改。
- 依使用者指示關閉 #68–#80，結案附註明確將正式部署驗收留在 #83；文件同步結案狀態。

### 驗證與部署界限

- PostgreSQL 17.10 的完整 backend：1188 tests 通過；新 SQL fixture 驗證每日去重、同日不重掃、90 天保存邊界、RLS／role grants、migration 重跑與兩個獨立連線的採樣競跑；最新 migration 的 schema reload 測試通過。
- Frontend：34 files、327 tests 通過，production build 成功。initial bundle 511.70 kB，超出既有 500 kB warning budget 11.70 kB，未修改預算；沒有 component style budget 警告。
- Chromium：以假的 Supabase／管理 session 與 API aggregate 走查 1280px／390px 的歷史表格、負增量與展開操作，無 JavaScript 錯誤；修正表格的 intrinsic width 撐大手機 grid，表格可水平捲動而整頁不溢出。這不表示已驗證正式認證或資料庫。
- 文件檢查與 `git diff --check` 通過；未部署正式 Supabase／Docker，正式跨日採樣與備份／dry-run 仍由 #83 追蹤。沒有修改既有 retention eligibility、刪文章 row、quota 預測或外部通知。
- Review 事件 hook 工具不可用，沒有建立替代輪詢排程。

### Review 過程中修掉的問題

- `storage` 已在 queue kinds 註冊，但舊 `worker_runs_kind_check` 仍只接受三種 scheduler，實際 INSERT 會被拒絕；best-effort recorder 吞掉錯誤，讓採樣的成功／失敗從 recent runs 消失。補上同支未合併 migration 的可重跑約束更新，保留原三種 kind、最新 master 的 source_review，並接受 storage，未知 kind 仍拒絕。真 PostgreSQL fixture 使用 service_role 驗證五種工作的 running → failed／succeeded 寫入與讀回；修正前會明確因 storage 的 CHECK violation 失敗。
- 整合已合併 PR #97：保留來源評審與 storage 的 timeout、loop、前端服務與型別，合併衝突已解；將本 PR 未合併的 migration 重命名為 `20261013115249_article_storage_history.sql`（由 CLI 產生），排在來源評審三支 migration 之後，避免後者重新設定 kind whitelist 時移除 storage。完整 migration chain 的 fixture 同時驗證 source_review 與 storage；本 PR 階段順延至四十三。

## 階段四十四：ChatGPT Web 來源評審 OAuth 與管理員授權（PR #101，#100，2026-10-14）

管理 MCP 原本只接受專用 X-API-Key，ChatGPT Web 新增連線介面無法提供自訂 header，選 OAuth／混合／無驗證皆不能直接接入。依使用者指示補窄權限 OAuth，沿用單管理員帳密＋Telegram 驗證，不更換既有服務 hosting 或共用 Supabase Auth 配置。

- OAuth discovery、public client DCR、S256 PKCE 與精確 callback／client／resource 綁定；public origin 只來自新 `SOURCE_REVIEW_OAUTH_BASE_URL`，同步 env 範本／compose api／gen_env。空白停用 OAuth，原專用機器 key 保留，拒絕混合憑證與普通 JWT。
- `/manage/mcp-authorize` 顯式同意／拒絕，登入回跳保留 opaque request；`/manage/mcp-connections` 顯示授權、期限、撤銷及歷史。前端檢查官方 ChatGPT callback、account switch／離頁在途回應、重複提交與清單 race；沒有把 key 或 OAuth token 放進前端設定。
- 五個 MCP 工具維持來源評審權限，`securitySchemes` 宣告來源評審與 offline_access。OAuth 不授權全域設定、人工覆寫或一般管理 REST；人工覆核開關沿用既有政策。
- 一次性 code、15 分鐘 access、30 天 grant、refresh 輪替與重放提交後撤銷；每次檢查目前管理員、Supabase session、帳號停用、resource／到期／撤銷。後台登出同步撤銷該登入 session grants，OTP session 自然到期不阻斷仍有效的 OAuth grant。
- 六張 OAuth 私有表保存憑證 hash／replay fencing 與持久 DCR 簽名金鑰，RLS 零 policy，撤銷所有 Data API roles（含 service_role），沿用 privileged DATABASE_URL。簽名金鑰須保留原值並隨資料庫備份；bearer 憑證仍只存 hash。新增可重跑 timestamp migration；本機 Supabase CLI 不可用，按既有 runner 命名規範建立，不改已合併 migration。
- nginx forwarding discovery，避免回傳 Angular HTML；no-referrer 與 X-Frame-Options DENY 保護同意頁。公開 DCR／authorize／token 有界 body／參數／限流與容量，有界清理保留必要的 replay digest。

### 驗證與界限

- 本機 backend（含 review 修復）1101 passed／183 skipped；OAuth HTTP 與官方 MCP SDK 的 key／OAuth、scope／metadata、錯誤與業務邊界測試通過。真 PostgreSQL 包含 code／refresh 競跑、重放撤銷、登出／同意競跑、角色／RLS、migration 重跑及 HTTP linking→工具→refresh→撤銷，交 CI PostgreSQL 17 驗證。
- 程式 commit `873bd46` 的 GitHub CI 全部成功：backend 1263 passed（含 PostgreSQL 17 的全部 SQL／角色／競跑與 HTTP linking fixture）、frontend 364 tests／build、docs 與兩個 Docker image build。PR workflow 未推送正式 image。
- 前端（含追加 review 修復）37 files／372 tests 通過，production build 通過；initial 511.81 kB／500 kB 保留既有 warning，不放寬預算。文件與 diff 檢查通過。普通沙箱執行緒喚醒限制以 repo 外 bounded selector runner 驗證，不更改產品 async 邏輯、不新增權限要求。
- 獨立 review 發現同意頁原本只接受 source:review，會拒絕正常 offline_access grant；改為 scope allowlist 並補測試。installed SDK 驗證 metadata、DCR、code／refresh request shape 相容。
- 真實 ChatGPT Web、本人帳密／Telegram、正式 Supabase、TLS／nginx／Docker 部署未驗收，交 #83。隔離 HTTP 測試的 browser JWT identity 與 MCP 業務資料使用假資料，不能冒稱已接上正式 Web。ChatGPT 客戶端自己的工具批准策略不由 OAuth 同意取代；MCP 不建立常駐 agent。
- 本批只提供官方 ChatGPT callbacks／public client／DCR，不實作任意 callback、CIMD URL 抓取、client_credentials 或一般用途 OAuth provider；其他 AI roadmap 範圍不變。Review 事件 hook 工具不可用，依使用者更新指示建立 PR #101 每小時檢查，持續至合併或關閉；無新進展時不通知。

### Review 過程中修掉的問題

- 接受 P1：公開 DCR 原先每次新增 client，匿名呼叫可耗盡 100 筆配額並阻斷合法連線至清理。改為 HMAC 簽名的公開 metadata，匿名註冊零 client 記錄，只有管理員同意才保存；待授權請求仍有 10 分鐘期限、容量上限與 IP 限流。
- 接受 P2：grant 清理後連帶移除閒置 client，會令 ChatGPT 快取的 client ID 無法重新授權。已同意 client 改為保留，token／grant 仍按原期限失效；原 client ID 相容。
- 新增 120 次匿名註冊後仍可同意／交換 token、閒置 61 天清理後同 ID 重新授權、簽名篡改與金鑰跨連線持久化、同意重放及最大 metadata 的 PostgreSQL 回歸測試。issued client ID 限 2,048 字元，避免索引大小限制；簽名 metadata 不加密且不包含 bearer 憑證。
- 接受追加 P2：前端比較完整 JWT 導致正常自動刷新被誤判為切換帳號，同意已消耗卻不回跳。改以穩定 user ID／auth session ID 與管理 token 隔離成功回應，舊 JWT 的延遲 401 不能清除新憑證；真帳號／登入／管理 session 切換仍拒收舊結果。
- 接受追加 P2：管理 token 過期／清除後，明確登出沒有撤銷 30 天 OAuth grant。改以已驗證 owner／Supabase session 撤銷該登入全部管理 sessions 與 grants，不依賴可選管理 token；沿用 consent 列鎖，其他登入與 owner 隔離，補空／已清理 token 的登出與同意競跑真 SQL 測試。
- 接受追加 P1：形狀正確的偽造 bearer 可在未認證前大量新建 DB 連線，佔滿共用 threadpool。加入進 DB 前每 IP 每分鐘 60 次驗證與每 process 4 個名額、獨立驗證執行緒池；超額立即 429／Retry-After，不排隊，取消請求仍待實際 worker 結束才釋放名額。補 IP 隔離、偽造 forwarded header、取消／過載及機器 key 不受驗證池阻塞的回歸。

## 階段四十五：清除重複來源並在收錄前以內容判斷鏡像與留言 feed（PR #99，2026-10-15）

正式 Supabase 用到 551 MB，超過 Free plan 的 500 MB，會被切成唯讀。唯讀查詢的結果是：跨 feed 的文章重複全部來自同站別名 feed（Ars Technica、TIME 各收了 `/feed`、`/feed/`、`/rss` 三個），同一 feed 內的重複全部來自留言 feed（truenas 一篇文章最多存成 70 列 `#comment-N`）。這幾個來源都在 2026-07-31～08-04 經由候選收錄進來，早於 10-08 加入的 URL 守門。另外 pub.dev 的套件發版通知占了 13,667 篇（33%）。

### 正式資料清理（直接在 Supabase 執行，不在 diff 內）

- 經使用者確認後，用單一 statement 封存 10 個 feed，並刪除它們的 18,435 篇文章：pub.dev、TIME 的 `/feed`、`/rss`（保留 `/feed/`）、Ars 的 `/feed/`、`/rss`（保留 `/feed`），以及 truenas、cyberinsider、iso20022、x402、gdpr.eu 的留言 feed。revisions 與 discoveries 透過 cascade 一起刪除。這些來源的訂閱、已讀、收藏都是 0。保留 feed 列當墓碑：直接刪除 feed 會讓 `discovery_candidates.feed_id` 變成 NULL，之後可能再被收錄。
- 對 `articles`、`article_revisions`、`article_discoveries` 跑 `VACUUM (FULL, ANALYZE)`。資料庫從 551 MB 降到 195 MB（articles 472 → 137 MB）。實際刪除的資料只有約 60 MB，**其餘約 290 MB 是 UPDATE 造成的 bloat**，所以空間仍會長回去。處理步驟寫進 [RUNBOOK](../RUNBOOK.md#資料庫接近-supabase-容量上限)。
- 對應的 `discovery_candidates` 仍是 `imported`，沒有改。

### 入口守門

- 新增 `items_look_like_comments()` 與 `find_mirror_source()`（`services/source_identity.py`），以及 service-only RPC `find_mirror_sources`（migration `20261015040607_source_mirror_gate.sql`）。鏡像判斷看新 feed 項目的 canonical URL 和既有來源文章的**雙向**重疊（各 80%），分類 feed 才不會被當成主 feed 的鏡像；不以 host 合併。設計與套用範圍見 [SOURCE_MODEL.md](../SOURCE_MODEL.md#收錄前的來源身分檢查)。
- `/discover/import`、`/me/import/opml`、`/admin/feeds/from-url` 原本完全沒有留言 feed 或別名檢查。現在建立來源前都會檢查：留言 feed 拒絕；鏡像來源在使用者路徑改為訂閱既有來源，在管理 API 回 409。前端沿用回傳 feed 的 id 標記訂閱，不需要修改。
- 候選收錄與管理 JSON 匯入不抓取，因此在排程抓取存入文章前檢查（直到來源存了 5 篇），命中就封存並記錄 `last_failure_reason`。已經有人訂閱的來源不封存。
- 查詢失敗時放行並記 warning，避免 worker 早於 migration 啟動時排程中斷。

### 沒做的事

- 沒有加入以標題判斷留言 feed（例如「Comments Feed」）：`is_comment_feed()` 的既有決策是不靠標題關鍵字；gdpr.eu 那種 0 篇文章的來源不會產生資料。
- 沒有做 `TODO.md` 的「重複來源管理畫面」與後台的批次清除功能；這次清理直接在資料庫執行。
- pub.dev 這類「不是文章」的來源沒有自動判斷規則，仍靠收錄評審。
- 沒有處理 UPDATE 造成的 bloat 本身（例如調整 autovacuum 或減少不必要的文章 UPDATE）；先用容量歷史觀察成長速度。

### 驗證

- 本機 PostgreSQL 16 的完整 backend：1205 passed、0 skipped。新增的真 PostgreSQL fixture 驗證鏡像、fragment 正規化、分類 feed 子集不命中、封存與 private 來源排除，以及 anon／authenticated 無法執行；單元測試涵蓋門檻、fail-open、首次抓取封存、已訂閱不封存，以及三條匯入路徑。PostgreSQL 17 交給 CI。
- 用正式資料唯讀驗證：拿每個啟用中來源最新 50 篇比對其他來源，清理後沒有任何重疊，現有來源不會被誤判。
- 未部署；正式環境套用 migration 後的實際攔截，要等下一次有人匯入別名或留言 feed 才看得到。

### Review 過程中修掉的問題

- **並行競跑**：同一批收錄的別名（正式資料裡 Ars 三個別名在同一秒建立）會在同一輪 `refresh_due()` 並行抓取，兩邊都在對方寫入前完成檢查而一起放行。改為檢查與寫入文章共用一把 process 內的 `asyncio.Lock`；新增的測試在拿掉鎖時會失敗。沒有改成資料庫鎖：文章寫入是多次 PostgREST 呼叫，無法放進同一個交易；跨 process 的情況寫進 SOURCE_MODEL 的限制。
- **門檻太寬**：兩個方向都以新 feed 的樣本數當分母，60% 門檻下，占主 feed 六成以上的分類 feed 會被對應到主 feed；反過來，匯入主 feed 時也可能被對應到既有的分類 feed，使用者會漏掉其他分類的文章。門檻提高到 80%；真鏡像在兩邊都正常抓取時接近 100%。
- **「最新文章」的定義**：原本用 `published_at DESC NULLS LAST`，最近沒有日期的文章會排在有舊日期的文章後面，內容相同的新別名因此被放行。改用專案既有的 `timeline_at` 排序與索引，並補真 PostgreSQL 測試。
- **證據不足就永遠不再檢查**：第一次抓取時項目少於門檻的來源會正常寫入並設定 `last_fetched_at`，之後就不再檢查。改為來源存滿 5 篇之前，每次排程抓取都重新檢查。

### 討論後不修

- **先訂閱就略過檢查**：候選收錄或 JSON 匯入建立的來源，若在第一次排程抓取前就被使用者訂閱，會略過檢查。新來源一建立就排定立即抓取，這段時間最多一個 tick（預設 5 分鐘）。要涵蓋這種情況，得在封存時把訂閱搬到鏡像來源，而這會批次改動使用者資料，代價和它防止的情況不成比例。
- 修正後本機 PostgreSQL 16 完整 backend：1208 passed、0 skipped。

### 第二輪 review

- **解除封存後立刻被重新封存**：被檢查擋下的來源沒有任何文章，原本「存了 5 篇前都再檢查」的條件會讓管理者解除封存後的下一次抓取又把它封存，SOURCE_MODEL 寫的復原流程實際不能用。改為新增 `feeds.admitted_at`：存滿 5 篇時寫入；管理者解除 `Excluded before admission` 這類封存時也寫入，視為人工覆核。migration 把已抓取過的既有來源回填為已收錄；worker 先於 migration 啟動時沿用原本行為，不寫不存在的欄位。
- **同一份 OPML 裡的別名**：兩個新網址都只建立 metadata、還沒有文章，目錄比對看不出相同，兩個都會被建立並訂閱，之後又因為有訂閱而略過排程檢查。匯入過程改為保留已處理 outline 的項目並互相比對，只訂閱第一個。
- **排程檢查沒有套用 URL 規則**：管理 JSON 匯入只建 metadata，完全依賴排程檢查；項目連結不是 `#comment-N` 的明確留言端點（`/comments/feed`、`?withcomments=1`）原本會被收錄。排程檢查改為先套 `is_comment_feed()`。
- **不修：既有來源的寫入也納入鎖**：新別名與既有來源同一輪到期時，新別名可能看不到既有來源本輪才抓到的項目。但鎖只保證互斥、不保證先後，新別名仍可能先拿到鎖，所以納入鎖解決不了這個問題，反而會讓整個 worker 的文章寫入全部序列化。這個落差與既有來源抓取間隔造成的落差相同，由 80% 門檻吸收。
- 修正後本機 PostgreSQL 16 完整 backend：1215 passed、0 skipped。

### 第三輪 review

- **小視窗 feed 會被提早標成已收錄**：檢查看的是這次抓到的項目，`admitted_at` 卻依累積存了幾篇來寫入。永遠只顯示最新 3 篇的別名，每次都因樣本不足無法判斷，累積到 5 篇後卻被標成已收錄，之後再也不檢查。改為只有某次抓取本身有 5 個以上項目（檢查真的判斷過）才寫入；更新測試，修正前會失敗。
- **不修：兩位使用者同時匯入同一站的不同別名**：需要兩個請求落在同一次外部抓取的幾秒內，屬於 AGENTS.md「Code Review 原則」列出的極端 timing；要涵蓋得把抓取後的檢查、建立、寫入、訂閱全部序列化。發生時只多一個重複來源，可用 RUNBOOK 清理。

### 協作規範

- PR #101 在 `AGENTS.md`「分支與 PR」加入的每小時 PR 檢查，是使用者給 Codex 的指示（Codex 沒有事件 hook）。依使用者要求標註為「僅 Codex 適用」；Claude Code 仍以事件 hook 訂閱為準。

### 與 master 整合

- 合併 PR #101 後，它的 `20261014010000_source_review_oauth.sql` 排在本 PR 原本的 migration 之後。比照階段四十三的作法，把本 PR 尚未合併的 migration 改名為 `20261015040607_source_mirror_gate.sql`，讓它排在所有已合併的 migration 之後，結尾的 schema reload 仍是最後一支。兩支 migration 動的是不同的表，沒有相依關係。PR #101 的條目佔用了階段四十四，本條目順延為階段四十五。

## 階段四十六：候選評審改為批次讀取，避免後台驗證連線超額（PR #102，2026-10-15）

候選頁原本在載入清單後，為每筆候選立即發出一次評審讀取；預設 20 筆就會同時進行 20 次管理驗證，各自建立 PostgreSQL 連線。正式 Supavisor 日誌在 2026-10-15 09:34:03 與 09:34:39 UTC 各記錄六次 `EMAXCONNSESSION`，session pool 上限為 15。每個失敗請求各自提示，而通知最多顯示三則，因此進頁時反覆看到三則「後台驗證服務暫時無法使用」。離線以原始前端類別重現了 20 個並行評審讀取與三則可見通知。

- 新增管理批次摘要 API，每次接受 1–50 個候選 UUID，以 PostgREST 關聯查詢各取最新一筆；沿用既有管理認證與摘要欄位過濾，不取得全域前 100 筆後再篩選，也不替每筆候選另查人工覆寫狀態。
- 前端改為清單一次、當頁評審一次；預設單頁從 21 個 HTTP 請求降為兩個。重載取消舊批次，並保留人工操作與舊回應的版本圍欄；批次失敗明確標示相關列為讀取失敗。
- 相同內容與等級的通知在顯示期間去重，螢幕閱讀器也只宣告一次；不延長通知停留時間，關閉或到期後可以再次提示。
- 不調高正式連線池、不修改全域 `DATABASE_URL`、不快取或略過管理認證；不新增 migration 或環境變數。全域 URL 仍供 migration 的跨交易 session advisory lock 使用。

### 驗證與部署界限

- 後端全套 1134 passed、186 skipped：本機未設定 `DRIFTREAD_TEST_DATABASE_URL`，真 PostgreSQL 測試交 CI。沙箱跨執行緒喚醒問題以 repo 外 selector bounded polling runner 完成測試，未改產品程式。批次 API 測試涵蓋管理認證只執行一次、1–50 個 UUID、真正 PostgREST client 產生的單次嵌入請求與摘要敏感欄位過濾；MockTransport 只驗證請求／回應契約，不冒稱已驗證真 PostgREST 執行。
- 前端 38 個測試檔、384 tests 通過，production build 通過；initial bundle 511.81 kB／500 kB 保留既有 warning。回歸測試涵蓋 20／50 筆僅一次批次、空頁、缺評審、失敗後恢復、換頁／操作取消舊回應，以及通知去重與關閉／到期後重新提示。獨立 review、文件檢查與 `git diff --check` 通過。
- 正式 Supabase 唯讀查詢確認關聯與 service_role 讀取權限齊全，並以等價 SQL 取得 20 個候選各自最新的評審。尚未部署或走查真實登入、PostgREST HTTP 與瀏覽器；部署時先升級 API，再升級 frontend。

## 階段四十七：OAuth 授權接受附加參數，修復 ChatGPT 連線中斷（PR #103，2026-10-15）

使用者已能完成 ChatGPT OAuth discovery，但進入 Driftread 授權時收到 `invalid_request`／`Unsupported request parameters`。授權端點的固定白名單會在驗證前拒絕任何額外參數；以帶附加提示的標準授權請求可重現，違反 RFC 6749 §3.1 對不識別參數應忽略的規定。使用者實際請求的附加參數名稱尚未取得，不能宣稱已重播正式瀏覽器請求。

- 授權端點忽略不識別的參數，仍精確驗證 client、官方 callback、resource、scope 與 S256 PKCE；提示不授權、不作為登入憑證、不反射至 callback、不額外抓取 URL。其他端點的輸入契約不變。
- 在解析前限制原始 query 為 8,192 bytes，保留最多 20 欄位及任何重複參數拒絕；不藉相容性修復開放無界輸入。
- 回歸測試涵蓋附加提示下錯誤的已知參數仍遭拒絕、重複附加鍵／過長 query／超量欄位；真 PostgreSQL 同意與 token 交換、HTTP linking→MCP→refresh→撤銷增加附加參數，驗證 resource／scope 與 callback 不被改寫。
- 不新增環境變數、migration 或 Supabase 設定；不修改正式部署。正式 ChatGPT Web 再次授權驗收仍由 #83 追蹤。

### 驗證與部署界限

- 本機 backend 全套 1133 passed／187 skipped；未設定本機 PostgreSQL，真 SQL 的附加參數與完整 HTTP linking 回歸交 CI PostgreSQL 17 驗證。修復前以同樣的標準授權欄位加一個 `audience` 提示，可重現相同錯誤。
- OAuth 目標測試 53 passed／36 skipped，獨立 review、文件檢查與 `git diff --check` 通過。沿用 repo 外 bounded selector runner 處理沙箱執行緒喚醒限制，不修改產品 async 行為。
- 未修改 frontend，不需要新增部署設定；正式環境需更新 API image 後，從 ChatGPT 重新開始授權。尚未代替使用者驗證正式瀏覽器／Telegram 流程。
- Review 事件 hook 工具不可用，依使用者與 AGENTS.md 的指示建立 PR #103 每小時檢查，直到合併或關閉；無新進展時不通知。

## 階段四十八：批次來源評審、待複審與可調連線有效期限（PR #104，2026-10-16）

首次 ChatGPT MCP 評審可用，但「查看任務」缺少唯讀入口、領取與提交只能逐筆；候選頁也無法集中處理等待人工覆核的結果。新增完整批次流程與待複審視圖，並依使用者補充在來源發現時提前排除留言 feed，減少無效抓取與評審成本。

- 管理 MCP 從五個擴為九個工具：唯讀候選／最新結果清單、批次申請、批次領取與批次提交。清單最多 50 筆，批次申請／提交 1–50 筆，領取預設 3、最多 5 筆；各筆保留獨立租約、快照與原有冪等政策。
- 新管理批次 REST 每批驗證一次；回報每筆成功或安全錯誤，部分失敗不回滾已成功項目。前端提供當頁全選、AI 申請／明確重試、人工批次覆核，保留失敗項目選取並阻擋舊回應覆蓋。既有人工作業核准／保留／拒絕限制同時兩個請求，避免再次耗盡管理驗證連線。
- 「待複審」依各候選最新 `awaiting_human` 評審在 SQL 端先過濾，再計數與分頁。候選仍用既有 status，不搬動歷史資料；覆核在候選鎖內驗證最新任務、結果、版本及狀態，防止過時選取收錄舊結果。
- alternate、直接 URL 與 redirect 發現路徑排除 `comments/feed/` 等明確留言端點；不占候選數，也不把政策排除當暫時錯誤重試。保留既有候選寫入／評審申請防線，不更動已收錄來源的泛用抓取政策。
- 獨立 subagent 實測正式政策與錯誤，未領取或修改正式任務。依其發現補上穩定 MCP 業務錯誤碼、工具操作規則、移除領取租約後額外候選 GET，並讓 ready 清單包含尚可重領的過期租約且排除舊政策／版本／耗盡任務。
- MCP 連線頁新增逐條編輯到期時間與永久有效。新 grant 仍預設 30 天；只有明確 null 才永久，access 仍最多 15 分鐘。修改時同步未使用 refresh 的期限，避免延長 grant 後連線仍被舊 token 期限中斷。永久授權仍可撤銷，並保留 owner、原 Supabase session、登出與 replay 檢查；過期／撤銷不復活。新增 `20261016050000_review_oauth_expiry.sql`，調整 grant／refresh nullable，保留 access 必須有期限的約束與既有私有表權限。
- Review 發現批次重試只傳候選 ID，可能取消 worker 已建立的新任務。新增 `20261016050100_review_retry_fencing.sql`，單筆與批次明確重試依選定 review ID，在政策→候選→任務鎖內驗證最新終態，衝突回 409，不取消新租約或多建付費重試 key。
- 新 migration `20261016033310_review_candidate_listing.sql` 加入索引與 service_role-only RPC／較嚴格覆核檢查；不新增環境變數、不變更權限範圍、不強制 MCP 付費重試。永久授權的回滾需先處理 null 歷史或停用 OAuth，詳見 RUNBOOK。既有有效分類／標籤詞彙查詢留為 P3 後續改善，未知建議仍依原政策捨棄。

### 驗證與部署界限

- 本機 PostgreSQL 17 跑完整 backend：1413 passed、0 skipped；frontend 38 files／439 tests 通過，production build 通過（既有 initial bundle warning：511.82 kB／500 kB）。文件檢查與 git diff --check 通過。測試需開啟本機 socket 執行權限；未修改產品 async 行為。
- 正式 MCP 舊版唯讀測試成功；新工具以官方 SDK、本機隔離 PostgreSQL 17 與單元測試驗證。真實 ChatGPT／瀏覽器、正式 Supabase／PostgREST、Telegram 與正式部署尚未驗收。
- 先更新 API 套用 migration，healthy 後更新 frontend／worker，再刷新 ChatGPT 工具列表；不直接部署或合併 master。
- GitHub review 事件 hook 工具不可用；依 AGENTS.md 既有 Codex 規範建立 PR #104 每小時追蹤，合併或關閉後停止，無新進展不通知。

## 階段四十九：來源管道診斷、AI 人工決策與近期收錄（PR #107、#105，2026-10-16）

#106 的零文章、stale 與 provider 設定失敗屬於不同問題。本次先用正式唯讀 SQL 核對：214 個來源的文章快取與實際關聯數全部一致，零文章已從較早快照的 100 個降至 40 個，其中 36 個封存、3 個啟用且歷史原因不明、1 個啟用且抓取失敗但錯誤文字空白；不能把封存與准入排除當成新抓取故障。時間點、至少十個來源證據及可重跑的唯讀 SQL 見 [調查紀錄](../ISSUE_106.md)。

- 一般申請原本會沿用 stale／failed 任務，造成 MCP「申請成功」但未重新入列。現在在既有政策→候選→任務鎖內重建 stale／舊政策未完成任務，並允許舊 Jev 缺金鑰失敗轉交目前的 external_agent；以 `request_action` 區分新建、重排與沿用。保留舊任務、人工決定、租約隔離及 receipt，不建立普通恢復的 paid retry key；其他失敗與付費結果未知不自動重買。管理頁提供安全重新申請，`review_policy.queue` 以各 pending 候選最新任務提供積壓／缺金鑰訊號，沒有新增通知外送。
- `last_fetch_result` 記錄嘗試中、逾時、HTTP／解析錯誤、空 feed、缺網址、准入排除、寫入失敗與文章變化，含解析／批內重複／新增／總數。原始外連與 DB 例外不進新診斷；後台區分歷史原因未知及等待抓取，顯示下次時間。保存／計數失敗會退避，不接受未知精確計數為 0、不保存未完成抓取的新 validator。零文章排程與管理單筆更新重新下載 body；管理更新成功時重算文章快取，未對正式資料執行修復。
- 完整符合 WordPress 預設起始文章的樣本不滿足有效內容門檻，SQL 提交時再次確認實際證據，沒有提示的舊快照也適用；只剩示範內容時暫緩，不封鎖 host，保留人工核准。同標題真實文章與僅有摘要來源不一概當成垃圾。
- 新 migration `20261016122206_source_diagnostics_recovery.sql` 可重跑；新增函式為 INVOKER 且僅 service_role 可執行。先停舊 worker，由 API 套 migration、healthy 後更新 worker／frontend，再刷新 MCP 說明；不新增環境變數或 Dashboard 設定。

### 驗證與尚待驗收

- 本機 PostgreSQL 17 完整後端 1433 passed、0 skipped；前端 38 files／441 tests 通過，production build 通過（既有 initial bundle warning：511.82 kB／500 kB），文件一致性與 `git diff --check` 通過。新增 SQL 測試包含 migration 重跑、角色權限、並行重排、政策升版、人工優先、跨引擎恢復、預設內容與候選→評審→准入→刷新→真實文章入庫→公開詳情的整合流程；第三方 HTTP 回應使用替身，資料庫操作經測試轉接器執行真實 SQL。
- 正式 Supabase 僅執行唯讀查核，未更新 schema／來源／評審／receipt，也未觸發 Jev。正式網站網域未列入環境網路政策，正式 PostgREST／瀏覽器、三個歷史原因不明來源的重新抓取、Docker 部署及 ChatGPT 新版工具刷新均未驗證。#106 保持開啟追蹤；不批次刪除或合併歷史別名、不還原較早 100 個來源的歷史原因。
- GitHub review 事件 hook 工具不可用；建立 PR 後檢查現有 review，並依既有 Codex 專案規範設定每小時追蹤，合併或關閉後停止，無新進展不通知。

### PR #105：AI 人工決策與近期收錄

舊頁面把 AI 已完成評審的候選同時放上「核准／拒絕」與「覆核通過／不通過」，混淆是否認同 AI 與最後收錄來源兩件事。評審結果也混在來源小字中，不易看出 MCP 已經做了什麼。改以 AI 建議為卡片主體，再由人工同意或拒絕該判定，清楚顯示即將發生的處置。

- MCP／Jev、AI 收錄／不收錄／暫緩建議、理由、評分與時間分層呈現，理由完整保留、已知代碼中文化、未知代碼保留原文；以文字加色條辨識，不只靠顏色。設定區收合，僅供無 AI 決策／已保留來源的手動操作。
- 有效 AI 結果只顯示「同意決策／拒絕決策」。AI 建議不收錄時，同意會拒收、拒絕會改為收錄，寫入前確認實際後果。AI abstain 的不同意需明選人工收錄或不收錄，不能把拒絕 AI 一律當拒收來源。批次逐筆依各自 AI 結果計算，混合建議不硬套同一個 final decision。
- 新增管理單筆／批次 judgment API 與 `source_reviews.human_review`；AI `result` 不變，另存人工同意／不同意、原 AI 判定、最終處置與時間。新 SQL 在候選／評審鎖內驗證最新任務、候選版本、有效結果與人工覆寫；原 resolve 保留相容並推導同一人工紀錄，MCP 不取得人工決策權限。
- 待複審視圖涵蓋最新且版本一致、尚無人工決策的 AI 拒收與暫緩；不把 result=null 的服務錯誤混為 AI 判定。AI 建議收錄但被政策暫緩時，UI／SQL 均不允許直接同意收錄。失效或在途結果禁止重複手動繞過，失敗／暫緩且無 AI 決策保留人工備援；已保留節點仍可透過獨立「調整人工決定」改為收錄。
- 新 migration `20261016090000_review_human_judgment.sql` 僅擴充既有表與 service_role-only RPC，不修改已合併 migration，不新增環境變數，不回填歷史人工意圖、不重新評審或改動正式候選。
- 候選頁新增「近期收錄」獨立區塊與頁首跳轉，顯示最新 10 個目錄來源、時間、AI 自動／人工同意或推翻 AI／人工直接／排程收錄方式與引擎；可收合、單獨重載，成功收錄後只刷新一次。錯誤保留上次清單，不影響候選操作。
- 新 migration `20261016140000_recent_admissions.sql` 在候選真正新增 feed 的同一交易保存 service-only 首次收錄證據；重新發現／連結既有來源不覆寫，評審清理不丟失方式。管理唯讀清單最多 50 筆，以 `feeds.created_at` 表示進入目錄時間，不混用來源抓取檢查的 `feeds.admitted_at`。歷史及 JSON／URL／OPML 等其他匯入未記錄方式，標示「歷史／其他管道（未記錄）」，不以目前政策推測。

### 驗證與部署界限

- 整合主分支來源診斷後，本機 PostgreSQL 17 完整 backend：1519 passed、0 skipped；frontend 39 files／480 tests 通過，production build 通過（既有 initial bundle warning：511.85 kB／500 kB，元件樣式預算通過）。文件檢查與 git diff --check 通過。
- 實際 Chromium／Playwright 以本機假資料驗證桌機 1440px、手機 390px 與深／淺主題，無水平溢位或頁面錯誤；驗證拒絕 AI 拒收會提議收錄、取消不送寫入、abstain 明選與混合批次不帶硬編碼最終處置；近期收錄六種標記、頁內跳轉、收合不重查、讀取失敗保留舊清單與單獨重新整理均通過。模擬 409 走錯誤恢復，未對正式環境寫入，不能當作正式登入／API 已部署驗收。
- 獨立 subagent 檢查決策語義、批次、鎖、權限與回歸測試，未發現新增阻擋問題。部署先更新 API 套用 migration，再更新 frontend；來源評審 MCP 九個工具與權限範圍保持不變。
- GitHub review事件hook工具不可用；依AGENTS.md既有規範建立PR #105每小時追蹤，合併或關閉後停止，無新進展不通知。

## 階段五十：小批次 MCP 驗收與文章計數交易修復（PR #108，2026-10-17）

使用者要求對 #106 實際處理少量來源後確認。本次正式 MCP 僅提交三筆（收錄／拒收留言／暫緩各一），新收錄來源由 worker 成功入庫 10 篇且計數一致；兩筆舊 Jev 缺金鑰失敗普通申請成功轉 external_agent 並進入 ready，積壓 186→184，未建立 paid retry key。具體來源、時間點與界限見 [調查紀錄](../ISSUE_106.md)。

- 正式查核發現 Notebookcheck News、NBC Sports 各少算一篇，兩者皆為 ingest_failed。只重算這兩筆衍生計數，不清除失敗、不改文章或訂閱；22:01（UTC+8）全目錄 442 個來源的快取與實際合計皆為 40,510，逐來源落差 0。
- 本機以舊 SQL 重現成功入庫後快取 0／實際 1。計數原本在 Python 完成整輪最後才寫回；分批提交後的失敗留下已入庫文章與舊計數。新 migration `20261017135504_atomic_feed_article_counts.sql` 在每批入庫交易內，以來源列鎖重算計數，保留原版本／provenance 原子性；Python 不再回寫先前讀取的 COUNT。鎖只涵蓋有限 SQL 批次，不跨外連、抽取或語言判定。
- 新 service_role-only／INVOKER 重算 RPC 供刷新（含 304）與 discover/import 修復歷史落差；未知計數禁止當 0。上輪入庫失敗時，已有文章也無條件下載，以免 validator 掩蓋未完成入庫。診斷與安全日誌記錄固定失敗階段，不保存原始例外。唯讀 audit 腳本另列所有非零／零計數落差及零文章來源診斷。
- 本機 PostgreSQL 18.4 完整 backend：1531 passed、0 skipped；新增真 SQL 回歸覆蓋部分批次失敗、metadata 失敗後恢復、鎖等待、重算、重複入庫不膨脹、rollback、權限與 migration 重跑。原版／修正版對照分別為 0／1 與 1／1。未修改 frontend；文件檢查與 git diff --check 通過。
- 未部署新 migration／API／worker，不直接合併 master。先停舊 worker，由 API 套 migration 並 healthy 後啟動同版 worker。舊正式 ingest_failed 無階段，尚無證據能定位每次底層例外；不把本機注入例外當作正式根因。其餘 184 筆缺金鑰任務、歷史留言／別名、零文章逐筆分類、正式網站與 API／瀏覽器驗收仍由 #106 追蹤。

- GitHub review 事件 hook 工具不可用；依 AGENTS.md 的既有 Codex 規範設定 PR #108 每小時追蹤，合併或關閉後停止，無新進展不通知。
