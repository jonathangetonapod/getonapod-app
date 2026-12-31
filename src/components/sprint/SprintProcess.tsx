import { useState } from 'react';

import { SPRINT_CAL_URL, SPRINT_PROCESS } from '@/lib/sprintContent';

const withBold = (body: string, bold?: string) => {
  if (!bold || !body.includes(bold)) return body;
  const [before, after] = body.split(bold);
  return <>{before}<strong>{bold}</strong>{after}</>;
};

/** "You host the room. We fill it." Picking a step shows what it produces. */
export const SprintProcess = () => {
  const [selected, setSelected] = useState(0);
  const step = SPRINT_PROCESS[selected];

  return (
    <section className="section process" id="how"><div className="container"><div className="eyebrow orange">The process</div><h2 className="display section-title">You host the room.<br /><em>We fill it.</em></h2>
      <div className="process-grid">
        <div className="process-sticky"><div aria-hidden="true" className="big-numeral">05</div><p>Five steps from setup to recorded interviews. Select a step to see what it produces.</p>
          <div aria-live="polite" className="process-detail"><span>{step.label}</span><strong>{step.output}</strong><p>{step.note}</p></div>
          <div aria-hidden="true" className="process-progress"><b style={{ width: `${(selected + 1) * 20}%` }} /></div>
          <a className="button button--dark" href={SPRINT_CAL_URL} rel="noopener" target="_blank">Talk through your guest list <span className="arrow-icon">↗</span></a>
        </div>
        <div className="steps">
          {SPRINT_PROCESS.map((item, i) => (
            <article key={item.title} className={i === selected ? 'step step-selected' : 'step'}>
              <button aria-label={`Explore step ${i + 1}: ${item.title}`} aria-pressed={i === selected} className="step-trigger" type="button" onClick={() => setSelected(i)}>
                <span className="step-n">{`0${i + 1}`}</span>
                <span className="step-copy"><span className="step-title">{item.title}</span><span className="step-body">{withBold(item.body, item.bold)}</span></span>
              </button>
            </article>
          ))}
        </div>
      </div>
    </div></section>
  );
};
