import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Mail, Maximize2, Send } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { InfoTip } from '@/components/workspace/InfoTip'
import { WorkspaceGmailCard } from '@/components/workspace/WorkspaceGmailCard'
import { WorkspaceMailboxCard } from '@/components/workspace/WorkspaceMailboxCard'
import { ClientPreviewPanel } from '@/components/workspace/settings/preview/ClientPreviewPanel'
import type { PreviewBrand, PreviewDelivery } from '@/components/workspace/settings/preview/previewTypes'
import { SettingsSectionHeader } from '@/components/workspace/settings/SettingsSectionHeader'
import type { SettingsDraft } from '@/components/workspace/settings/useSettingsDraft'
import { notACredentialField } from '@/lib/formAutofill'
import { bookingLinkFromPaste, schedulerName } from '@/lib/schedulerEmbed'
import { cn } from '@/lib/utils'
import { getWorkspaceGmailConnection, workspaceGmailQueryKey } from '@/services/workspaceGmail'
import { getWorkspaceMailboxConnection, workspaceMailboxQueryKey } from '@/services/workspaceMailbox'

interface EmailBookingSectionProps {
  workspaceId: string
  draft: SettingsDraft
  brand: PreviewBrand
  delivery: PreviewDelivery
  canManageClientBrand: boolean
  /** The address replies reach while no reply-to is set. */
  ownerEmail: string | null
  domainHref: string
  emailHref: string
  integrationsHref: string
  stickyClassName?: string
}

/**
 * The emails clients receive and the link they book calls with. Emails to
 * podcast hosts are a different thing, sent from the sending platform, and
 * the section says so, because the two are confused more than anything else
 * on this page.
 *
 * The reply address and the booking link wait for the review. Connecting
 * Gmail and sending a test act at once: one is a sign-in with Google and the
 * other sends an email, and neither can sit in a draft.
 */
