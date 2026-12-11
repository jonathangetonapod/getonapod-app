/**
 * Copy for the homepage: the 45-day podcast sprint, sold to M&A firms.
 *
 * House rules for this page: no em dashes, no exclamation marks, no hype, no
 * promise of deals. The guarantee covers recorded interviews. Clips, social
 * posting and ads are not part of this offer and are not mentioned.
 */

export const SPRINT_PATH = '/'
export const SPRINT_CAL_URL = 'https://cal.com/jonathan-garces-x5v8tl/30minutes'

export const SPRINT_SEO = {
  title: 'Meet Business Owners Before They Sell | Get On A Pod',
  description: 'For M&A firms: we build your podcast and book five business owners you want to work with as guests in 45 days. You host. $5,000 one time.',
  image: '/sprint-og.png',
  imageAlt: 'Get On A Pod for M&A firms: meet hard-to-reach owners years before they sell.',
}

export interface SprintPoint {
  title: string
  body: string
}

export const SPRINT_PROBLEMS: SprintPoint[] = [
  {
    title: 'Referrals are lumpy.',
    body: 'A good quarter of introductions is followed by a quiet one. You cannot schedule the next referral.',
  },
  {
    title: 'Owners ignore “I have a buyer.”',
    body: 'The owners worth representing get these letters every week. They delete them, and they remember who sent them.',
  },
  {
    title: 'Nothing reaches owners two to five years out.',
    body: 'By the time an owner is ready, a banker who called last month is often already in the room. The relationship had to start years earlier.',
  },
]

export interface SprintPath {
  side: string
  headline: string
  points: string[]
}

export const SPRINT_PATHS: SprintPath[] = [
  {
    side: 'Sell-side advisors, boutique banks and business brokers',
    headline: 'Be the advisor they call when they’re ready.',
    points: [
      'Interview owners in your industry or region about how they built the company.',
      'Stay in touch through the years before a sale, with a reason to call that isn’t a pitch.',
      'When succession or a sale comes up, you are the advisor who already knows the business.',
    ],
  },
  {
    side: 'Independent sponsors, search funds, holdcos and small PE',
    headline: 'Meet owners before the deal goes to auction.',
    points: [
      'Talk to owners of the businesses you would like to buy, long before a banker runs a process.',
      'Learn the business from the owner, in their words, on the record.',
      'Build the trust that turns into a proprietary conversation when the time comes.',
    ],
  },
]

export const SPRINT_REFERRAL_SOURCES = ['CPAs', 'Estate and business attorneys', 'Wealth managers', 'Commercial bankers']

export interface SprintStep {
  title: string
  body: string
}

export const SPRINT_STEPS: SprintStep[] = [
  { title: 'Strategy call', body: 'A 75-minute call to set the show angle, the owner profile you want and the questions owners will want to answer.' },
  { title: 'Practice episode', body: 'You record a coached practice interview before your first owner joins, so episode one is not your first time hosting.' },
  { title: 'Target list approval', body: 'We build a list of 150+ owners who fit your criteria. You approve every name and every invitation before anything is sent.' },
  { title: 'Invites go out', body: 'On Launch Day we send the invitations, book the guests, handle reschedules and send you a short brief before each recording.' },
  { title: 'You record', body: 'Five owners in 45 days. About 45 minutes each. You keep every recording and the follow-up kit.' },
]

export interface SprintIncluded {
  item: string
  detail: string
}

export const SPRINT_INCLUDED: SprintIncluded[] = [
  { item: '75-minute podcast call with Deepak', detail: 'Show angle, guest profile, interview questions and a setup review' },
  { item: 'Coached practice episode', detail: 'Rehearse with Deepak before your first real guest' },
  { item: 'Show name, cover + page', detail: 'A show page with your short trailer for prospective guests' },
  { item: '150+ target accounts', detail: 'A list you approve before outreach starts' },
  { item: 'Outreach + guest logistics', detail: 'Invites, booking, reminders, rebooking and guest briefs' },
  { item: 'Guest-to-client follow-up kit', detail: 'An off-air script and follow-up emails' },
]

export interface SprintMathCase {
  side: string
  steps: Array<{ label: string; value: string }>
  result: string
}

