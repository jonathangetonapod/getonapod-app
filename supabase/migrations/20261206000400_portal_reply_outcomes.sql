-- How each host's reply went, for the client portal, without the address.
--
-- The portal's outreach list said "1 reply" and nothing more. The team already
-- records what a reply meant: marking a conversation Interested (or Not
-- interested, Out of office, ...) in the Master Inbox writes
-- workspace_inbox_lead_interest, keyed by workspace and contact address.
--
-- portal-experience must never read a contact address (its contract test bans
-- the column name outright), so the join happens here and only the target id
-- and the status leave the database. Read-only, scoped to one client, and
-- callable by the service role alone.
--
-- Interest is stored per workspace and address, not per client. The same host
-- can be pitched for two clients of one workspace, and a status set on that
-- conversation could belong to either pitch. Such an address is left out: the
-- client sees no outcome rather than how the host answered someone else.

CREATE OR REPLACE FUNCTION public.portal_target_reply_outcomes_v1(p_client_id UUID)
RETURNS TABLE (target_id UUID, interest_value INTEGER)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT target.id, interest.interest_value
  FROM public.workspace_client_campaign_targets AS target
  JOIN public.workspace_inbox_lead_interest AS interest
    ON interest.workspace_id = target.workspace_id
   AND interest.contact_email = target.normalized_contact_email
  WHERE target.client_id = p_client_id
    AND interest.interest_value IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.workspace_client_campaign_targets AS other
      WHERE other.workspace_id = target.workspace_id
        AND other.normalized_contact_email = target.normalized_contact_email
        AND other.client_id <> target.client_id
    )
$$;

REVOKE ALL ON FUNCTION public.portal_target_reply_outcomes_v1(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_target_reply_outcomes_v1(UUID) TO service_role;

COMMENT ON FUNCTION public.portal_target_reply_outcomes_v1(UUID) IS
  'Operator-set reply interest per campaign target for one client, without contact addresses. Used by portal-experience.';
