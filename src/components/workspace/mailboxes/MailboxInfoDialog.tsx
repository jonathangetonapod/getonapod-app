import { RefreshCw, Send } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { timeZoneShortName, type MailboxOverview } from '@/lib/mailboxView'
import type { WorkspaceMailboxesResponse } from '@/services/workspaceCampaigns'

export type MailboxInfoTopic = 'coverage' | 'sync'

interface MailboxInfoDialogProps {
  topic: MailboxInfoTopic
  overview: MailboxOverview
  data?: WorkspaceMailboxesResponse
  providerLabel: string | null
  syncedAgo: string | null
  onTopicChange: (topic: MailboxInfoTopic) => void
  onClose: () => void
}

/** What the numbers cover, and what the sending platform does and does not let this page do. */
export const MailboxInfoDialog = ({ topic, overview, data, providerLabel, syncedAgo, onTopicChange, onClose }: MailboxInfoDialogProps) => {
  const platform = providerLabel ?? 'Your sending platform'
  const zone = data?.send_day_timezone
  const zoneName = timeZoneShortName(zone)
  const limits = [
    data?.capabilities?.mailboxSendHistory === false ? 'read daily send counts' : null,
  ].filter(Boolean)
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="mbx-dialog" data-testid="mailbox-info">
        <div className="mbx-dhead">
          <DialogTitle asChild><h2>{topic === 'coverage' ? 'Sent today' : 'Mailbox sync'}</h2></DialogTitle>
          <DialogDescription className="sr-only">How these figures are counted.</DialogDescription>
        </div>
        {topic === 'coverage' ? (
          <div className="mbx-dbody">
            <div className="mbx-box">
              <h3><Send size={17} strokeWidth={1.75} aria-hidden="true" />Today’s sending volume</h3>
              <p>
                {overview.sentToday === null
                  ? 'No send counts were reported'
                  : `${overview.sentToday.toLocaleString()} sends reported`}
                {' '}across {overview.reporting.toLocaleString()} of {overview.active.toLocaleString()} active mailboxes.
                The combined daily limit of those active mailboxes is {overview.capacity.toLocaleString()}.
                {zone ? ` Counts reset at midnight ${zoneName ?? zone} (${zone}).` : ''}
              </p>
            </div>
            <p>
              Only active mailboxes count toward capacity; one that is disconnected, in error or paused adds nothing.
              A dash means {platform} did not supply a number. A zero means it reported zero.
              {overview.partial ? ' Only some mailboxes reported today, so the total is a minimum.' : ''}
              {overview.limitUnknown > 0 ? ` ${overview.limitUnknown.toLocaleString()} active ${overview.limitUnknown === 1 ? 'mailbox has' : 'mailboxes have'} no daily limit reported, so capacity is a minimum too.` : ''}
            </p>
            <p>Warmup mail is counted separately and never added to these sends. The overview follows the client selector and stays put as you filter the list.</p>
          </div>
        ) : (
          <div className="mbx-dbody">
            <div className="mbx-box">
              <h3><RefreshCw size={17} strokeWidth={1.75} aria-hidden="true" />{platform}</h3>
              <p>
                {syncedAgo ? `Last synced ${syncedAgo}` : 'Not synced yet'}
                {data?.provider_workspace_name ? ` from ${data.provider_workspace_name}` : ''}.
                Refresh reads every mailbox again; client assignments are kept here and are not changed by it.
              </p>
            </div>
            {limits.length > 0 && (
              <p>{platform} does not let this page {limits.join(' or ')}. Manage {limits.length === 1 ? 'that' : 'those'} in {platform}; this page shows the latest it reports.</p>
            )}
            {data?.analytics_errors?.length ? (
              <p>Some figures could not be refreshed: {data.analytics_errors.join(' ')}</p>
            ) : null}
            <p>A mailbox that cannot send has to be fixed in {platform}. Assigning a client does not repair a connection, and a mailbox only reads as sending again after a refresh confirms it.</p>
          </div>
        )}
        <div className="mbx-dfoot">
          <button type="button" className="mbx-btn mbx-outline" onClick={() => onTopicChange(topic === 'coverage' ? 'sync' : 'coverage')}>
            {topic === 'coverage' ? `About ${providerLabel ?? 'the sync'}` : 'About sent counts'}
          </button>
          <button type="button" className="mbx-btn mbx-primary" onClick={onClose}>Got it</button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
