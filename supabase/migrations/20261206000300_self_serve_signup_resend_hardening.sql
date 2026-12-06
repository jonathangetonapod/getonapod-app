-- Harden the resend path of self-serve sign-up.
--
-- begin_self_serve_workspace_signup_v1 is called without authentication. Its
-- resend path used to overwrite the pending sign-up's names with whatever the
-- latest request said, and every call sent a fresh link (which replaces the
-- previous one). A stranger could rename someone else's pending workspace or
-- keep breaking their link. Now a resend changes nothing but the expiry, and
-- an address gets at most one link every five minutes ('throttled' otherwise;
-- the edge function answers the same either way and sends nothing).
BEGIN;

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
    -- The request is unauthenticated, so it changes nothing about the pending
    -- sign-up: names stay as first entered (the owner renames after
    -- accepting). Each send replaces the previous link, so a cooldown stops a
    -- stranger re-sending in a loop to break the owner's link.
    IF pending.last_sent_at > now() - interval '5 minutes' THEN
      RETURN jsonb_build_object(
        'outcome', 'throttled',
        'workspace_id', pending.workspace_id,
        'membership_id', pending.membership_id
      );
    END IF;

    UPDATE public.workspace_memberships
    SET invite_expires_at = now() + interval '7 days', updated_at = now()
    WHERE id = pending.membership_id
    RETURNING * INTO membership;

    UPDATE public.workspace_self_signups
    SET last_sent_at = now()
    WHERE membership_id = pending.membership_id;

    RETURN jsonb_build_object(
      'outcome', 'resent',
      'workspace_id', pending.workspace_id,
      'membership_id', membership.id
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
    'membership_id', membership.id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.begin_self_serve_workspace_signup_v1(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_self_serve_workspace_signup_v1(TEXT, TEXT, TEXT, TEXT) TO service_role;
COMMENT ON FUNCTION public.begin_self_serve_workspace_signup_v1(TEXT, TEXT, TEXT, TEXT) IS
  'Service-role-only: creates a workspace with a pending owner invitation for self-serve sign-up, or re-arms the address''s pending one (rate limited, never edited).';

COMMIT;
