import { useState } from 'react'

import { SPRINT_SAMPLES } from '@/lib/sprintContent'

const TABS = [
  { id: 'invite', label: 'The invitation' },
  { id: 'show', label: 'The show page' },
  { id: 'follow', label: 'The follow-up' },
] as const

type SampleTab = (typeof TABS)[number]['id']

interface SampleEmailProps {
  tag: string
  email: { subject: string; body: string[] }
}

const SampleEmail = ({ tag, email }: SampleEmailProps) => (
  <div className="sample-panel">
    <span className="panel-label">{tag}</span>
    <h3>{email.subject}</h3>
    {email.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
  </div>
)

/** Pick an industry, then read the invitation, show page and follow-up written for it. */
export const SprintSamples = () => {
  const [industry, setIndustry] = useState(SPRINT_SAMPLES[0].id)
  const [tab, setTab] = useState<SampleTab>('invite')
  const sample = SPRINT_SAMPLES.find((item) => item.id === industry) ?? SPRINT_SAMPLES[0]

  return (
    <section className="section samples" id="sample-invite" aria-labelledby="example-title">
      <div className="wrap">
        <p className="eyebrow">Sample guest invitation</p>
        <h2 id="example-title">What lands in an owner’s inbox.</h2>
        <p className="lead">Pick a firm. Read the invitation, the show page the owner sees and the note you send after the recording.</p>
        <fieldset className="example-shell industry-chooser">
          <legend className="sr-only">Choose the kind of firm for the sample outreach</legend>
          <span className="chooser-label">Choose your firm</span>
          <div className="industry-chips">
            {SPRINT_SAMPLES.map((item) => (
              <label key={item.id}>
                <input
                  className="industry-radio"
                  type="radio"
                  name="industry"
                  value={item.id}
                  checked={item.id === industry}
                  onChange={() => setIndustry(item.id)}
                />
                {item.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="example-grid">
          <div>
            <p className="example-intro">{sample.intro}</p>
          </div>
          <fieldset className="sample-desk">
            <legend className="sr-only">Explore the invitation, show page and follow-up examples</legend>
            <div className="sample-tabs">
              {TABS.map((item) => (
                <label key={item.id}>
                  <input
                    className="sample-switch"
                    type="radio"
                    name="sample"
                    value={item.id}
                    checked={item.id === tab}
                    onChange={() => setTab(item.id)}
                  />
                  {item.label}
                </label>
              ))}
            </div>
            {tab === 'invite' ? <SampleEmail tag="Sample email · Subject line" email={sample.invite} /> : null}
            {tab === 'show' ? (
              <div className="sample-panel sample-show">
                <span className="panel-label">Sample show page</span>
                <h3>{sample.show.name}</h3>
                <p>{sample.show.premise}</p>
                <p className="show-topic"><strong>For your interview</strong><br />{sample.show.question}</p>
              </div>
            ) : null}
            {tab === 'follow' ? <SampleEmail tag="Sample email · After recording" email={sample.followUp} /> : null}
          </fieldset>
        </div>
      </div>
    </section>
  )
}
