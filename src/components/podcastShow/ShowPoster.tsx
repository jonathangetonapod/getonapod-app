/** The show's cover art: two microphones facing each other across a table. */
export const ShowPoster = () => (
  <div role="figure" aria-label="Across the Table original illustrated podcast cover" className="poster">
    <div className="poster-top mono">
      <span>Across the Table / Original series</span>
      <span>On the record ●</span>
    </div>
    <svg aria-label="Two illustrated microphones facing one another" role="img" viewBox="0 0 520 490">
      <defs>
        <pattern height="7" id="dots" patternUnits="userSpaceOnUse" width="7">
          <circle cx="2" cy="2" fill="#211c19" opacity=".24" r=".8" />
        </pattern>
        <pattern height="8" id="grill" patternUnits="userSpaceOnUse" width="9">
          <path d="M0 3H9" stroke="#211c19" strokeWidth="1.7" />
        </pattern>
      </defs>
      <circle cx="260" cy="239" fill="#f9ed83" r="177" stroke="#211c19" strokeWidth="2" />
      <circle cx="260" cy="239" fill="url(#dots)" r="150" stroke="#211c19" strokeWidth="1.5" />
      <g fill="none" stroke="#211c19" strokeWidth="2">
        <circle cx="260" cy="239" r="114" />
        <circle cx="260" cy="239" r="78" />
        <path d="M55 240h45l11-20 13 40 15-60 15 60 14-20h20M333 240h30l10-18 12 36 14-56 14 56 12-18h41" />
      </g>
      <g stroke="#211c19" strokeWidth="4" transform="translate(151 204) rotate(-36)">
        <rect fill="#fffaf1" height="133" rx="25" width="50" x="-25" y="-89" />
        <rect fill="url(#grill)" height="73" rx="19" width="38" x="-19" y="-82" />
        <path d="M-38 4v17q0 37 38 37t38-37V4M0 58v70m-32 0h64" fill="none" strokeLinecap="round" />
      </g>
      <g stroke="#211c19" strokeWidth="4" transform="translate(369 204) rotate(36)">
        <rect fill="#e6d9ff" height="133" rx="25" width="50" x="-25" y="-89" />
        <rect fill="url(#grill)" height="73" rx="19" width="38" x="-19" y="-82" />
        <path d="M-38 4v17q0 37 38 37t38-37V4M0 58v70m-32 0h64" fill="none" strokeLinecap="round" />
      </g>
      <g fill="#211c19">
        <path d="M260 103l6 18 19 6-19 6-6 19-6-19-19-6 19-6z" />
        <circle cx="64" cy="104" r="5" />
        <circle cx="455" cy="355" r="5" />
      </g>
    </svg>
    <div className="poster-caption">
      <strong>
        Good business.
        <br />
        Better conversations.
      </strong>
      <span className="stamp">
        GOOD
        <br />
        PEOPLE.
        <br />
        REAL TALK.
      </span>
    </div>
  </div>
)
