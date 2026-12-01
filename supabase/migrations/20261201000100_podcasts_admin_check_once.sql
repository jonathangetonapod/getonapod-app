/*
  Podcast Database showed "0 podcasts" to platform admins.

  Every platform-admin policy on public.podcasts called is_platform_admin()
  bare. Postgres ran it once per row: about 174,000 joins through auth.users,
  admin_users, workspace_memberships and workspaces for one count(*). The
  page asks PostgREST for an exact count, so the request ran past the 8s
  statement_timeout on the authenticated role and failed, and the page read
  the failure as an empty table. podcast_cache_statistics is security_invoker,
  so the stat cards failed the same way.

  Wrapping the call as (SELECT public.is_platform_admin()) makes it an
  InitPlan: evaluated once per statement, same result. Who can read or write
  is unchanged. Proven against production in a rolled-back transaction: a
  platform admin counts all 174,657 rows in about 1.5s (was a timeout); a
  signed-in non-admin still sees 0.

  Only podcasts is changed. The other tables with the same bare call hold at
  most a few thousand rows.
*/

ALTER POLICY workspace_transition_platform_admin_allow ON public.podcasts
  USING ((SELECT public.is_platform_admin()))
  WITH CHECK ((SELECT public.is_platform_admin()));

ALTER POLICY podcasts_platform_admin_all ON public.podcasts
  USING ((SELECT public.is_platform_admin()))
  WITH CHECK ((SELECT public.is_platform_admin()));

ALTER POLICY workspace_transition_platform_admin_select_gate ON public.podcasts
  USING ((SELECT public.is_platform_admin()));

ALTER POLICY workspace_transition_platform_admin_insert_gate ON public.podcasts
  WITH CHECK ((SELECT public.is_platform_admin()));

ALTER POLICY workspace_transition_platform_admin_update_gate ON public.podcasts
  USING ((SELECT public.is_platform_admin()))
  WITH CHECK ((SELECT public.is_platform_admin()));

ALTER POLICY workspace_transition_platform_admin_delete_gate ON public.podcasts
  USING ((SELECT public.is_platform_admin()));
