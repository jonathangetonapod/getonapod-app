import type { CSSProperties } from 'react'
import { SPRINT_CAL_URL } from '@/lib/sprintContent'

export const SprintHero = () => (
  <section className="hero new-hero">
    <div className="container">
      <div className="hero-grid">
        <div className="hero-copy">
          <div className="eyebrow">A podcast-powered GTM channel</div>
          <h1 className="display">
            Can’t reach your ideal prospects through cold email or paid ads?
            <br />
            <em>Invite them onto your podcast.</em>
          </h1>
          <p className="hero-desc">
            For B2B teams whose buyers are hard to reach through cold email or paid ads. We launch your podcast
            and book decision-makers from your target accounts as guests, giving your team a way to start
            relationships and open relevant sales conversations.
          </p>
          <p className="hero-commitment">Five ideal prospects booked within one year of launch, or your money back.</p>
          <div className="hero-actions">
            <a className="button" href={SPRINT_CAL_URL} rel="noopener" target="_blank">
              Book a 30-minute fit call <span>↗</span>
            </a>
            <a className="hero-link" href="#opportunity">
              Explore the offer <span>↓</span>
            </a>
          </div>
          <p className="hero-scope">$10,000 one-time sprint · Show setup and guest booking. Five interviews planned within 45 days of launch. No clips. Editing and publishing stay with you. <a href="#pricing">See terms ↗</a></p>
          <p className="hero-audience">FOR B2B FOUNDERS, GTM LEADERS & SALES TEAMS</p>
        </div>
        <div
          aria-label="Original editorial podcast artwork, two microphones across a table"
          className="creative-art"
        >
          <div className="poster">
            <div className="poster-header">
              <span>
                GET ON A POD <span className="poster-no">/ 01</span>
              </span>
              <span className="rec-tag">
                <i /> ON THE MIC
              </span>
            </div>
            <div className="poster-title">
              New relationships
              <br />
              start with a<br />
              <em>conversation.</em>
            </div>
            <svg
              aria-label="Two illustrated broadcast microphones facing each other"
              className="mic-art"
              role="img"
              viewBox="0 0 560 250"
            >
              <defs>
                <pattern height="7" id="micmesh" patternUnits="userSpaceOnUse" width="7">
                  <path d="M0 0L7 7M7 0L0 7" opacity=".65" stroke="#f7ebd9" strokeWidth=".8" />
                </pattern>
                <pattern height="11" id="artdots" patternUnits="userSpaceOnUse" width="11">
                  <circle cx="2" cy="2" fill="#211c19" opacity=".22" r=".75" />
                </pattern>
                <g id="broadcastmic">
                  <rect fill="#211c19" height="140" rx="31" width="64" x="-32" y="-91" />
                  <rect
                    fill="url(#micmesh)"
                    height="89"
                    rx="24"
                    stroke="#f7ebd9"
                    strokeWidth="2"
                    width="50"
                    x="-25"
                    y="-84"
                  />
                  <path d="M-24 16H24M-24 24H24M-24 32H24" opacity=".7" stroke="#f7ebd9" strokeWidth="3" />
                  <path
                    d="M-42 -15V19A42 42 0 0 0 42 19V-15M0 61V91M-36 92H36"
                    fill="none"
                    stroke="#211c19"
                    strokeLinecap="round"
                    strokeWidth="8"
                  />
                  <circle cx="-42" cy="-15" fill="#211c19" r="7" />
                  <circle cx="42" cy="-15" fill="#211c19" r="7" />
                </g>
              </defs>
              <rect fill="url(#artdots)" height="250" opacity=".6" width="560" />
              <circle cx="280" cy="125" fill="#f9ed83" r="103" stroke="#211c19" strokeWidth="2" />
              <circle
                cx="280"
                cy="125"
                fill="none"
                opacity=".55"
                r="82"
                stroke="#211c19"
                strokeDasharray="3 6"
              />
              <g transform="translate(145 118) rotate(-32)">
                <use href="#broadcastmic" />
              </g>
              <g transform="translate(415 118) rotate(32)">
                <use href="#broadcastmic" />
              </g>
              <g className="art-wave" stroke="#211c19" strokeLinecap="round" strokeWidth="4">
                <line
                  style={{ '--delay': '0.0s' } as CSSProperties}
                  x1="238"
                  x2="238"
                  y1="114.0"
                  y2="136.0"
                />
                <line
                  style={{ '--delay': '0.075s' } as CSSProperties}
                  x1="250"
                  x2="250"
                  y1="105.0"
                  y2="145.0"
                />
                <line
                  style={{ '--delay': '0.15s' } as CSSProperties}
                  x1="262"
                  x2="262"
                  y1="91.0"
                  y2="159.0"
                />
                <line
                  style={{ '--delay': '0.22499999999999998s' } as CSSProperties}
                  x1="274"
                  x2="274"
                  y1="75.0"
                  y2="175.0"
                />
                <line style={{ '--delay': '0.3s' } as CSSProperties} x1="286" x2="286" y1="91.0" y2="159.0" />
                <line
                  style={{ '--delay': '0.375s' } as CSSProperties}
                  x1="298"
                  x2="298"
                  y1="105.0"
                  y2="145.0"
                />
                <line
                  style={{ '--delay': '0.44999999999999996s' } as CSSProperties}
                  x1="310"
                  x2="310"
                  y1="114.0"
                  y2="136.0"
                />
                <line
                  style={{ '--delay': '0.525s' } as CSSProperties}
                  x1="322"
                  x2="322"
                  y1="119.0"
                  y2="131.0"
                />
              </g>
              <path d="M20 229H540" stroke="#211c19" strokeWidth="1.5" />
              <text fill="#211c19" fontFamily="monospace" fontSize="9" x="21" y="245">
                HOST 01
              </text>
              <text fill="#211c19" fontFamily="monospace" fontSize="9" textAnchor="end" x="539" y="245">
                GUEST 02
              </text>
            </svg>
            <div className="poster-footer">
              <span>YOUR BUSINESS. YOUR SHOW.</span>
              <span>REAL RELATIONSHIPS.</span>
            </div>
          </div>
          <div className="art-sticker">
            <span>05</span>
            <small>
              GUESTS
              <br />
              IN 45 DAYS
            </small>
          </div>
          <div className="art-caption">
            <span>ART DIRECTION / YOUR FUTURE SHOW</span>
            <span>ILLUSTRATIVE</span>
          </div>
        </div>
      </div>
      <div className="hero-foot">
        <span className="hero-proof">
          <b>40+</b> guests booked in under 10 days
        </span>
        <span>Actual campaign for The Deep End · non-M&A show</span>
        <a href="#results">See campaign results ↗</a>
      </div>
    </div>
  </section>
)

export const SprintSignalStrip = () => (
  <div className="signal-strip">
    <div className="container signal-inner">
      <span>
        01 <b>CHOOSE TARGET ACCOUNTS</b>
      </span>
      <i>✳</i>
      <span>
        02 <b>BOOK THE INTERVIEWS</b>
      </span>
      <i>✳</i>
      <span>
        03 <b>OPEN THE NEXT CONVERSATION</b>
      </span>
    </div>
  </div>
)
