import { useState } from 'react';

import {
  SPRINT_CAL_URL,
  sprintFollowUpEmail,
  sprintGuestReply,
  sprintInvitationEmail,
  sprintOutcome,
  type SprintAudience,
  type SprintGuestProfile,
  type SprintOutcome,
  type SprintStage,
} from '@/lib/sprintContent';

import { useNudge } from './useNudge';

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
};

const CopyButton = ({ text, label, failed }: { text: string; label: string; failed: string }) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <button className="copy-btn" type="button" onClick={async () => setState((await copyText(text)) ? 'copied' : 'failed')}>
      {state === 'copied' ? 'Copied ✓' : state === 'failed' ? failed : `${label} ↗`}
    </button>
  );
};

interface StageNavProps {
  back?: SprintStage
  next?: SprintStage
  nextLabel?: string
  onStage: (stage: SprintStage, focus?: boolean) => void
}

const StageNav = ({ back, next, nextLabel, onStage }: StageNavProps) => (
  <div className="studio-next">
    {back && <button className="studio-back" type="button" onClick={() => onStage(back, true)}>← Back</button>}
    {next
      ? <button className="next-stage" type="button" onClick={() => onStage(next, true)}>{nextLabel}<span>→</span></button>
      : <a className="next-stage" href={SPRINT_CAL_URL} rel="noopener" target="_blank">Build a show for your business <span>↗</span></a>}
  </div>
);

const Relationship = ({ audience, guest }: { audience: SprintAudience; guest: SprintGuestProfile }) => {
  const [outcome, setOutcome] = useState<SprintOutcome>('later');
  const result = sprintOutcome(outcome, audience, guest);
  const ref = useNudge<HTMLDivElement>([outcome], 3);
  const choices: [SprintOutcome, string][] = [['later', 'Happy to stay in touch'], ['open', 'Open to talking business'], ['silent', 'No response']];
  return (
    <>
      <div aria-label="Guest response" className="relationship-choices" role="group">
        {choices.map(([key, label]) => (
          <button key={key} type="button" className={key === outcome ? 'active' : undefined} aria-pressed={key === outcome} onClick={() => setOutcome(key)}>{label}</button>
        ))}
      </div>
      <div ref={ref} aria-live="polite" className="relationship-result"><small>{result.label}</small><p>{result.reply}</p><div className="outcome-action"><small>YOUR NEXT STEP</small><b>{result.action}</b><p>{result.message}</p></div></div>
    </>
  );
};

interface SprintStudioStageProps {
  stage: SprintStage
  audience: SprintAudience
  guest: SprintGuestProfile
  onStage: (stage: SprintStage, focus?: boolean) => void
}

/** One step of the guest journey in the outreach studio. */
export const SprintStudioStage = ({ stage, audience, guest, onStage }: SprintStudioStageProps) => {
  const person = `${guest.role} · ${guest.company}`;

  if (stage === 'email') {
    const body = sprintInvitationEmail(audience, guest);
    return (
      <>
        <div className="mail-meta"><span>TO / {person}</span><b>PRIVATE INVITATION</b></div>
        <h3 className="mail-subject">{guest.subject}</h3>
        <div className="mail-body">{body}</div>
        <div className="studio-insight"><small>WHY THIS OPENS A DOOR</small><p>{guest.why}</p></div>
        <div className="mail-foot"><span>Show: {guest.show} · Replace bracketed details with verified research.</span><CopyButton key={guest.subject} text={`Subject: ${guest.subject}\n\n${body}`} label="Copy sample email" failed="Select the email text to copy" /></div>
        <StageNav next="show" nextLabel="See what the guest sees" onStage={onStage} />
      </>
    );
  }

  if (stage === 'show') {
    return (
      <>
        <div className="smallcaps">Guest-facing show page · Example</div>
        <div className="stage-show-layout"><div className="stage-cover" data-audience={audience}><small>YOUR BUSINESS PRESENTS</small><strong>{guest.show}</strong><span>THE GUEST’S PERSPECTIVE</span></div><div><h3>{guest.show}</h3><p>Conversations exploring {guest.topic}.</p><div className="show-facts"><span>45 min · Recorded interview</span><span>Questions shared in advance</span><span>Hosted by someone on your team</span></div></div></div>
        <div className="studio-insight"><small>WHAT THE GUEST KNOWS</small><p>A real interview about their experience. No obligation to evaluate a product or take a sales call. Agree on recording and publishing before the interview.</p></div>
        <StageNav back="email" next="reply" nextLabel="See an illustrative reply" onStage={onStage} />
      </>
    );
  }

  if (stage === 'reply') {
    return (
      <>
        <div className="smallcaps">Illustrative reply · Not a real response</div><h3>From a cold email to a calendar invite.</h3>
        <div className="reply-thread"><div className="reply-person"><span className="reply-avatar">{guest.initial}</span><div><b>{person}</b><small>Example guest reply</small></div></div><p>{sprintGuestReply(audience)}</p></div>
        <div className="studio-booking"><div className="book-icon">✓</div><div><b>Interview confirmed · example</b><p>45-minute recording · Calendar invite and guest brief</p></div></div>
        <div className="studio-insight"><small>WE HANDLE THE LOGISTICS</small><p>Our team coordinates availability, sends reminders and handles rescheduling. An accepted invitation is not a completed interview.</p></div>
        <StageNav back="show" next="interview" nextLabel="Open the guest brief" onStage={onStage} />
      </>
    );
  }

  if (stage === 'interview') {
    return (
      <>
        <div className="smallcaps">Your interview prep · Example guest brief</div><h3>Make the first conversation count.</h3>
        <div className="studio-brief"><div><small>GUEST</small><b>{person}</b></div><div><small>EPISODE ANGLE</small><b>{guest.subject}</b></div></div>
        <div className="studio-questions">{[guest.question, ...guest.followUps].map((q, j) => <div key={q}><span>{`0${j + 1}`}</span><b>{q}</b></div>)}</div>
        <div className="studio-insight"><small>THE HOST'S ROLE</small><p>Deepak helps you prepare thoughtful questions and practice your delivery. Listen to the guest’s experience and explore their perspective with open questions.</p></div>
        <StageNav back="reply" next="follow" nextLabel="See the thank-you email" onStage={onStage} />
      </>
    );
  }

  if (stage === 'follow') {
    const follow = sprintFollowUpEmail(guest);
    return (
      <>
        <div className="smallcaps">Example follow-up · After the interview</div><h3>Keep the relationship going.</h3>
        <div className="follow-message"><small>SUBJECT / Thanks for joining me</small><p className="mail-body">{follow}</p><CopyButton key={guest.subject} text={`Subject: Thanks for joining me\n\n${follow}`} label="Copy sample follow-up" failed="Select the text to copy" /></div>
        <div className="follow-ethical">Thank the guest first. Share the recording when ready and agreed. Ask permission before discussing business.</div>
        <StageNav back="interview" next="relationship" nextLabel="Explore what happens next" onStage={onStage} />
      </>
    );
  }

  return (
    <>
      <div className="smallcaps">Relationship path · Illustrative scenarios</div><h3>Not every conversation needs to become a deal.</h3><p>Choose how the guest responds to your thank-you. The next step follows their lead.</p>
      <Relationship key={`${audience}-${guest.subject}`} audience={audience} guest={guest} />
      <div className="follow-ethical">The sprint earns the first conversation. Sales, referrals and partnerships depend on mutual interest and what happens afterward.</div>
      <StageNav back="follow" onStage={onStage} />
    </>
  );
};
