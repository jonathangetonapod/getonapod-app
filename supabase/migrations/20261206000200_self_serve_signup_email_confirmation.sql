-- Self-serve sign-up proves the address before the account is usable.
--
-- The first version created the Auth user already confirmed, with a password
-- typed on the sign-up form. Anyone could register an address they did not
-- own: the real owner was then told the account existed, and whoever typed the
-- password still knew it after the owner recovered the account.
--
-- Sign-up now works like an owner invitation. This creates the workspace and
-- a pending ('invited') owner membership; the edge function then sends an Auth
-- invite link to the address. Only someone who can read that inbox can open
-- the link, set the first password and accept the membership — through the
-- existing accept_workspace_invite, which requires a confirmed address and a
-- password. Nobody else ever knows the password, because nobody else sets it.
--
-- Signing up again with an address that has a pending self-serve sign-up just
-- sends the link again. A stranger squatting an address therefore blocks
-- nothing: the owner signs up, receives the link and takes the workspace.
BEGIN;

-- Which pending owner memberships came from /signup, so a repeat sign-up can
-- resend instead of being refused as "account exists".
CREATE TABLE IF NOT EXISTS public.workspace_self_signups (
  membership_id UUID PRIMARY KEY
    REFERENCES public.workspace_memberships(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL
    REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email_normalized TEXT NOT NULL CHECK (email_normalized = lower(btrim(email_normalized))),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workspace_self_signups_email_idx
  ON public.workspace_self_signups (email_normalized);
ALTER TABLE public.workspace_self_signups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.workspace_self_signups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.workspace_self_signups TO service_role;
COMMENT ON TABLE public.workspace_self_signups IS
  'Service-only: pending owner memberships created by self-serve sign-up and awaiting the emailed link.';

-- The password-on-the-form path. Nothing may bind an unconfirmed identity to a
-- workspace any more.
DROP FUNCTION IF EXISTS public.create_self_serve_workspace_v1(UUID, TEXT, TEXT, TEXT);

-- Create (or refresh) a self-serve sign-up for an address.
--
-- Returns outcome 'created' with new ids, or 'resent' with the ids of the
-- address's pending sign-up. Refuses (23505) when the address has any other
-- live membership or pending invitation, and (42501) for a platform admin.
CREATE OR REPLACE FUNCTION public.begin_self_serve_workspace_signup_v1(
  p_email TEXT,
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
  normalized_email TEXT := lower(btrim(p_email));
  normalized_full_name TEXT := NULLIF(btrim(p_full_name), '');
  normalized_workspace_name TEXT := NULLIF(btrim(p_workspace_name), '');
  normalized_workspace_slug TEXT := lower(btrim(p_workspace_slug));
  standard_price_cents INTEGER;
  pending public.workspace_self_signups%ROWTYPE;
  workspace public.workspaces%ROWTYPE;
  membership public.workspace_memberships%ROWTYPE;
BEGIN
  IF normalized_email IS NULL
    OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    OR char_length(normalized_email) > 254
    OR normalized_full_name IS NULL
    OR char_length(normalized_full_name) > 120
    OR normalized_workspace_name IS NULL
    OR char_length(normalized_workspace_name) > 120
    OR normalized_workspace_slug IS NULL
    OR normalized_workspace_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  THEN
    RAISE EXCEPTION 'invalid self-serve sign-up fields' USING ERRCODE = '22023';
  END IF;

  IF public.is_platform_admin_email(normalized_email) THEN
    RAISE EXCEPTION 'platform administrators cannot sign up here' USING ERRCODE = '42501';
  END IF;

  -- Two sign-ups for one address at once must not both find nothing and both
  -- create a workspace; row locks cannot serialize rows that do not exist yet.
  PERFORM pg_advisory_xact_lock(hashtextextended('workspace_self_signup:' || normalized_email, 0));

  -- Same serialization begin_workspace_invite uses for this address.
  PERFORM 1
  FROM public.workspace_memberships AS existing_membership
  WHERE existing_membership.email_normalized = normalized_email
  ORDER BY existing_membership.id
  FOR UPDATE;

  SELECT signup.*
  INTO pending
  FROM public.workspace_self_signups AS signup
  JOIN public.workspace_memberships AS signup_membership
    ON signup_membership.id = signup.membership_id
  JOIN public.workspaces AS signup_workspace
    ON signup_workspace.id = signup.workspace_id
  WHERE signup.email_normalized = normalized_email
    AND signup_membership.status = 'invited'
    AND signup_membership.email_normalized = normalized_email
    AND signup_workspace.status = 'active'
  ORDER BY signup.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    -- Whoever opens the link is the inbox owner, so the latest names win and
    -- the acceptance window restarts with the new link.
    UPDATE public.workspace_memberships
    SET
      full_name = normalized_full_name,
      invite_expires_at = now() + interval '7 days',
      updated_at = now()
    WHERE id = pending.membership_id
    RETURNING * INTO membership;

    UPDATE public.workspaces
    SET name = normalized_workspace_name, updated_at = now()
    WHERE id = pending.workspace_id
    RETURNING * INTO workspace;

    UPDATE public.workspace_self_signups
    SET last_sent_at = now()
    WHERE membership_id = pending.membership_id;

    RETURN jsonb_build_object(
      'outcome', 'resent',
      'workspace_id', workspace.id,
      'membership_id', membership.id,
      'workspace_name', workspace.name
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.workspace_memberships AS existing_membership
    WHERE existing_membership.email_normalized = normalized_email
      AND existing_membership.status IN ('provisioning', 'invited', 'active', 'suspended')
  ) OR EXISTS (
    SELECT 1
    FROM public.workspace_invite_delivery_claims AS delivery_claim
    JOIN public.workspace_memberships AS claimed_membership
      ON claimed_membership.id = delivery_claim.membership_id
    WHERE claimed_membership.email_normalized = normalized_email
  ) THEN
    RAISE EXCEPTION 'workspace account already exists' USING ERRCODE = '23505';
  END IF;

  SELECT plan.base_price_cents
  INTO standard_price_cents
  FROM public.billing_plans AS plan
  WHERE plan.plan_key = 'standard';

  INSERT INTO public.workspaces (name, slug, status, is_default, created_by)
  VALUES (normalized_workspace_name, normalized_workspace_slug, 'active', false, NULL)
  RETURNING * INTO workspace;

  -- Unbound until the link is opened: account-context finds a pending
  -- invitation by email, and accept_workspace_invite binds the Auth user.
  INSERT INTO public.workspace_memberships (
    workspace_id,
    user_id,
    email_normalized,
    full_name,
    role,
    status,
    provisioning_method,
    invite_expires_at,
    invited_by
  )
  VALUES (
    workspace.id,
    NULL,
    normalized_email,
    normalized_full_name,
    'owner',
    'invited',
    'email_invite',
    now() + interval '7 days',
    NULL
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

  INSERT INTO public.workspace_self_signups (membership_id, workspace_id, email_normalized)
  VALUES (membership.id, workspace.id, normalized_email);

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
    NULL,
    'workspace.self_signup',
    'workspace_membership',
    membership.id,
    jsonb_build_object('email', normalized_email, 'role', membership.role)
  );

  RETURN jsonb_build_object(
    'outcome', 'created',
    'workspace_id', workspace.id,
    'membership_id', membership.id,
    'workspace_name', workspace.name
  );
END;
$$;
REVOKE ALL ON FUNCTION public.begin_self_serve_workspace_signup_v1(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_self_serve_workspace_signup_v1(TEXT, TEXT, TEXT, TEXT) TO service_role;
COMMENT ON FUNCTION public.begin_self_serve_workspace_signup_v1(TEXT, TEXT, TEXT, TEXT) IS
  'Service-role-only: creates a workspace with a pending owner invitation for self-serve sign-up, or refreshes the address''s pending one.';

-- Undo a sign-up created moments ago whose link could not be sent.
--
-- The audit row makes the workspace undeletable (append-only, RESTRICT), so it
-- is closed with an immediate purge date instead, and the membership revoked.
-- Only a still-pending, never-accepted self-serve membership qualifies.
CREATE OR REPLACE FUNCTION public.abandon_self_serve_workspace_signup_v1(
  p_membership_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pending public.workspace_self_signups%ROWTYPE;
BEGIN
  IF p_membership_id IS NULL THEN
    RAISE EXCEPTION 'membership_id is required' USING ERRCODE = '22023';
  END IF;

  SELECT signup.*
  INTO pending
  FROM public.workspace_self_signups AS signup
  WHERE signup.membership_id = p_membership_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.workspace_memberships
  SET status = 'revoked', revoked_at = now(), updated_at = now()
  WHERE id = pending.membership_id
    AND status = 'invited'
    AND accepted_at IS NULL;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.workspaces
  SET
    status = 'deleted',
    deleted_at = now(),
    purge_after = now(),
    deletion_reason = 'Sign-up link could not be sent',
    updated_at = now()
  WHERE id = pending.workspace_id
    AND status = 'active';

  DELETE FROM public.workspace_self_signups WHERE membership_id = pending.membership_id;

  INSERT INTO public.workspace_audit_log (
    workspace_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    pending.workspace_id,
    NULL,
    'workspace.self_signup_abandoned',
    'workspace_membership',
    pending.membership_id,
    jsonb_build_object('email', pending.email_normalized)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.abandon_self_serve_workspace_signup_v1(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.abandon_self_serve_workspace_signup_v1(UUID) TO service_role;
COMMENT ON FUNCTION public.abandon_self_serve_workspace_signup_v1(UUID) IS
  'Service-role-only: closes a just-created self-serve sign-up whose invitation link could not be sent.';

-- Once the link is used the sign-up is an ordinary owner; the row has done its
-- job. Kept in the same transaction as acceptance, so a repeat sign-up for an
-- accepted address is refused as "account exists" rather than resent.
CREATE OR REPLACE FUNCTION public.clear_self_serve_signup_on_acceptance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'invited' AND OLD.status = 'invited' THEN
    DELETE FROM public.workspace_self_signups WHERE membership_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_self_serve_signup_on_acceptance() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS workspace_memberships_clear_self_signup ON public.workspace_memberships;
CREATE TRIGGER workspace_memberships_clear_self_signup
  AFTER UPDATE OF status ON public.workspace_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_self_serve_signup_on_acceptance();

COMMIT;
