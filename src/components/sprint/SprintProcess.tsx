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
        <div className="process-sticky"><div aria-hidden="true" className="big-numeral">05</div><p>Five steps from an idea for a show to real conversations with owners you approved.</p>
          <div aria-live="polite" className="process-detail"><span>{step.label}</span><strong>{step.output}</strong><p>{step.note}</p></div>
          <div aria-hidden="true" className="process-progress"><b style={{ width: `${(selected + 1) * 20}%` }} /></div>
          <a className="button button--dark" href={SPRINT_CAL_URL} rel="noopener" target="_blank">Talk through your guest list <span className="arrow-icon">↗</span></a>
        </div>
        <div className="steps">
          {SPRINT_PROCESS.map((item, i) => (
            <article key={item.title} className={i === selected ? 'step step-selected' : 'step'}>
              <button aria-label={`Explore step ${i + 1}`} aria-pressed={i === selected} className="step-n" type="button" onClick={() => setSelected(i)}>{`0${i + 1}`}</button>
              <div><h3>{item.title}</h3><p>{withBold(item.body, item.bold)}</p></div>
            </article>
          ))}
        </div>
      </div>
    </div></section>
  );
};

const FEES = [25000, 50000, 100000];
const SPRINT_PRICE = 5000;
const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** Illustrative arithmetic: a hypothetical gross fee divided by the sprint price. */
export const SprintMath = () => {
  const [fee, setFee] = useState(50000);
  const [custom, setCustom] = useState('');

  const onCustom = (event: React.ChangeEvent<HTMLInputElement>) => {
    setCustom(event.target.value);
    const n = Number(event.target.value);
    if (event.target.value !== '' && event.target.validity.valid && Number.isFinite(n) && n >= 0 && n <= 100000000) setFee(n);
  };

  return (
    <section className="section math"><div className="container math-grid"><div><div className="eyebrow orange">The economics</div><h2 className="display section-title">One meaningful relationship can change the <em>math.</em></h2><p>You're not buying a promise of closed deals. You're investing in a way to start conversations with owners who are difficult to reach. To evaluate the cost, compare the sprint price with the gross fees from a hypothetical future mandate.</p><p><strong>For buy-side firms:</strong> the value of a future acquisition depends on the deal. We don't make acquisition-return claims.</p></div>
      <div className="math-card"><div className="smallcaps">Illustrative arithmetic · not a forecast</div><div style={{ marginTop: '20px', fontSize: '13px', color: '#d7dbe4' }}>Select a hypothetical gross advisory fee:</div>
        <div aria-label="Illustrative advisory fee" className="math-control" role="group">
          {FEES.map((value) => (
            <button key={value} type="button" className={fee === value ? 'active' : undefined} aria-pressed={fee === value} onClick={() => { setCustom(''); setFee(value); }}>{`$${value / 1000}K`}</button>
          ))}
          <label className="custom-fee" htmlFor="custom-fee">Custom gross fee ($)<input id="custom-fee" inputMode="decimal" max="100000000" min="0" placeholder="e.g. 75000" step="1000" type="number" value={custom} onChange={onCustom} /></label>
        </div>
        <div className="math-equation"><span className="value">{money(fee)}</span><span className="sign">÷</span><span className="value">{money(SPRINT_PRICE)}</span></div>
        <div aria-live="polite" className="math-result"><strong>{(fee / SPRINT_PRICE).toLocaleString('en-US', { maximumFractionDigits: 2 })}×</strong> <span>gross fee relative to sprint cost</span></div>
        <div className="fine">Illustrative gross revenue only, before expenses. Not profit, ROI or an expected result. No guarantee that a guest becomes a client, a mandate or a transaction.</div>
      </div>
    </div></section>
  );
};
