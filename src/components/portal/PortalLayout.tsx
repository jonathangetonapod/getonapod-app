import { useEffect } from 'react'
import { useClientPortal } from '@/contexts/ClientPortalContext'
import { usePortalExperience } from '@/hooks/usePortalExperience'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { LogOut, User, LayoutDashboard, BookOpen, CalendarDays, Eye, Send, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { cn } from '@/lib/utils'
import { applyBrandTheme } from '@/lib/brandTheme'
import { safeExternalUrl } from '@/lib/externalUrl'
import { portalLoginPath, rememberPortalBrand } from '@/components/portal/portalBrandMemory'
import { isPortalPreview } from '@/components/portal/portalPreviewMarker'

interface PortalLayoutProps {
  children: React.ReactNode
}

export function PortalLayout({ children }: PortalLayoutProps) {
  const { client, branding, logout, isImpersonating, exitImpersonation } = useClientPortal()
  // The overview is refetched after a picture changes; the session's copy of
  // the client is only as new as the sign-in.
  const profile = usePortalExperience().data?.profile
  const photoUrl = safeExternalUrl(profile ? profile.photo_url : client?.photo_url)
  const companyLogoUrl = safeExternalUrl(profile?.company_logo_url)
  const navigate = useNavigate()
  const location = useLocation()
  const agencyName = branding?.name || 'Client Portal'
  const agencyLogoUrl = branding?.logo_url ? safeExternalUrl(branding.logo_url) : null
  // Workspace white-label colors — only applied when they are plain hex values.
  const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
  const primaryColor = branding?.primary_color && HEX_COLOR.test(branding.primary_color)
    ? branding.primary_color
    : null
  const accentColor = branding?.accent_color && HEX_COLOR.test(branding.accent_color)
    ? branding.accent_color
    : null

  // Remember the agency for this tab so the sign-in after signing out or a
  // session ending wears the same brand. An admin preview renders the neutral
  // shell and must not overwrite what the client's own tab remembers.
  useEffect(() => {
    if (isImpersonating || !branding?.name) return
    rememberPortalBrand({
      name: branding.name,
      logo_url: branding.logo_url,
      primary_color: primaryColor,
    })
  }, [branding?.name, branding?.logo_url, isImpersonating, primaryColor])

  // The agency's colour for every button, link and chart, not only the logo
  // tile. Undone on leaving the portal so the rest of the app keeps its own.
  useEffect(() => applyBrandTheme(primaryColor), [primaryColor])

  const handleLogout = async () => {
    await logout()
    navigate(portalLoginPath())
  }

  const handleExitImpersonation = () => {
    exitImpersonation()
    navigate('/admin/clients')
  }

  const navItems = [
    {
      path: '/portal/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      path: '/portal/calendar',
      label: 'Calendar',
      icon: CalendarDays,
    },
    {
      path: '/portal/outreach',
      label: 'Outreach',
      icon: Send,
    },
    {
      path: '/portal/resources',
      label: 'Resources',
      icon: BookOpen,
    },
  ]

  // Without this the marketing title from index.html shows on white-label pages.
  const sectionLabel = navItems.find((item) => location.pathname.startsWith(item.path))?.label ?? 'Client Portal'
  const documentTitle = branding?.name ? `${sectionLabel} · ${branding.name}` : sectionLabel

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Helmet>
        <title>{documentTitle}</title>
      </Helmet>
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-50 w-full border-b bg-background">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          {/* Logo/Brand */}
          <div className="flex items-center gap-2">
            {agencyLogoUrl ? (
              <img
                src={agencyLogoUrl}
                alt={`${agencyName} logo`}
                className="h-8 w-8 rounded-lg object-contain"
              />
            ) : (
              <div
                className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center"
                style={primaryColor ? { backgroundImage: 'none', backgroundColor: primaryColor } : undefined}
              >
                <span className="text-primary-foreground font-bold text-sm">
                  {agencyName.charAt(0).toUpperCase()}
                </span>
              </div>
            )}
            {/* The agency's name stays on the phone too, where the branding
                matters most; it truncates rather than pushing the menu off
                the edge. */}
            <div className="min-w-0">
              {/* A paragraph, not a heading: each page has its own h1, and two
                  of them left a screen reader with no single page title. */}
              <p className="max-w-[40vw] truncate text-lg font-semibold sm:max-w-none">{agencyName}</p>
              <p className="hidden text-xs text-muted-foreground sm:block">Client portal</p>
            </div>
          </div>

          {/* User Menu */}
          <div className="flex items-center gap-4">
            {companyLogoUrl && (
              <img src={companyLogoUrl} alt="Your company logo" className="hidden h-8 max-w-28 object-contain sm:block" />
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2">
                  {/* On a phone the trigger is an avatar alone. */}
                  <span className="sr-only md:hidden">Account menu</span>
                  <Avatar className="h-8 w-8">
                    {photoUrl && <AvatarImage src={photoUrl} alt={client?.name ?? ''} className="object-cover" />}
                    <AvatarFallback className="bg-primary/10 text-primary text-xs">
                      {client ? getInitials(client.name) : <User className="h-4 w-4" />}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden md:block text-left">
                    <p className="text-sm font-medium">{client?.name}</p>
                    <p className="text-xs text-muted-foreground">{client?.email}</p>
                  </div>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium">{client?.name}</p>
                    <p className="text-xs text-muted-foreground">{client?.email}</p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/portal/dashboard#your-pictures')}>
                  <User className="mr-2 h-4 w-4" />
                  <span>Photo and logo</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>Sign Out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Team portal preview: a real client session, but read-only on the server. */}
      {!isImpersonating && isPortalPreview(client?.id) && (
        <Alert role="status" className="rounded-none border-x-0 border-t-0 bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700">
          <AlertDescription className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-100">
            <Eye className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            Previewing as {client?.name}. Changes are turned off, so nothing you click here affects their portal.
          </AlertDescription>
        </Alert>
      )}

      {/* Impersonation Banner */}
      {isImpersonating && (
        <Alert className="rounded-none border-x-0 border-t-0 bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700">
          <AlertDescription className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-amber-600" />
              <span className="text-sm font-medium text-amber-900 dark:text-amber-100">
                Admin View: You are viewing the portal as {client?.name}
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExitImpersonation}
              className="bg-white hover:bg-gray-50 dark:bg-gray-800 dark:hover:bg-gray-700"
            >
              <X className="h-4 w-4 mr-2" />
              Exit Admin View
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <div className="border-b bg-background">
        <div className="container mx-auto px-4">
          <nav className="flex gap-0.5 overflow-x-auto sm:gap-1" aria-label="Portal sections">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = location.pathname === item.path
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    // Four tabs have to fit a 360px screen: equal shares and
                    // tighter type on a phone, the roomier shape from sm up.
                    'flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-2 py-3 text-xs font-medium transition-colors sm:flex-none sm:justify-start sm:gap-2 sm:px-4 sm:text-sm',
                    isActive
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/50'
                  )}
                  style={isActive && accentColor ? { borderColor: accentColor, color: accentColor } : undefined}
                >
                  {/* Below ~400px four labels plus four icons do not fit; the label is
                      the part that has to survive. */}
                  <Icon className="hidden h-4 w-4 shrink-0 min-[400px]:block" aria-hidden="true" />
                  {item.label}
                </Link>
              )
            })}
          </nav>
        </div>
      </div>

      {/* Main Content */}
      <main className="container mx-auto w-full flex-1 px-4 py-6 md:py-8">
        {children}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t bg-background">
        <div className="container mx-auto px-4 py-6">
          <p className="text-center text-sm text-muted-foreground">
            © {new Date().getFullYear()} {agencyName}. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  )
}
