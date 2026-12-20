import { Activity, ArrowRight, CircleAlert, CircleCheck, Loader2, Send } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ProviderTile, StatePill, Tile } from './BillingParts'
import { AI_TEST_MESSAGE, aiProviderInfo, type AiConnection, type AiTestOutcome } from './useAiConnection'

interface TestLineProps { outcome: AiTestOutcome | undefined; testing: boolean }

/** The result of the last test, announced politely where the button is. */
export const TestLine = ({ outcome, testing }: TestLineProps) => (
  <div className="bill-testline" role="status" data-tone={outcome === 'invalid' ? 'bad' : outcome === 'valid' ? undefined : 'muted'}>
    {testing ? 'Testing connection…' : outcome && (
      <>
        {outcome === 'valid'
          ? <CircleCheck width={15} height={15} aria-hidden="true" />
          : <CircleAlert width={15} height={15} aria-hidden="true" />}
        {AI_TEST_MESSAGE[outcome]}
      </>
    )}
  </div>
)

interface TestButtonProps { testing: boolean; disabled: boolean; onClick: () => void }

export const TestButton = ({ testing, disabled, onClick }: TestButtonProps) => (
  <button type="button" className="bill-btn bill-outline" disabled={disabled} aria-busy={testing} onClick={onClick}>
    {testing
      ? <Loader2 className="bill-spin" width={17} height={17} aria-hidden="true" />
      : <Activity width={17} height={17} strokeWidth={1.75} aria-hidden="true" />}
    {testing ? 'Testing…' : 'Test connection'}
  </button>
)

interface BillingProvidersProps {
  /** Only the workspace owner (or a platform admin) may see or change the key. */
  keyOwner: boolean
  connection: AiConnection
  campaignsHref: string
  onManage: () => void
}

export const BillingProviders = ({ keyOwner, connection, campaignsHref, onManage }: BillingProvidersProps) => {
  const { keysQuery, keys, activeProvider, outcomes, testing, test } = connection
  const info = activeProvider ? aiProviderInfo(activeProvider) : null
  const connected = Boolean(activeProvider && keys?.[activeProvider]?.configured)
  const outcome = activeProvider ? outcomes[activeProvider] : undefined
  const testingActive = Boolean(activeProvider) && testing === activeProvider

  return (
    <section className="bill-card bill-providers" aria-labelledby="bill-providers-heading">
      <div className="bill-providers-intro">
        <h2 id="bill-providers-heading">Provider accounts</h2>
        <p>Your AI and sending providers bill you separately.</p>
      </div>

      <div className="bill-service">
        {!keyOwner ? (
          <div className="bill-identity">
            <ProviderTile provider={null} />
            <div><b>AI provider</b><small>Ask your workspace owner to connect or update your Claude, OpenAI or OpenRouter key.</small></div>
          </div>
        ) : keysQuery.isLoading ? (
          <div className="bill-identity" role="status">
            <ProviderTile provider={null} />
            <div><b>AI provider</b><small>Checking your connection…</small></div>
          </div>
        ) : !keys ? (
          <>
            <div className="bill-identity" role="alert">
              <ProviderTile provider={null} />
              <div><b>AI provider</b><small>We couldn’t load your AI provider. Nothing has been changed.</small></div>
            </div>
            <div className="bill-controls">
              <button type="button" className="bill-btn bill-outline" disabled={keysQuery.isFetching} onClick={() => void keysQuery.refetch()}>Try again</button>
            </div>
          </>
        ) : (
          <>
            <div className="bill-identity">
              <ProviderTile provider={connected ? activeProvider : null} />
              <div>
                <div className="bill-flex">
                  <b>{connected && info ? info.name : 'AI provider'}</b>
                  {!connected ? <StatePill label="Not connected" tone="muted" />
                    : outcome === 'invalid' ? <StatePill label="Needs attention" tone="bad" />
                    : <StatePill label="Connected" />}
                </div>
                <small>{connected ? 'AI for research, pitches and replies' : 'Connect Claude, OpenAI or OpenRouter to run research, pitches and replies.'}</small>
                <TestLine outcome={outcome} testing={testingActive} />
              </div>
            </div>
            <div className="bill-controls">
              {connected && activeProvider && (
                <TestButton testing={testingActive} disabled={testing !== null} onClick={() => test(activeProvider)} />
              )}
              <button type="button" className="bill-btn bill-primary" onClick={onManage}>
                {!connected ? 'Connect provider' : outcome === 'invalid' ? 'Replace key' : 'Manage'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="bill-service">
        <div className="bill-identity">
          <Tile icon={Send} kind="send" />
          <div><b>Sending accounts</b><small>Instantly, Email Bison or ReachInbox</small></div>
        </div>
        <div className="bill-controls">
          <Link className="bill-btn bill-outline" to={campaignsHref} aria-label="Sending accounts: open Client Campaigns">
            Client Campaigns<ArrowRight width={15} height={15} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}