export const SPRINT_MATH: SprintMathCase[] = [
  {
    side: 'Sell-side',
    steps: [
      { label: 'Sale of a business', value: '$12,000,000' },
      { label: 'Success fee at 3%', value: '$360,000' },
      { label: 'The sprint', value: '$5,000' },
    ],
    result: 'The sprint is about 1.4% of one success fee.',
  },
  {
    side: 'Buy-side',
    steps: [
      { label: 'Acquisition', value: '$8,000,000' },
      { label: 'Closing fee at 2%', value: '$160,000' },
      { label: 'The sprint', value: '$5,000' },
    ],
    result: 'The sprint is about 3.1% of one closing fee.',
  },
]

export const SPRINT_FIT = {
  yes: [
    'A partner or founder hosts every episode.',
    'You focus on a clear industry, region or both.',
    'One mandate or acquisition is worth far more than the sprint.',
    'You can open six recording slots a week for 45 days.',
  ],
  no: [
    'Very small deals, where one fee would not cover the sprint.',
    'Junior staff hosting in place of a partner.',
    'Firms that want to pitch on air.',
    'Firms that need a guaranteed number of deals. We guarantee recorded interviews.',
  ],
  territory: 'We take one firm per industry focus in each region, so two of our clients are never inviting the same owners.',
}

export interface SprintSample {
  id: string
  label: string
  intro: string
  invite: { subject: string; body: string[] }
  show: { name: string; premise: string; question: string }
  followUp: { subject: string; body: string[] }
}

export const SPRINT_SAMPLES: SprintSample[] = [
  {
    id: 'sell-side',
    label: 'Sell-side advisor',
    intro: 'You advise owners of family-held industrial services companies. The guest is a second-generation owner who has not thought about selling yet.',
    invite: {
      subject: 'The year you added commercial service',
      body: [
        'Hi Rob, I saw Northline added a commercial division in 2019 and now covers three counties. I host The Second Generation, a show where owners of family-held businesses talk through the decisions that built the company.',
        'Would you tell the story of the commercial launch in a 45-minute interview? I’ll send the questions ahead.',
      ],
    },
    show: {
      name: 'The Second Generation',
      premise: 'Owners of family-held businesses on the decisions that built the company they run today.',
      question: 'Take us back to the year you added commercial work. What had to change, and who did you trust to run it?',
    },
    followUp: {
      subject: 'The service manager you promoted',
      body: [
        'Rob, the story about promoting your first service manager from the field has stayed with me. Thank you for being so open about it.',
        'You mentioned you have started to picture the business without you in the day to day. If it would help to hear how other owners have planned that, I’m glad to compare notes.',
      ],
    },
  },
  {
    id: 'broker',
    label: 'Business broker',
    intro: 'You broker veterinary practices. The guest is a founding vet who owns two clinics and gets acquisition letters every month.',
    invite: {
      subject: 'When you hired your first associate',
      body: [
        'Hi Dr. Patel, I saw Harbor Animal Hospital opened its second location last spring. I host Inside the Practice, interviews with independent owners about how they grew.',
        'Would you walk me through the decision to hire your first associate vet? It’s a 45-minute conversation and I’ll send the questions first.',
      ],
    },
    show: {
      name: 'Inside the Practice',
      premise: 'Independent practice owners on the hires, sites and choices that shaped their business.',
      question: 'Tell us about the week you decided to open a second clinic. What did you know, and what were you guessing?',
    },
    followUp: {
      subject: 'Your Saturday clinic',
      body: [
        'Dr. Patel, opening on Saturdays to keep your best associate was a great detail. Thanks for sharing the numbers behind it.',
        'You said the building lease comes up in 2028. If it’s useful, I can share how a few other practice owners have handled that decision.',
      ],
    },
  },
  {
    id: 'buy-side',
    label: 'Independent sponsor or search fund',
    intro: 'You want to buy a specialty distribution business. The guest is a founder in year 25 who has never taken an outside call about the company.',
    invite: {
      subject: 'Keeping your biggest customer for 20 years',
      body: [
        'Hi Carol, Atlas Supply has served the same regional hospital system since 2004. I host Built to Last, a show about the owners behind durable businesses.',
        'Would you share how you’ve kept that relationship in a 45-minute interview? I’ll send the questions ahead.',
      ],
    },
    show: {
      name: 'Built to Last',
      premise: 'Founders of long-running private companies on what kept customers, staff and margins steady.',
      question: 'Pick the year the business nearly changed course. What did you decide, and who helped you decide it?',
    },
    followUp: {
      subject: 'Your warehouse team',
      body: [
        'Carol, the way you cross-trained your warehouse team before the 2020 rush was a great story. Thank you for telling it.',
        'If you ever start thinking about what comes next for Atlas, I would value being one of the calls you make. Either way, I would like to stay in touch.',
      ],
    },
  },
  {
    id: 'referral',
    label: 'Inviting a referral source',
    intro: 'Your best mandates come through accountants. The guest is a CPA partner whose clients are business owners in your market.',
    invite: {
      subject: 'What owners miss in the year before a sale',
      body: [
        'Hi James, your firm works with a lot of owner-led companies in the region. I host The Second Generation, and I would like an episode on what owners overlook in their books before they ever talk to a buyer.',
        'Would you join me for 45 minutes? I’ll send the questions ahead.',
      ],
    },
    show: {
      name: 'The Second Generation',
      premise: 'Owners of family-held businesses, and the advisors they trust, on the decisions that built the company.',
      question: 'What is the first thing you look at when an owner says they might sell in a few years?',
    },
    followUp: {
      subject: 'Your point on add-backs',
      body: [
        'James, your point about cleaning up add-backs two years early was the clearest explanation I have heard.',
        'Could we have lunch next month? I would like to hear which of your clients are thinking about the next five years, and share what I am seeing on my side.',
      ],
    },
  },
]

