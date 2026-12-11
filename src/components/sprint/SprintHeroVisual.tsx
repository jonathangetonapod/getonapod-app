const TARGETS = [
  { company: 'Northline Mechanical', sector: 'HVAC services', owner: 'Second-generation owner', status: 'Booked' },
  { company: 'Harbor Animal Hospital', sector: 'Veterinary', owner: 'Founder', status: 'Invited' },
  { company: 'Atlas Supply Co.', sector: 'Distribution', owner: 'Founder, 25 years', status: 'Booked' },
  { company: 'Ridgeway Fabrication', sector: 'Metal fabrication', owner: 'Owner-operator', status: 'Approved' },
]

/**
 * What the client actually gets, drawn as product: the show cover, the target
 * list they approve and the invitation an owner receives. Names are invented.
 */
export const SprintHeroVisual = () => (
  <figure className="hero-visual" aria-label="Sample show cover, target owner list and guest invitation">
    <div className="mock-cover" aria-hidden="true">
      <span className="mock-cover-kicker">A podcast by your firm</span>
      <span className="mock-cover-title">The Second Generation</span>
      <span className="mock-cover-host">Hosted by your managing partner</span>
    </div>
    <div className="mock-list">
      <div className="mock-head">
        <span>Target owners</span>
        <span>152 approved</span>
      </div>
      <table>
        <thead>
          <tr><th scope="col">Company</th><th scope="col" className="col-owner">Owner</th><th scope="col">Status</th></tr>
        </thead>
        <tbody>
          {TARGETS.map((row, index) => (
            <tr key={row.company} className={index > 2 ? 'row-extra' : undefined}>
              <td><strong>{row.company}</strong><span>{row.sector}</span></td>
              <td className="col-owner">{row.owner}</td>
              <td><span className={`status status-${row.status.toLowerCase()}`}>{row.status}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="mock-mail">
      <div className="mock-head"><span>Invitation</span><span>To: Rob, Owner</span></div>
      <p className="mock-subject">The year you added commercial service</p>
      <p>Hi Rob, I host The Second Generation, a show where owners talk through the decisions that built the company. Would you tell your story in a 45-minute interview?</p>
    </div>
    <figcaption>Sample materials. Company names are illustrative.</figcaption>
  </figure>
)
