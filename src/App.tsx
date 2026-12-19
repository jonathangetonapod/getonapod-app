import { Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthProvider } from "@/contexts/AuthContext";
import { ClientPortalProvider } from "@/contexts/ClientPortalContext";
import { PlatformAdminRoute, ProtectedRoute } from "@/components/ProtectedRoute";
import { queryClient } from "@/lib/queryClient";
import { lazyRoute } from "@/lib/lazyRoute";
import { prerenderedMarkupFor, releasePrerenderedMarkup } from "@/lib/prerenderedShell";
import { ClientProtectedRoute } from "@/components/ClientProtectedRoute";
import DreamClientSprint from "./pages/DreamClientSprint";
import NotFound from "./pages/NotFound";
import { selectedWorkspaceBaseHref, workspaceModuleHref, type WorkspaceModule } from "@/lib/workspaceRoutes";

// The agency pitch keeps its own page at /platform, so its screenshot tour and
// request form should not ride along on every visit to the app.
const AgencyLanding = lazyRoute(() => import("./pages/AgencyLanding"));
const Clips = lazyRoute(() => import("./pages/Clips"));
const PodcastShow = lazyRoute(() => import("./pages/PodcastShow"));
const Landing = lazyRoute(() => import("./pages/Landing"));
const SignUp = lazyRoute(() => import("./pages/account/SignUp"));
const Resources = lazyRoute(() => import("./pages/Resources"));
const Blog = lazyRoute(() => import("./pages/Blog"));
const BlogPost = lazyRoute(() => import("./pages/BlogPost"));
const WhatToExpect = lazyRoute(() => import("./pages/WhatToExpect"));
const Privacy = lazyRoute(() => import("./pages/Privacy"));
const Terms = lazyRoute(() => import("./pages/Terms"));
const AdminLogin = lazyRoute(() => import("./pages/admin/Login"));
const PodcastDatabase = lazyRoute(() => import("./pages/admin/PodcastDatabase"));
const AuthCallback = lazyRoute(() => import("./pages/admin/Callback"));
const CalendarDashboard = lazyRoute(() => import("./pages/admin/CalendarDashboard"));
const UpcomingRecordings = lazyRoute(() => import("./pages/admin/UpcomingRecordings"));
const UpcomingGoingLive = lazyRoute(() => import("./pages/admin/UpcomingGoingLive"));
const ClientsManagement = lazyRoute(() => import("./pages/admin/ClientsManagement"));
const ClientDetail = lazyRoute(() => import("./pages/admin/ClientDetail"));
const GuestResourcesManagement = lazyRoute(() => import("./pages/admin/GuestResourcesManagement"));
const PortalPreviewHandoff = lazyRoute(() => import("./pages/portal/PreviewHandoff"));
const PortalLogin = lazyRoute(() => import("./pages/portal/Login"));
const PortalDashboard = lazyRoute(() => import("./pages/portal/DashboardMvp"));
const PortalCalendar = lazyRoute(() => import("./pages/portal/Calendar"));
const PortalOutreach = lazyRoute(() => import("./pages/portal/Outreach"));
const PortalResources = lazyRoute(() => import("./pages/portal/Resources"));
const ProspectView = lazyRoute(() => import("./pages/prospect/ProspectView"));
const ClientApprovalView = lazyRoute(() => import("./pages/client/ClientApprovalView"));
const AcceptInvite = lazyRoute(() => import("./pages/admin/AcceptInvite"));
const WorkspaceClients = lazyRoute(() => import("./pages/app/WorkspaceClients"));
const WorkspaceClientDetail = lazyRoute(() => import("./pages/app/WorkspaceClientDetail"));
const WorkspaceClientPitch = lazyRoute(() => import("./pages/app/WorkspaceClientPitch"));
const WorkspaceOnboarding = lazyRoute(() => import("./pages/app/WorkspaceOnboarding"));
const MyWorkspaceSettings = lazyRoute(() => import("./pages/app/MyWorkspaceSettings"));
const GmailConnectionCallback = lazyRoute(() => import("./pages/app/GmailConnectionCallback"));
const PlatformBilling = lazyRoute(() => import("./pages/app/PlatformBilling"));
const PlatformBillingWorkspace = lazyRoute(() => import("./pages/app/PlatformBillingWorkspace"));
const PlatformWorkspace = lazyRoute(() => import("./pages/app/PlatformWorkspace"));
const ManageWorkspaces = lazyRoute(() => import("./pages/app/ManageWorkspaces"));
const WorkspaceBilling = lazyRoute(() => import("./pages/app/WorkspaceBilling"));
const WorkspaceCampaignDetail = lazyRoute(() => import("./pages/app/WorkspaceCampaignDetail"));
const WorkspaceOutreachSuite = lazyRoute(() => import("./pages/app/WorkspaceOutreachSuite"));
const WorkspaceRelationships = lazyRoute(() => import("./pages/app/WorkspaceRelationships"));
const WorkspaceReplies = lazyRoute(() => import("./pages/app/WorkspaceReplies"));
const WorkspaceUniversity = lazyRoute(() => import("./pages/app/WorkspaceUniversity"));
const WorkspacePodcastFinderHome = lazyRoute(() => import("./pages/app/WorkspacePodcastFinderHome"));
const WorkspaceSmartPodcastFinder = lazyRoute(() => import("./pages/app/WorkspaceSmartPodcastFinder"));
const WorkspacePodcastFinder = lazyRoute(() => import("./pages/app/WorkspacePodcastFinder"));
const WorkspacePodcastDatabase = lazyRoute(() => import("./pages/app/WorkspacePodcastDatabase"));
const WorkspaceClientPodcastSystem = lazyRoute(() => import("./pages/app/WorkspaceClientPodcastSystem"));
const WorkspaceProspectDashboards = lazyRoute(() => import("./pages/app/WorkspaceProspectDashboards"));
const AdminWorkspaceCampaignDetail = lazyRoute(() => import("./pages/admin/AdminWorkspaceCampaignDetail"));
const AdminWorkspaceOutreachSuite = lazyRoute(() => import("./pages/admin/AdminWorkspaceOutreachSuite"));
const AdminWorkspaceRelationships = lazyRoute(() => import("./pages/admin/AdminWorkspaceRelationships"));
const AdminWorkspaceReplies = lazyRoute(() => import("./pages/admin/AdminWorkspaceReplies"));
const AdminWorkspaceUniversity = lazyRoute(() => import("./pages/admin/AdminWorkspaceUniversity"));
const AdminWorkspaceClients = lazyRoute(() => import("./pages/admin/AdminWorkspaceClients"));
const AdminWorkspaceClientDetail = lazyRoute(() => import("./pages/admin/AdminWorkspaceClientDetail"));
const AdminWorkspaceClientPitch = lazyRoute(() => import("./pages/admin/AdminWorkspaceClientPitch"));
const AdminWorkspaceOnboarding = lazyRoute(() => import("./pages/admin/AdminWorkspaceOnboarding"));
const AdminWorkspaceStaff = lazyRoute(() => import("./pages/admin/AdminWorkspaceStaff"));
const AdminWorkspacePodcastFinderHome = lazyRoute(() => import("./pages/admin/AdminWorkspacePodcastFinderHome"));
const AdminWorkspaceSmartPodcastFinder = lazyRoute(() => import("./pages/admin/AdminWorkspaceSmartPodcastFinder"));
const AdminWorkspacePodcastFinder = lazyRoute(() => import("./pages/admin/AdminWorkspacePodcastFinder"));
const AdminWorkspacePodcastDatabase = lazyRoute(() => import("./pages/admin/AdminWorkspacePodcastDatabase"));
const AdminWorkspaceClientPodcastSystem = lazyRoute(() => import("./pages/admin/AdminWorkspaceClientPodcastSystem"));
const AdminWorkspaceProspectDashboards = lazyRoute(() => import("./pages/admin/AdminWorkspaceProspectDashboards"));
const ChangeInitialPassword = lazyRoute(() => import("./pages/account/ChangeInitialPassword"));
const ResetPassword = lazyRoute(() => import("./pages/account/ResetPassword"));
const OAuthConsent = lazyRoute(() => import("./pages/account/OAuthConsent"));
const PortalForgotPassword = lazyRoute(() => import("./pages/portal/ForgotPassword"));
const PortalResetPassword = lazyRoute(() => import("./pages/portal/ResetPassword"));
const ClientOnboarding = lazyRoute(() => import("./pages/onboarding/ClientOnboarding"));

