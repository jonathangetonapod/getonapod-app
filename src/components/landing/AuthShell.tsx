import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import PageSEO from '@/components/seo/PageSEO'
import { Chrome, Shot } from '@/components/landing/Shot'
import '@/styles/agencyLanding.css'

interface AuthShellProps {
  title: string
  description: string
  path: string
  heading: string
  standfirst?: string
  children: ReactNode
  /** The other door. Every auth page has exactly one. */
  footer: ReactNode
  /** Signed-in-but-stuck states render in a narrower column. */
  tone?: 'form' | 'notice'
  /** Shown above the heading, e.g. a step indicator. */
  lead?: ReactNode
  /**
   * Replaces the panel's default screenshot. A custom panel also stays on a
   * narrow screen, under the form, because it carries content (what you are
   * buying), not just decoration.
   */
  panel?: ReactNode
}

/**
 * The workspace you are signing in to. A notice screen has just told someone
 * they cannot get in, and selling them the workspace underneath it reads as
 * tone deafness, so it says less.
 */
const DefaultPanel = ({ tone }: { tone: 'form' | 'notice' }) => (
  <>
    <p className="gp-eyebrow gp-eyebrow-onband">
      {tone === 'notice' ? 'Get On A Pod' : 'Your workspace'}
    </p>
    <h2>
      {tone === 'notice'
        ? 'Podcast placement, from the first pitch to the booked show.'
        : 'Everything you sent, everyone who replied, every show booked.'}
    </h2>
    <div className="gp-frame gp-frame-dark">
      <Chrome url="podcasts.yourbrand.com" />
      <Shot
        src="/shots/hero.png"
        alt="The workspace client list: five agency clients, each with their contact, outreach setup progress, and status."
        placeholder="shots/hero.png — main workspace"
        ratio="16 / 10"
      />
    </div>
  </>
)

/**
 * The frame every auth page sits in.
 *
 * Split screen: the form on the paper ground the marketing page uses, and a
 * dark panel showing the workspace you are signing in to. Signing in used to
 * drop you onto a plain card with none of the identity of the page you came
 * from — a different product, as far as the eye is concerned. The panel is
 * decorative and drops away below the breakpoint, so the form is never the
 * thing that gets squeezed.
 *
 * It carries no auth logic of its own; the pages own that.
 */
export const AuthShell = ({
  title,
  description,
  path,
  heading,
  standfirst,
  children,
  footer,
  tone = 'form',
  lead,
  panel,
}: AuthShellProps) => (
  <div className={panel ? 'gp-page gp-auth-split gp-auth-split-panel' : 'gp-page gp-auth-split'}>
    <PageSEO
      title={title}
      description={description}
      path={path}
      // An auth page has nothing for a search engine and everything for a
      // phisher's search result. Keep it out of the index.
      noindex
    />

    <div className="gp-auth-col">
      <Link className="gp-mark" to="/">
        <span className="gp-mark-dot" aria-hidden="true"><i /></span>
        Get On A Pod
      </Link>

      <main className={tone === 'notice' ? 'gp-auth-main gp-auth-narrow' : 'gp-auth-main'}>
        {lead}
        <h1>{heading}</h1>
        {standfirst && <p className="gp-auth-standfirst">{standfirst}</p>}
        {children}
        <p className="gp-auth-foot">{footer}</p>

        {/* Several of these screens end by telling someone to ask an
            administrator. Until now none of them said who, and the only
            address in the product is on the marketing page they are no longer
            looking at. One line, on every auth screen, so being stuck is never
            a dead end. */}
        <p className="gp-auth-help">
          Stuck? <a href="mailto:jonathan@getonapod.com">jonathan@getonapod.com</a>
        </p>
      </main>

      <p className="gp-auth-copyright">© {new Date().getFullYear()} Get On A Pod</p>
    </div>

    <aside className="gp-auth-aside">
      <div className="gp-auth-glow" aria-hidden="true" />
      <div className="gp-auth-aside-in">
        {panel ?? <DefaultPanel tone={tone} />}
      </div>
    </aside>
  </div>
)
