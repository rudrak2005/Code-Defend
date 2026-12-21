-- CodeDefend Row-Level Security (RLS) Policies for Supabase PostgreSQL
-- Apply after Drizzle migrations via Supabase SQL Editor or migration runner.

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.defense_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fsrs_concept_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;

-- 1. users: users can read and update only their own profile
DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own"
  ON public.users
  FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own"
  ON public.users
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. organizations: readable only by members of that organization
DROP POLICY IF EXISTS "organizations_select_member" ON public.organizations;
CREATE POLICY "organizations_select_member"
  ON public.organizations
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.org_members
      WHERE public.org_members.org_id = organizations.id
        AND public.org_members.user_id = auth.uid()
    )
  );

-- 3. org_members: users can read their own memberships or orgs they own
DROP POLICY IF EXISTS "org_members_select_own_or_owner" ON public.org_members;
CREATE POLICY "org_members_select_own_or_owner"
  ON public.org_members
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.org_members AS om
      WHERE om.org_id = org_members.org_id
        AND om.user_id = auth.uid()
        AND om.role = 'owner'
    )
  );

-- 4. defense_sessions: users can read own sessions OR public badges; write own only
DROP POLICY IF EXISTS "defense_sessions_select_own_or_public" ON public.defense_sessions;
CREATE POLICY "defense_sessions_select_own_or_public"
  ON public.defense_sessions
  FOR SELECT
  USING (auth.uid() = user_id OR is_public_badge = true);

DROP POLICY IF EXISTS "defense_sessions_insert_own" ON public.defense_sessions;
CREATE POLICY "defense_sessions_insert_own"
  ON public.defense_sessions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "defense_sessions_update_own" ON public.defense_sessions;
CREATE POLICY "defense_sessions_update_own"
  ON public.defense_sessions
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "defense_sessions_delete_own" ON public.defense_sessions;
CREATE POLICY "defense_sessions_delete_own"
  ON public.defense_sessions
  FOR DELETE
  USING (auth.uid() = user_id);

-- 5. fsrs_concept_cards: users can manage only their own spaced-repetition cards
DROP POLICY IF EXISTS "fsrs_concept_cards_all_own" ON public.fsrs_concept_cards;
CREATE POLICY "fsrs_concept_cards_all_own"
  ON public.fsrs_concept_cards
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. security_audit_logs: users can read only their own audit events
DROP POLICY IF EXISTS "security_audit_logs_select_own" ON public.security_audit_logs;
CREATE POLICY "security_audit_logs_select_own"
  ON public.security_audit_logs
  FOR SELECT
  USING (auth.uid() = actor_id);

-- 7. webhook_deliveries: server/service-role only (no public/authenticated policies)
