-- Admin accounts besides the MANAGE_OWNER_USER_ID bootstrap owner, who is always
-- an admin. Entering the console also needs the account's own two-step
-- verification (Supabase TOTP, aal2), which replaces the Telegram OTP; see
-- services/manage_auth.py. Read only over the direct DATABASE_URL connection,
-- never through the Data API.
CREATE TABLE IF NOT EXISTS driftread.admin_users (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE driftread.admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON driftread.admin_users FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
