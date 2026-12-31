import { useRef, type KeyboardEvent } from 'react';

import {
  SPRINT_AUDIENCE_GOAL,
  SPRINT_AUDIENCES,
  SPRINT_CAL_URL,
  SPRINT_PROFILES,
  SPRINT_STAGES,
  type SprintStage,
} from '@/lib/sprintContent';

import type { SprintGuestSelection } from './SprintPipeline';
import { useNudge } from './useNudge';
import { SprintStudioStage } from './SprintStudioStages';

const AUDIENCE_LABEL = { sell: 'Buyer relationships', buy: 'Customer research', referral: 'Partnerships' };

interface SprintStudioProps {
  selection: SprintGuestSelection
  stage: SprintStage
  onSelect: (selection: SprintGuestSelection) => void
  onStage: (stage: SprintStage) => void
}

/** The outreach studio: one fictional guest followed from invitation to staying in touch. */
export const SprintStudio = ({ selection, stage, onSelect, onStage }: SprintStudioProps) => {
  const { audience, index } = selection;
  const guest = SPRINT_PROFILES[audience][index];
  const position = SPRINT_STAGES.findIndex((item) => item.id === stage) + 1;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const stageRefs = useRef<Partial<Record<SprintStage, HTMLButtonElement | null>>>({});
  const panelRef = useNudge<HTMLDivElement>([audience, index, stage]);

  const goTo = (next: SprintStage, focus = false) => {
    onStage(next);
    if (focus) stageRefs.current[next]?.focus({ preventScroll: true });
  };

  const onTabKey = (event: KeyboardEvent, j: number) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const count = SPRINT_AUDIENCES.length;
    const n = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
      : (j + (['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1) + count) % count;
    onSelect({ audience: SPRINT_AUDIENCES[n], index: 0 });
    onStage('email');
    tabRefs.current[n]?.focus();
  };

  return (
    <section className="section invite" id="invitation"><div className="container">
      <div className="eyebrow" style={{ color: '#ffbf9f' }}>TRY IT · FOLLOW ONE GUEST FROM INVITATION TO FOLLOW-UP</div>
      <h2 className="display section-title">See how the <em>conversation starts.</em></h2>
      <p className="section-intro">Choose a guest below, then click through the six steps. See the invitation they receive, how you prepare, and what a relevant business follow-up could look like.</p>
      <div className="invite-layout">
        <div aria-label="Sample invitation audience" className="invite-sidebar" role="tablist" aria-orientation="vertical">
          {SPRINT_AUDIENCES.map((key, j) => (
            <button
              key={key}
              ref={(el) => { tabRefs.current[j] = el; }}
              id={`audience-tab-${key}`}
              aria-controls="studio-panel"
              aria-selected={key === audience}
              tabIndex={key === audience ? 0 : -1}
              className={key === audience ? 'invite-choice active' : 'invite-choice'}
              role="tab"
              type="button"
              onClick={() => { onSelect({ audience: key, index: 0 }); onStage('email'); }}
              onKeyDown={(event) => onTabKey(event, j)}
            ><span>Example 0{j + 1}</span><strong>{AUDIENCE_LABEL[key]}</strong></button>
          ))}
          <div className="sector-picker"><label htmlFor="guest-profile">Choose a guest profile</label>
            <select id="guest-profile" value={index} onChange={(event) => { onSelect({ audience, index: Number(event.target.value) }); onStage('email'); }}>
              {SPRINT_PROFILES[audience].map((item, j) => <option key={item.company} value={j}>{item.company}</option>)}
            </select>
          </div>
          <div className="studio-target"><small>WHO YOU WANT TO MEET</small><strong>{guest.role} · {guest.company}</strong><p>{SPRINT_AUDIENCE_GOAL[audience]}</p></div>
          <div aria-hidden="true" className="studio-progress"><span>0{position} / 06</span><i><b style={{ width: `${(position / 6) * 100}%` }} /></i></div>
          <div className="invite-side-note">Illustrative scenario, not an actual booking or deal. Every campaign is tailored to your approved list and show angle.</div>
        </div>
        <div className="invite-mail new-mail" id="studio-panel" role="tabpanel" aria-labelledby={`audience-tab-${audience}`}>
          <div className="studio-top"><span><i /> GUEST JOURNEY</span><span>{guest.company}</span></div>
          <div aria-label="Preview stage" className="stage-tabs" role="group">
            {SPRINT_STAGES.map((item, j) => (
              <button
                key={item.id}
                ref={(el) => { stageRefs.current[item.id] = el; }}
                aria-pressed={item.id === stage}
                className={item.id === stage ? 'active' : ''}
                type="button"
                onClick={() => goTo(item.id)}
              ><span>0{j + 1}</span>{item.label}</button>
            ))}
          </div>
          <div ref={panelRef} className="stage-content">
            <SprintStudioStage stage={stage} audience={audience} guest={guest} onStage={goTo} />
          </div>
        </div>
      </div>
      <div className="studio-bottom"><div><span>01–06 / THE RELATIONSHIP JOURNEY</span><strong>One guest. One thoughtful invitation. A reason to stay connected.</strong></div><a href={SPRINT_CAL_URL} rel="noopener" target="_blank">Bring us two people you'd love to meet ↗</a></div>
    </div></section>
  );
};
