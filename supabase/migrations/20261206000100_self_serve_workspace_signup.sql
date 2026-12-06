-- Self-serve workspace sign-up.
--
-- Anyone can create a workspace from /signup: no request, no approval, no
-- invitation link. What stops abuse is payment, not review. A self-serve
-- workspace starts with billing_status 'suspended' and no trial, so
-- workspace_subscription_access_v1 refuses every feature until Stripe reports
-- an active subscription through workspace-subscription-webhook. Billing itself
-- stays reachable (billingRecovery), which is how the owner pays.
--
-- The Auth user is created by the workspace-self-signup edge function with the
-- admin API (public Auth sign-up stays disabled in config.toml), and then bound
-- here, in one transaction, to a new workspace as its active owner.
BEGIN;

-- Counting table for the per-address daily ceiling. Holds a salted hash of the
-- caller's address, never the address itself.
CREATE TABLE IF NOT EXISTS public.workspace_signup_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_ip_hash TEXT NOT NULL CHECK (char_length(source_ip_hash) BETWEEN 1 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workspace_signup_attempts_bucket_idx
  ON public.workspace_signup_attempts (source_ip_hash, created_at DESC);
ALTER TABLE public.workspace_signup_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.workspace_signup_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.workspace_signup_attempts TO service_role;
COMMENT ON TABLE public.workspace_signup_attempts IS
  'Service-only rate-limit ledger for self-serve workspace sign-up. Salted address hashes only.';

-- Count and record under one per-bucket lock, so simultaneous callers cannot
-- all read the same under-ceiling count.
CREATE OR REPLACE FUNCTION public.claim_workspace_signup_slot_v1(
  p_source_ip_hash TEXT,
  p_daily_ceiling INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  recent_count INTEGER;
BEGIN
  IF NULLIF(btrim(p_source_ip_hash), '') IS NULL
    OR p_daily_ceiling IS NULL
    OR p_daily_ceiling < 1
  THEN
    RAISE EXCEPTION 'invalid sign-up rate limit fields' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('workspace_signup:' || p_source_ip_hash, 0));

  SELECT count(*)
  INTO recent_count
  FROM public.workspace_signup_attempts AS attempt
  WHERE attempt.source_ip_hash = p_source_ip_hash
    AND attempt.created_at > now() - interval '1 day';

  IF recent_count >= p_daily_ceiling THEN
    RETURN 'rate_limited';
  END IF;

  INSERT INTO public.workspace_signup_attempts (source_ip_hash) VALUES (p_source_ip_hash);

  -- Old rows are only ever counted for a day; trim them as we go.
  DELETE FROM public.workspace_signup_attempts
  WHERE created_at < now() - interval '7 days';

  RETURN 'claimed';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_workspace_signup_slot_v1(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_workspace_signup_slot_v1(TEXT, INTEGER) TO service_role;

-- Bind a freshly created Auth user to a new workspace as its active owner.
--
-- Refuses when the address already has any live membership or pending invite:
-- with no email confirmation, letting a stranger register an invited address
-- would hand them that invitation (account-context discovers invites by email).
CREATE OR REPLACE FUNCTION public.create_self_serve_workspace_v1(
  p_user_id UUID,
  p_full_name TEXT,
  p_workspace_name TEXT,
  p_workspace_slug TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  auth_email TEXT;
  auth_created_at TIMESTAMPTZ;
  normalized_full_name TEXT := NULLIF(btrim(p_full_name), '');
  normalized_workspace_name TEXT := NULLIF(btrim(p_workspace_name), '');
  normalized_workspace_slug TEXT := lower(btrim(p_workspace_slug));
  standard_price_cents INTEGER;
  workspace public.workspaces%ROWTYPE;
  membership public.workspace_memberships%ROWTYPE;
BEGIN
  IF p_user_id IS NULL
    OR normalized_full_name IS NULL
    OR char_length(normalized_full_name) > 120
    OR normalized_workspace_name IS NULL
    OR char_length(normalized_workspace_name) > 120
    OR normalized_workspace_slug IS NULL
    OR normalized_workspace_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  THEN
    RAISE EXCEPTION 'invalid self-serve sign-up fields' USING ERRCODE = '22023';
  END IF;

  SELECT lower(btrim(auth_user.email)), auth_user.created_at
  INTO auth_email, auth_created_at
  FROM auth.users AS auth_user
  WHERE auth_user.id = p_user_id
    AND NULLIF(btrim(auth_user.email), '') IS NOT NULL;

  -- Only an identity created moments ago by the sign-up function. An older
  -- account is never adopted into a new workspace from here.
  IF NOT FOUND
    OR auth_created_at < now() - interval '10 minutes'
    OR auth_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    OR char_length(auth_email) > 254
  THEN
    RAISE EXCEPTION 'self-serve sign-up identity is invalid' USING ERRCODE = '42501';
  END IF;

  IF public.is_platform_admin_email(auth_email) THEN
    RAISE EXCEPTION 'platform administrators cannot sign up here' USING ERRCODE = '42501';
  END IF;

  -- Same serialization begin_workspace_invite uses for this address.
  PERFORM 1
  FROM public.workspace_memberships AS existing_membership
  WHERE existing_membership.email_normalized = auth_email
  ORDER BY existing_membership.id
  FOR UPDATE;

  IF EXISTS (
    SELECT 1
    FROM public.workspace_memberships AS existing_membership
    WHERE (existing_membership.email_normalized = auth_email OR existing_membership.user_id = p_user_id)
      AND existing_membership.status IN ('provisioning', 'invited', 'active', 'suspended')
  ) OR EXISTS (
    SELECT 1
    FROM public.workspace_invite_delivery_claims AS delivery_claim
    JOIN public.workspace_memberships AS claimed_membership
      ON claimed_membership.id = delivery_claim.membership_id
    WHERE claimed_membership.email_normalized = auth_email
  ) THEN
    RAISE EXCEPTION 'workspace account already exists' USING ERRCODE = '23505';
  END IF;

  SELECT plan.base_price_cents
  INTO standard_price_cents
  FROM public.billing_plans AS plan
  WHERE plan.plan_key = 'standard';

  INSERT INTO public.workspaces (name, slug, status, is_default, created_by)
  VALUES (normalized_workspace_name, normalized_workspace_slug, 'active', false, p_user_id)
  RETURNING * INTO workspace;

  INSERT INTO public.workspace_memberships (
    workspace_id,
    user_id,
    email_normalized,
    full_name,
    role,
    status,
    invite_expires_at,
    invited_by,
    accepted_at,
    accepted_by
  )
  VALUES (
    workspace.id,
    p_user_id,
    auth_email,
    normalized_full_name,
    'owner',
    'active',
    NULL,
    p_user_id,
    now(),
    p_user_id
  )
  RETURNING * INTO membership;

  -- No trial: access opens when Stripe confirms the first payment.
  INSERT INTO public.workspace_billing_profiles (
    workspace_id,
    plan_key,
    billing_status,
    base_price_cents,
    monthly_credit_allowance,
    trial_ends_at
  )
  VALUES (
    workspace.id,
    'standard',
    'suspended',
    COALESCE(standard_price_cents, 9900),
    0,
    NULL
  );

  INSERT INTO public.workspace_audit_log (
    workspace_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    workspace.id,
    p_user_id,
    'workspace.self_signup',
    'workspace_membership',
    membership.id,
    jsonb_build_object('email', auth_email, 'role', membership.role)
  );

  RETURN jsonb_build_object(
    'workspace_id', workspace.id,
    'membership_id', membership.id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.create_self_serve_workspace_v1(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_self_serve_workspace_v1(UUID, TEXT, TEXT, TEXT) TO service_role;
COMMENT ON FUNCTION public.create_self_serve_workspace_v1(UUID, TEXT, TEXT, TEXT) IS
  'Service-role-only: binds a just-created Auth user to a new workspace as active owner, with billing suspended until the first Stripe payment.';

COMMIT;
