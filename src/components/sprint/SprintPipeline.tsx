import {
  SPRINT_AUDIENCES,
  SPRINT_PIPELINE_STATUS,
  SPRINT_PROFILES,
  type SprintAudience,
} from '@/lib/sprintContent';

import { useNudge } from './useNudge';

export interface SprintGuestSelection {
  audience: SprintAudience
  index: number
}

const AUDIENCE_TAB: Record<SprintAudience, string> = { sell: 'Buyers', buy: 'Research', referral: 'Partners' };

interface SprintPipelineProps {
  selection: SprintGuestSelection
  onSelect: (selection: SprintGuestSelection) => void
  onInvite: (audience: SprintAudience, index?: number) => void
}

/** "Who would you put on the mic?" A sample guest pipeline over nine fictional guests. */
export const SprintPipeline = ({ selection, onSelect, onInvite }: SprintPipelineProps) => {
  const { audience, index } = selection;
  const guests = SPRINT_PROFILES[audience];
  const guest = guests[index];
  const detailRef = useNudge<HTMLDivElement>([audience, index]);

  return (
    <section className="section pipeline-feature" id="guest-pipeline"><div className="container pipeline-feature-grid">
      <div className="pipeline-intro"><div className="eyebrow orange">Your target accounts, on the guest list</div><h2 className="display section-title">Who would you <em>put on the mic?</em></h2><p className="section-intro">Explore buyer profiles and supporting research or partner conversations. Every guest on your real target list is approved by you before we send an invitation.</p><a className="text-link" href="#invitation">Step into the outreach studio ↗</a><div className="pipeline-note"><span>01</span> Research the guest <span>02</span> Find the story <span>03</span> Invite them</div></div>
      <div className="pipeline-wrap"><div className="pipeline-label"><span>YOUR TARGET-ACCOUNT GUEST PIPELINE</span><span>INTERACTIVE EXAMPLE</span></div>
        <div className="pipeline">
          <div className="pipe-head"><div className="pipe-icon">↗</div><div><strong>Guest pipeline</strong><small>Target decision-makers · sample view</small></div><span className="pipe-status"><i /> Sprint</span></div>
          <div aria-label="Example pipeline audience" className="pipe-tabs" role="group">
            {SPRINT_AUDIENCES.map((key) => (
              <button key={key} type="button" className={key === audience ? 'active' : undefined} aria-pressed={key === audience} onClick={() => onSelect({ audience: key, index: 0 })}>{AUDIENCE_TAB[key]}</button>
            ))}
          </div>
          <div className="pipe-summary"><div><small>Target accounts</small><b>150+</b></div><div><small>Recording goal</small><b>5<span> guests</span></b></div><div><small>Sprint window</small><b>45<span> days</span></b></div></div>
          <div className="pipe-table"><div className="pipe-table-head"><span>SELECT A GUEST PROFILE</span><span>EXAMPLE STATUS</span></div>
            <div>
              {guests.map((item, j) => {
                const status = SPRINT_PIPELINE_STATUS[j];
                return (
                  <button key={item.company} type="button" className="pipe-row" aria-pressed={j === index} aria-label={`Explore ${item.company}, ${item.role}`} onClick={() => onSelect({ audience, index: j })}>
                    <i className={`mini-avatar ${status.avatar}`}>{item.initial}</i>
                    <div className="pipe-profile"><b>{item.company}</b><small>{item.role}</small></div>
                    <span className={`pipe-pill ${status.tone}`}>{status.label}</span>
                  </button>
                );
              })}
            </div>
            <div ref={detailRef} aria-live="polite" className="pipe-detail"><small>Sample interview angle</small><strong>{guest.question}</strong><p>{guest.show} · {guest.role}</p></div>
          </div>
          <div className="pipe-bottom"><span>01 Research <i>→</i> 02 Invite <i>→</i> 03 Record</span><a href="#invitation" onClick={() => onInvite(audience, index)}>Explore this invitation ↗</a></div>
        </div>
        <div className="pipe-float"><span className="check">✓</span><div><strong>A conversation, not a pitch.</strong><small>45 minutes with a person you want to know.</small></div></div>
        <p className="pipeline-caption">Explore nine fictional guest profiles. This is an example workflow, not a live client dashboard.</p>
      </div>
    </div></section>
  );
};