const RouteFallback = () => {
  // A prerendered marketing page stays on screen while its chunk loads,
  // instead of flashing to a spinner (see src/lib/prerenderedShell.ts).
  const markup = prerenderedMarkupFor(window.location.pathname);
  useEffect(() => (markup ? releasePrerenderedMarkup : undefined), [markup]);
  if (markup) return <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: markup }} />;
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
};

const KeyedProspectView = () => {
  const { slug } = useParams()
  return <ProspectView key={slug || 'missing'} />
}

const KeyedClientApprovalView = () => {
  const { slug } = useParams()
  return <ClientApprovalView key={slug || 'missing'} />
}

const LegacyAdminWorkspaceRedirect = ({ module }: { module: WorkspaceModule }) => {
  const { workspaceId = '' } = useParams()
  return <Navigate to={workspaceModuleHref(selectedWorkspaceBaseHref(workspaceId), module)} replace />
}

const SelectedWorkspaceRootRedirect = () => {
  const { workspaceId = '' } = useParams()
  return <Navigate to={workspaceModuleHref(selectedWorkspaceBaseHref(workspaceId), 'clients')} replace />
}

const LegacyAdminWorkspacePodcastFinderRedirect = () => {
  const { workspaceId = '', clientId = '' } = useParams()
  return <Navigate to={`${selectedWorkspaceBaseHref(workspaceId)}/podcast-finder?client=${encodeURIComponent(clientId)}`} replace />
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <ClientPortalProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Suspense fallback={<RouteFallback />}>
            <Routes>
            <Route path="/" element={<DreamClientSprint />} />
            <Route path="/podcast-guesting" element={<Landing />} />
            {/* The agency pitch sells the platform to the agencies who run
                placement themselves, not to the founders who buy the booking
                service at /podcast-guesting. It keeps its own page. */}
            <Route path="/platform" element={<AgencyLanding />} />
            <Route path="/clips" element={<Clips />} />
            <Route path="/podcast" element={<PodcastShow />} />
            <Route path="/dream-client-sprint" element={<Navigate to="/" replace />} />
            {/* The booking service's old path. */}
            <Route path="/podcast-booking" element={<Navigate to="/podcast-guesting" replace />} />
            <Route path="/docs" element={<Navigate to="/" replace />} />
            <Route path="/resources" element={<Resources />} />
            <Route path="/premium-placements" element={<Navigate to="/" replace />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/course" element={<Navigate to="/" replace />} />
            <Route path="/what-to-expect" element={<WhatToExpect />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/onboarding" element={<Navigate to="/" replace />} />
            <Route path="/onboarding/:token" element={<ClientOnboarding />} />

            {/* Workspace account routes. Anyone can create a workspace; it
                stays locked until the first Stripe payment. Team members
                still join by invitation from their workspace. */}
            <Route path="/login" element={<AdminLogin />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/register" element={<Navigate to="/signup" replace />} />
            <Route path="/request-access" element={<Navigate to="/signup" replace />} />
            <Route path="/accept-invite" element={<AcceptInvite />} />
            <Route path="/change-password" element={<ChangeInitialPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            {/* Consent step of the OAuth server that AI apps (grok.com
                connectors, ChatGPT, Claude) use to reach the MCP server. */}
            <Route path="/oauth/consent" element={<OAuthConsent />} />
            <Route path="/app" element={<Navigate to="/app/clients" replace />} />
            <Route path="/app/workspace-users" element={<Navigate to="/app/settings" replace />} />
            <Route
              path="/app/manage-workspaces"
              element={
                <ProtectedRoute>
                  <ManageWorkspaces />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/platform/billing"
              element={
                <ProtectedRoute>
                  <PlatformBilling />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/platform/workspaces/:workspaceId"
              element={
                <ProtectedRoute>
                  <PlatformWorkspace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/platform/billing/workspaces/:workspaceId"
              element={
                <ProtectedRoute>
                  <PlatformBillingWorkspace />
                </ProtectedRoute>
              }
            />
            <Route path="/app/overview" element={<Navigate to="/app/clients" replace />} />
            <Route
              path="/app/settings"
              element={
                <ProtectedRoute>
                  <MyWorkspaceSettings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/settings/gmail/callback"
              element={
                <ProtectedRoute>
                  <GmailConnectionCallback />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/settings/billing"
              element={
                <ProtectedRoute>
                  <WorkspaceBilling />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/onboarding"
              element={
                <ProtectedRoute>
                  <WorkspaceOnboarding />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/clients"
              element={
                <ProtectedRoute>
                  <WorkspaceClients />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/clients/:clientId"
              element={
                <ProtectedRoute>
                  <WorkspaceClientDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/clients/:clientId/podcasts/:podcastId/pitch"
              element={
                <ProtectedRoute>
                  <WorkspaceClientPitch />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/podcast-finder"
              element={
                <ProtectedRoute>
                  <WorkspaceSmartPodcastFinder />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/podcast-finder/advanced"
              element={
                <ProtectedRoute>
                  <WorkspacePodcastFinderHome />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/podcast-database"
              element={
                <ProtectedRoute>
                  <WorkspacePodcastDatabase />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/client-podcast-system"
              element={
                <ProtectedRoute>
                  <WorkspaceClientPodcastSystem />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/prospects"
              element={
                <ProtectedRoute>
                  <WorkspaceProspectDashboards />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/prospects/:prospectId"
              element={
                <ProtectedRoute>
                  <WorkspaceProspectDashboards />
                </ProtectedRoute>
              }
            />
            <Route path="/app/prospect-dashboards" element={<Navigate to="/app/prospects" replace />} />
            <Route
              path="/app/clients/:clientId/podcast-finder"
              element={
                <ProtectedRoute>
                  <WorkspacePodcastFinder />
                </ProtectedRoute>
              }
            />
            <Route path="/app/guest-resources" element={<Navigate to="/app/clients" replace />} />
            <Route
              path="/app/client-campaigns"
              element={
                <ProtectedRoute>
                  <WorkspaceOutreachSuite module="client-campaigns" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/client-campaigns/:clientId"
              element={
                <ProtectedRoute>
                  <WorkspaceCampaignDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/replies"
              element={
                <ProtectedRoute>
                  <WorkspaceReplies />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/relationships"
              element={
                <ProtectedRoute>
                  <WorkspaceRelationships />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/university"
              element={
                <ProtectedRoute>
                  <WorkspaceUniversity />
                </ProtectedRoute>
              }
            />
            {/* The inbox is retired; old links land on the campaigns. */}
            <Route path="/app/master-inbox" element={<Navigate to="/app/client-campaigns" replace />} />
            <Route
              path="/app/mailboxes"
              element={
                <ProtectedRoute>
                  <WorkspaceOutreachSuite module="mailboxes" />
                </ProtectedRoute>
              }
            />
            <Route path="/app/outreach-platform" element={<Navigate to="/app/client-campaigns" replace />} />
            <Route path="/app/unibox" element={<Navigate to="/app/client-campaigns" replace />} />

            {/* The platform owner uses the same workspace shell and tools for selected workspaces. */}
            <Route
              path="/app/workspaces/:workspaceId"
              element={
                <PlatformAdminRoute>
                  <SelectedWorkspaceRootRedirect />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/overview"
              element={<LegacyAdminWorkspaceRedirect module="clients" />}
            />
            <Route
              path="/app/workspaces/:workspaceId/onboarding"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceOnboarding />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/podcast-finder"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceSmartPodcastFinder />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/podcast-finder/advanced"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspacePodcastFinderHome />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/podcast-database"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspacePodcastDatabase />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/prospects"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceProspectDashboards />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/prospects/:prospectId"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceProspectDashboards />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/prospect-dashboards"
              element={<LegacyAdminWorkspaceRedirect module="prospects" />}
            />
            <Route
              path="/app/workspaces/:workspaceId/clients"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceClients />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/clients/:clientId"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceClientDetail />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/clients/:clientId/podcasts/:podcastId/pitch"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceClientPitch />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/clients/:clientId/podcast-finder"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspacePodcastFinder />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/settings"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceStaff />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/guest-resources"
              element={<LegacyAdminWorkspaceRedirect module="clients" />}
            />
            <Route
              path="/app/workspaces/:workspaceId/client-campaigns"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceOutreachSuite module="client-campaigns" />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/client-podcast-system"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceClientPodcastSystem />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/client-campaigns/:clientId"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceCampaignDetail />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/replies"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceReplies />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/relationships"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceRelationships />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/university"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceUniversity />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/master-inbox"
              element={<LegacyAdminWorkspaceRedirect module="client-campaigns" />}
            />
            <Route
              path="/app/workspaces/:workspaceId/mailboxes"
              element={
                <PlatformAdminRoute>
                  <AdminWorkspaceOutreachSuite module="mailboxes" />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/app/workspaces/:workspaceId/outreach-platform"
              element={<LegacyAdminWorkspaceRedirect module="client-campaigns" />}
            />
            <Route
              path="/app/workspaces/:workspaceId/unibox"
              element={<LegacyAdminWorkspaceRedirect module="client-campaigns" />}
            />

            {/* Billing is intentionally out of scope for the invite-only MVP. */}
            <Route path="/checkout" element={<Navigate to="/" replace />} />
            <Route path="/checkout/success" element={<Navigate to="/" replace />} />
            <Route path="/checkout/canceled" element={<Navigate to="/" replace />} />

            <Route path="/test-analytics" element={<Navigate to="/" replace />} />

            {/* Client Portal routes */}
            <Route path="/portal" element={<Navigate to="/portal/login" replace />} />
            <Route path="/portal/login" element={<PortalLogin />} />
            <Route path="/portal/preview" element={<PortalPreviewHandoff />} />
            <Route path="/portal/forgot" element={<PortalForgotPassword />} />
            <Route path="/portal/reset" element={<PortalResetPassword />} />
            {/* Public prospect dashboard */}
            <Route path="/prospect/:slug" element={<KeyedProspectView />} />
            {/* Public client approval dashboard */}
            <Route path="/client/:slug" element={<KeyedClientApprovalView />} />
            <Route
              path="/portal/dashboard"
              element={
                <ClientProtectedRoute>
                  <PortalDashboard />
                </ClientProtectedRoute>
              }
            />
            <Route
              path="/portal/calendar"
              element={
                <ClientProtectedRoute>
                  <PortalCalendar />
                </ClientProtectedRoute>
              }
            />
            <Route
              path="/portal/outreach"
              element={
                <ClientProtectedRoute>
                  <PortalOutreach />
                </ClientProtectedRoute>
              }
            />
            <Route
              path="/portal/addons"
              // The portal is what a client sees of the agency they already
              // pay. Selling them clip packages there put the agency's own
              // client in a shop, under the agency's brand, on the agency's
              // domain. Redirected rather than removed, because links to it
              // are already out in emails.
              element={<Navigate to="/portal/dashboard" replace />}
            />
            <Route
              path="/portal/resources"
              element={
                <ClientProtectedRoute>
                  <PortalResources />
                </ClientProtectedRoute>
              }
            />

            {/* Admin routes */}
            <Route path="/admin" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin/callback" element={<AuthCallback />} />

            {/* Retired admin surfaces redirect to the supported admin landing page. */}
            <Route path="/admin/ai-sales-director/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/videos/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/blog/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/premium-placements/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/customers/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/orders/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/analytics/*" element={<Navigate to="/app/clients" replace />} />
            <Route path="/admin/settings/*" element={<Navigate to="/app/settings" replace />} />

            <Route
              path="/admin/users"
              element={<Navigate to="/app/settings" replace />}
            />
            <Route
              path="/admin/dashboard"
              element={<Navigate to="/app/clients" replace />}
            />
            <Route path="/admin/onboarding" element={<Navigate to="/app/onboarding" replace />} />
            <Route
              path="/admin/podcast-finder"
              element={<Navigate to="/app/podcast-finder" replace />}
            />
            <Route
              path="/admin/prospect-dashboards"
              element={<Navigate to="/app/prospects" replace />}
            />
            <Route path="/admin/prospects" element={<Navigate to="/app/prospects" replace />} />
            <Route
              path="/admin/podcast-database"
              element={
                <PlatformAdminRoute>
                  <PodcastDatabase />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/admin/calendar"
              element={
                <PlatformAdminRoute>
                  <CalendarDashboard />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/admin/upcoming"
              element={
                <PlatformAdminRoute>
                  <UpcomingRecordings />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/admin/going-live"
              element={
                <PlatformAdminRoute>
                  <UpcomingGoingLive />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/admin/clients"
              element={
                <PlatformAdminRoute>
                  <ClientsManagement />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/admin/clients/:id"
              element={
                <PlatformAdminRoute>
                  <ClientDetail />
                </PlatformAdminRoute>
              }
            />
            <Route
              path="/admin/workspaces/:workspaceId/onboarding"
              element={<LegacyAdminWorkspaceRedirect module="onboarding" />}
            />
            <Route
              path="/admin/workspaces/:workspaceId/prospect-dashboards"
              element={<LegacyAdminWorkspaceRedirect module="prospects" />}
            />
            <Route
              path="/admin/workspaces/:workspaceId/clients"
              element={<LegacyAdminWorkspaceRedirect module="clients" />}
            />
            <Route
              path="/admin/workspaces/:workspaceId/clients/:clientId/podcast-finder"
              element={<LegacyAdminWorkspacePodcastFinderRedirect />}
            />
            <Route
              path="/admin/workspaces/:workspaceId/workspace-users"
              element={<LegacyAdminWorkspaceRedirect module="settings" />}
            />
            <Route
              path="/admin/workspaces/:workspaceId/settings"
              element={<LegacyAdminWorkspaceRedirect module="settings" />}
            />
            <Route
              path="/admin/workspaces/:workspaceId/guest-resources"
              element={<LegacyAdminWorkspaceRedirect module="clients" />}
            />
            <Route path="/admin/outreach-platform" element={<Navigate to="/app/client-campaigns" replace />} />
            <Route path="/admin/leads" element={<Navigate to="/app/client-campaigns" replace />} />
            <Route path="/admin/mailboxes" element={<Navigate to="/app/mailboxes" replace />} />
            <Route
              path="/admin/guest-resources"
              element={
                <PlatformAdminRoute>
                  <GuestResourcesManagement />
                </PlatformAdminRoute>
              }
            />

            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
            </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </ClientPortalProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
