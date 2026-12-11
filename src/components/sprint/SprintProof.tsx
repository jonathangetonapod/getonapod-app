import deepakPhoto from '@/assets/sprint/deepak-sharma.webp'
import jonathanPhoto from '@/assets/sprint/jonathan-garces.jpg'

/** Section 9: the one campaign we can show, labelled for what it is. */
export const SprintProofSection = () => (
  <section className="section section-ink" id="proof" aria-labelledby="proof-title">
    <div className="wrap split">
      <div>
        <p className="eyebrow">Proof from one campaign</p>
        <h2 id="proof-title">40+ guests booked in under 10 days.</h2>
        <p className="lead">This was not an M&amp;A show. The Deep End is a business podcast hosted by Deepak Sharma, and we ran its guest invitations. It shows how people respond to a well-made invitation. We have no M&amp;A results to show yet, and we won’t invent any.</p>
      </div>
      <div className="record">
        <div className="record-top"><span>The Deep End: campaign timeline</span><span>November to December 2026</span></div>
        <div className="record-row"><span>By day 10</span><span><strong>110+</strong> interested replies</span></div>
        <div className="record-row"><span>By day 10</span><span><strong>40+</strong> booked guests</span></div>
        <div className="record-row"><span>By day 18</span><span><strong>160+</strong> interested replies</span></div>
        <div className="record-row"><span>Behind it</span><span><strong>3 yrs</strong> of booking experience at Get On A Pod</span></div>
        <p className="record-note">Interest refers to replies to the guest invitation. Counts are rounded down. Bookings are calendar bookings, not recorded episodes or closed deals.</p>
      </div>
    </div>
  </section>
)

/** Section 10: the two people the client works with. */
export const SprintTeam = () => (
  <section className="section" id="team" aria-labelledby="team-title">
    <div className="wrap">
      <p className="eyebrow">Who’s behind it</p>
      <h2 id="team-title">Two people run your sprint.</h2>
      <div className="team">
        <article className="person">
          <img src={jonathanPhoto} width="96" height="96" alt="Jonathan Garces" loading="lazy" />
          <div>
            <p className="person-role">Outreach and booking</p>
            <h3>Jonathan Garces</h3>
            <p>Jonathan runs your target list, the invitations and every booking. He founded Get On A Pod and has spent about seven years in outbound and client success at U.S. agencies, including done-for-you lead generation at Lead Gen Jay.</p>
            <p>On your fit call, bring him two or three owners you would like to meet. You will leave knowing whether an invitation would reach them.</p>
          </div>
        </article>
        <article className="person">
          <img src={deepakPhoto} width="96" height="96" alt="Deepak Sharma" loading="lazy" />
          <div>
            <p className="person-role">Show strategy and host coaching</p>
            <h3>Deepak Sharma</h3>
            <p>Deepak runs your 75-minute strategy call. He helps you choose the show angle, write questions owners want to answer and check your setup. Then he sits in the guest seat for your practice episode, so you have rehearsed before your first owner joins.</p>
            <p>He has hosted more than 150 episodes of his own show since 2019.</p>
          </div>
        </article>
      </div>
    </div>
  </section>
)
