-- The client's own company logo, beside the photo_url they already have.
--
-- Both are set by the client in the portal (portal-experience) or by their
-- agency (workspace-clients), through _shared/clientImages.ts as the service
-- role. The files live in the public client-assets bucket under
-- client-images/, a folder no storage policy lets a browser write to.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS company_logo_url TEXT;

COMMENT ON COLUMN public.clients.company_logo_url IS
  'Public URL of the client''s company logo. NULL means none uploaded. The agency''s logo is workspaces.logo_path.';