export interface SprintQuestion {
  q: string
  a: string
  /** An in-page link shown after the answer. */
  link?: { href: string; label: string }
}

export const SPRINT_FAQ: SprintQuestion[] = [
  {
    q: 'How long until this pays off?',
    a: 'The relationships start in the first 45 days. Deals take longer. Most owners you meet are two to five years from a transaction, so expect mandates and acquisitions to come, if they come, over the next 6 to 24 months. We guarantee recorded interviews, not deals.',
  },
  {
    q: 'Do I need an audience?',
    a: 'No. The show exists to meet the guests, not to win downloads. The show page and a short trailer give owners enough to say yes. Any audience you build later is a bonus.',
  },
  {
    q: 'How much of my time?',
    a: 'The 75-minute strategy call and five 45-minute interviews add up to five hours. Also set aside time for one coached practice episode, a three-minute trailer, approvals and publishing. During the sprint, open at least six recording slots per week so guests can choose a time.',
  },
  {
    q: 'What about compliance review?',
    a: 'You approve the target list, every invitation, the show page and the questions before anything goes out, so your compliance team can review the same materials. The show is a conversation about how owners built their businesses, not an offer or a solicitation. Your compliance team decides what is allowed. Build their review into the five business days you have to approve the list and invites.',
  },
  {
    q: 'Will owners think I’m pitching them?',
    a: 'Not if the interview stays on the story you invited them to tell, and it does. The questions are about how they built the business, never about selling it. If an owner raises succession or a sale, the follow-up kit gives you an off-air script for asking permission to continue the conversation later.',
    link: { href: '#sample-invite', label: 'Read a sample invitation.' },
  },
  {
    q: 'What happens if someone cancels or misses a recording?',
    a: 'We handle rescheduling. A guest counts toward your five recordings once the interview happens. Keep at least six slots open each week and attend the sessions. If we miss either guaranteed milestone, we keep working free until five approved guests record and add two more on us.',
  },
  {
    q: 'When is the second payment due?',
    a: 'Once your strategy session is complete, the angle and name are set, the cover and page are ready, you’ve approved the guest list and invites, and the recording room and booking calendar are set up. We send invites when the payment clears.',
  },
  {
    q: 'Do you edit or publish episodes?',
    a: 'No. You keep the raw recordings and handle editing and publishing.',
  },
  {
    q: 'Can you keep booking after the sprint?',
    a: 'Yes. Ongoing guest booking is $2,000 per month and covers list refreshes, scheduling, reschedules and a brief on each guest. Recording, editing and publishing stay with you.',
  },
]