export const EmailBookingSection = ({
  workspaceId, draft, brand, delivery, canManageClientBrand, ownerEmail, domainHref, emailHref, integrationsHref,
  stickyClassName = 'md:top-24',
}: EmailBookingSectionProps) => {
  const [previewOpen, setPreviewOpen] = useState(false)
  const { values, setField, errors, saving } = draft
  const disabled = !canManageClientBrand || saving
  const gmailQuery = useQuery({
    queryKey: workspaceGmailQueryKey(workspaceId),
    queryFn: () => getWorkspaceGmailConnection(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  // The Gmail card stays off the page until connecting can be done at all.
  const gmailShown = Boolean(gmailQuery.data && (gmailQuery.data.available || gmailQuery.data.status))
  // A mailbox that is not Gmail: the owner's web host or mail provider. A
  // workspace sends from one mailbox, so whichever kind is connected has the
  // section to itself, and with neither connected the owner is offered both.
  const mailboxQuery = useQuery({
    queryKey: workspaceMailboxQueryKey(workspaceId),
    queryFn: () => getWorkspaceMailboxConnection(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const mailboxInUse = Boolean(mailboxQuery.data?.status)
  const gmailInUse = Boolean(gmailQuery.data?.status)
  const mailboxShown = mailboxInUse || Boolean(mailboxQuery.data?.can_manage && !gmailInUse && !mailboxQuery.data.gmail_connected)

  const replyTo = values.replyTo.trim()
  const bookingUrl = errors.bookingLink ? null : bookingLinkFromPaste(values.bookingLink)
  const bookingProvider = bookingUrl ? schedulerName(bookingUrl) : null

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title="Email & booking"
        description="The emails your clients receive and the link they book calls with. Outreach to podcast hosts is set up under Integrations."
        actions={(
          <Button type="button" variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
            <Maximize2 className="mr-2 h-4 w-4" aria-hidden="true" />Preview as a client
          </Button>
        )}
      />

      <div className="grid min-w-0 items-start gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-6">
          <section id="client-email-sender" aria-label="Client email sender" className="min-w-0 scroll-mt-24">
            {gmailShown && !mailboxInUse && <WorkspaceGmailCard workspaceId={workspaceId} />}
            {mailboxShown && (
              <div className={gmailShown && !mailboxInUse ? 'mt-4' : undefined}>
                <WorkspaceMailboxCard workspaceId={workspaceId} besideGmail={gmailShown && !mailboxInUse} />
              </div>
            )}
            {!gmailShown && !mailboxShown && (
              <Card>
                <CardContent className="flex items-start gap-3 p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    <Mail className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold">Client email sender</h2>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {gmailQuery.isLoading || mailboxQuery.isLoading
                        ? 'Checking which mailbox sends your client emails…'
                        : `Client emails are sent from the Get On A Pod mailbox, signed ${delivery.senderName}.`}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </section>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Replies</CardTitle>
              <CardDescription>Where a client’s reply to one of your emails goes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              <Label htmlFor="client-contact-email">Reply-to email</Label>
              <Input
                id="client-contact-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                maxLength={254}
                value={values.replyTo}
                disabled={disabled}
                placeholder={ownerEmail ?? 'hello@youragency.com'}
                onChange={(event) => setField('replyTo', event.target.value)}
                aria-invalid={errors.replyTo ? true : undefined}
                aria-describedby={errors.replyTo ? 'client-contact-email-error' : 'client-contact-email-hint'}
              />
              {errors.replyTo ? (
                <p id="client-contact-email-error" role="alert" className="text-xs text-destructive">{errors.replyTo}</p>
              ) : (
                <div id="client-contact-email-hint" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground">
                  <span className="flex items-center gap-1">
                    {replyTo
                      ? 'Client replies go here.'
                      : ownerEmail ? `Not set, so replies go to the workspace owner, ${ownerEmail}.` : 'Not set, so replies go to the workspace owner.'}
                    <InfoTip topic="which emails use this address">
                      It is the reply-to on intake invitations, reminders, shortlist and booking emails.
                    </InfoTip>
                  </span>
                  {!replyTo && ownerEmail && !disabled && (
                    <button type="button" className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setField('replyTo', ownerEmail)}>
                      Use {ownerEmail}
                    </button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Booking</CardTitle>
              <CardDescription>The call link on prospect dashboards that have no call to action of their own.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Label htmlFor="workspace-booking-link">Booking link or embed code</Label>
              {/* A textarea because "embed code" is a block of script, and
                  that is what a scheduler puts on the clipboard. */}
              <Textarea
                id="workspace-booking-link"
                {...notACredentialField}
                rows={2}
                maxLength={6_000}
                value={values.bookingLink}
                disabled={disabled}
                onChange={(event) => setField('bookingLink', event.target.value)}
                placeholder="https://calendly.com/your-agency/intro or paste the whole embed snippet"
                className="font-mono text-xs"
                aria-invalid={errors.bookingLink ? true : undefined}
                aria-describedby={errors.bookingLink ? 'workspace-booking-link-error' : 'workspace-booking-link-hint'}
              />
              {errors.bookingLink && <p id="workspace-booking-link-error" role="alert" className="text-xs text-destructive">{errors.bookingLink}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Which scheduler it is, said back, so a wrong paste is
                    caught here and not by a prospect. */}
                <p id="workspace-booking-link-hint" className="min-w-0 flex-1 basis-48 text-xs leading-5 text-muted-foreground" aria-live="polite">
                  {bookingUrl
                    ? bookingProvider
                      ? `${bookingProvider} link detected. It loads inline on prospect dashboards.`
                      : 'Link detected. It opens in a new tab from prospect dashboards.'
                    : 'Paste a scheduler address, or the embed code it gives you.'}
                </p>
                {bookingUrl && (
                  <Button type="button" size="sm" variant="outline" asChild>
                    <a href={bookingUrl} target="_blank" rel="noopener noreferrer">
                      Test link<ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs leading-5 text-muted-foreground">
            <Send className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Pitches to podcast hosts do not use anything on this page. They are sent from the mailboxes in your sending platform.{' '}
              <Link to={integrationsHref} className="font-medium text-primary underline-offset-4 hover:underline">Open Integrations</Link>
            </span>
          </p>

          {!canManageClientBrand && (
            <p className="text-sm text-muted-foreground">The reply address and booking link are not available for your role.</p>
          )}
        </div>

        <ClientPreviewPanel
          brand={brand}
          delivery={delivery}
          defaultSurface="email"
          fullOpen={previewOpen}
          onFullOpenChange={setPreviewOpen}
          domainHref={domainHref}
          emailHref={emailHref}
          className={cn('md:sticky', stickyClassName)}
        />
      </div>
    </div>
  )
}
