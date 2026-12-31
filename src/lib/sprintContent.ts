/**
 * Copy for the homepage: the 45-day podcast sprint, for B2B companies.
 *
 * House rules for this page: no em dashes, no exclamation marks, no hype, no
 * promise of deals. The money-back guarantee covers five confirmed interview bookings with approved
 * prospects within one year of launch. Every guest profile below is fictional. Audience keys retain legacy shared-link compatibility.
 */

export const SPRINT_PATH = '/'
export const SPRINT_CAL_URL = 'https://cal.com/jonathan-garces-x5v8tl/30minutes'

export const SPRINT_SEO = {
  title: 'Reach Your Ideal Prospects With a Podcast | Get On A Pod',
  description: 'Reach prospects through podcast interviews. Five approved prospects booked within one year of launch, or your $10,000 back. Guarantee terms apply.',
  image: '/sprint-og.png?v=4',
  imageAlt: 'Can’t reach your ideal prospects through cold email or paid ads? Invite them onto your podcast. Get On A Pod.',
}

export type SprintAudience = 'sell' | 'buy' | 'referral'
export const SPRINT_AUDIENCES: SprintAudience[] = ['sell', 'buy', 'referral']

export interface SprintGuestProfile {
  initial: string
  company: string
  role: string
  show: string
  subject: string
  question: string
  /** Finishes "I'd love to hear your perspective on ...". */
  topic: string
  /** Finishes "I especially appreciated your perspective on ...". */
  takeaway: string
  /** The verified detail the invitation opens with (a placeholder to research). */
  hook: string
  followUps: [string, string]
  why: string
}

export const SPRINT_PROFILES: Record<SprintAudience, SprintGuestProfile[]> = {
  "sell": [
    {
      "initial": "E",
      "company": "Enterprise software",
      "role": "CTO",
      "show": "Beyond the Prototype",
      "subject": "Taking AI from experiment to production",
      "question": "What had to change before your team could trust an AI system in production?",
      "topic": "the engineering decisions behind reliable AI deployments",
      "takeaway": "how your team evaluates production readiness",
      "hook": "[verified engineering article or product launch]",
      "followUps": [
        "Where did the pilot differ most from real-world use?",
        "How do you decide what to build internally?"
      ],
      "why": "A technical leader gets to share practical lessons. The invitation names a relevant topic instead of asking for a product demo."
    },
    {
      "initial": "P",
      "company": "Professional services",
      "role": "Managing partner",
      "show": "How Firms Grow",
      "subject": "Growing a firm without losing client trust",
      "question": "What changed in how you win and serve clients as your firm grew?",
      "topic": "the decisions behind sustainable growth in professional services",
      "takeaway": "protecting client trust as the firm grows",
      "hook": "[verified practice expansion or published interview]",
      "followUps": [
        "Which parts of client delivery were hardest to scale?",
        "What do you look for in an outside partner?"
      ],
      "why": "A firm leader can share their experience growing a business, with no expectation to evaluate your services."
    },
    {
      "initial": "B",
      "company": "B2B technology",
      "role": "VP of marketing",
      "show": "The Buyer Conversation",
      "subject": "Reaching buyers in a crowded market",
      "question": "How has your team changed the way it earns attention from its ideal customers?",
      "topic": "how B2B teams build trust with hard-to-reach buyers",
      "takeaway": "earning attention through a useful point of view",
      "hook": "[verified campaign, talk or marketing article]",
      "followUps": [
        "What have you stopped doing?",
        "How do you decide whether a new channel is worth testing?"
      ],
      "why": "A marketing leader can discuss a challenge they know well. Any interest in your services is a separate conversation."
    }
  ],
  "buy": [
    {
      "initial": "M",
      "company": "Mid-market software",
      "role": "Head of operations",
      "show": "Inside the Workflow",
      "subject": "Where automation helps and where it gets in the way",
      "question": "Which recurring workflow still takes more manual coordination than it should?",
      "topic": "how operations teams choose what to automate",
      "takeaway": "understanding a workflow before choosing a tool",
      "hook": "[verified operations talk or team initiative]",
      "followUps": [
        "How does your team handle that workflow today?",
        "What have you already tried to improve it?"
      ],
      "why": "Specific workflow questions make the interview useful to peers and help you learn without presenting a predetermined solution."
    },
    {
      "initial": "F",
      "company": "Financial services",
      "role": "Head of data",
      "show": "Decisions in Practice",
      "subject": "Making data useful beyond the dashboard",
      "question": "What gets in the way of turning a good analysis into an operational decision?",
      "topic": "how data teams help colleagues make better decisions",
      "takeaway": "connecting analysis to everyday decisions",
      "hook": "[verified data initiative, talk or article]",
      "followUps": [
        "Who needs to be involved for a change to stick?",
        "How do you evaluate whether a tool actually helps?"
      ],
      "why": "A practitioner can share how decisions happen in their organization without disclosing confidential data."
    },
    {
      "initial": "G",
      "company": "Growing B2B company",
      "role": "Revenue operations lead",
      "show": "How Teams Buy",
      "subject": "How a new tool earns a place in the stack",
      "question": "What does a new tool need to prove before your team will adopt it?",
      "topic": "how revenue teams evaluate and adopt new software",
      "takeaway": "the practical work behind adopting a new tool",
      "hook": "[verified systems rollout or practitioner article]",
      "followUps": [
        "Who is involved in evaluating a new tool?",
        "What tends to slow down adoption after purchase?"
      ],
      "why": "The interview explores real buying behavior. It informs further research without treating one guest as proof of product-market fit."
    }
  ],
  "referral": [
    {
      "initial": "S",
      "company": "Specialist consultancy",
      "role": "Founder",
      "show": "Better Together",
      "subject": "When clients need more than one specialist",
      "question": "How do you decide when to bring another specialist into a client engagement?",
      "topic": "how independent experts collaborate to serve clients",
      "takeaway": "finding partners who complement your expertise",
      "hook": "[verified client case study or published article]",
      "followUps": [
        "What makes a referral feel safe?",
        "What have you learned from a collaboration that worked well?"
      ],
      "why": "A complementary founder gets to share their approach while both of you learn whether your expertise overlaps."
    },
    {
      "initial": "I",
      "company": "Industry community",
      "role": "Community leader",
      "show": "People Behind the Industry",
      "subject": "Building a community people come back to",
      "question": "What makes people keep contributing to a professional community?",
      "topic": "the work of building useful industry communities",
      "takeaway": "creating reasons for members to help each other",
      "hook": "[verified community event or member initiative]",
      "followUps": [
        "Which member needs were you surprised by?",
        "What makes an outside collaboration useful to your members?"
      ],
      "why": "The conversation centers on the community and its members, with potential collaborations discussed separately."
    },
    {
      "initial": "I",
      "company": "Investment firm",
      "role": "Operating partner",
      "show": "The Operator Network",
      "subject": "Helping founders find the right expertise",
      "question": "How do you help founders find the people they need at a new stage of growth?",
      "topic": "how investors and operators support growing companies",
      "takeaway": "matching expertise to the stage of a business",
      "hook": "[verified portfolio support initiative or public talk]",
      "followUps": [
        "Where do founders most often need outside help?",
        "What makes you confident introducing a new advisor?"
      ],
      "why": "An investor can share operating experience without discussing confidential deals or committing to an introduction."
    }
  ]
}

/** The example status shown beside each row of the guest pipeline. */
export const SPRINT_PIPELINE_STATUS = [
  { label: 'Interview booked', tone: '', avatar: '' },
  { label: 'Invitation accepted', tone: 'pending', avatar: 'gold' },
  { label: 'Ready for approval', tone: 'review', avatar: 'blue' },
]

export const SPRINT_AUDIENCE_GOAL: Record<SprintAudience, string> = {
  sell: 'Build relationships with the buyers you want to reach.',
  buy: 'Learn how your target customers work and make decisions.',
  referral: 'Meet the experts and partners your buyers already trust.',
}

export const sprintInvitationEmail = (audience: SprintAudience, guest: SprintGuestProfile) => {
  const intro = audience === 'referral'
    ? 'I’m putting together a series about the people and partnerships behind growing businesses.'
    : 'I’m putting together a series about the decisions and challenges behind how teams work.'
  return `Hi [First Name],\n\nI came across ${guest.hook} and thought it would make a great conversation. ${intro} I’d love to hear your perspective on ${guest.topic}.\n\nOne question I’d like to explore: ${guest.question}\n\nWould you be open to a 45-minute interview? Happy to share a few questions beforehand.\n\nBest,\n[Your Name]`
}

export const sprintFollowUpEmail = (guest: SprintGuestProfile) =>
  `Hi [First Name],\n\nThanks again for joining me. I especially appreciated your perspective on ${guest.takeaway}.\n\nHere’s the recording we discussed: [agreed recording link]. I’ll keep you posted on publication if you’ve approved it.\n\nI enjoyed getting to know you. Would you be comfortable if I stayed in touch?\n\nBest,\n[Your Name]`

export const sprintGuestReply = (audience: SprintAudience) =>
  `Thanks for reaching out. ${audience === 'referral' ? 'That’s a topic I spend a lot of time discussing with clients and peers.' : 'That’s a topic we’ve spent a lot of time thinking about as a team.'} I’d be happy to hear more about the format. Could you send the questions and a few times that work?`

export type SprintOutcome = 'later' | 'open' | 'silent'

export const sprintOutcome = (outcome: SprintOutcome, audience: SprintAudience, guest: SprintGuestProfile) => {
  if (outcome === 'later') {
    return {
      label: 'EXAMPLE GUEST RESPONSE',
      reply: 'Really enjoyed it. Happy to keep in touch.',
      action: 'Follow their lead.',
      message: `Absolutely. I’ll send the episode when it’s ready, and if I come across something relevant to ${guest.topic}, I’ll pass it along. No need to rush another meeting.`,
    }
  }
  if (outcome === 'open') {
    return {
      label: 'EXAMPLE GUEST RESPONSE',
      reply: {
        sell: 'That challenge we discussed is something we’re working on. Could I hear more about what you do?',
        buy: 'I’d be happy to share more about our workflow in a separate research conversation.',
        referral: 'I think there might be some overlap between our practices. Would you be open to comparing notes?',
      }[audience],
      action: 'Schedule a separate conversation, with their permission.',
      message: {
        sell: 'Of course. Let’s set up a separate call to explore the problem and whether our work could help.',
        buy: 'Thank you. I’ll share the research questions and how we plan to use your feedback before we schedule anything.',
        referral: 'Absolutely. Let’s compare the types of clients we each work with and where our services might complement each other.',
      }[audience],
    }
  }
  return {
    label: 'NO REPLY',
    reply: 'The guest has not replied to your thank-you.',
    action: 'Respect their time.',
    message: 'Send the agreed recording or publication update when appropriate. Don’t infer buying interest or start an unsolicited sales sequence. Leave the door open.',
  }
}

export const SPRINT_STAGES = [
  { id: 'email', label: 'Invitation' },
  { id: 'show', label: 'Show page' },
  { id: 'reply', label: 'Owner says yes' },
  { id: 'interview', label: 'Interview' },
  { id: 'follow', label: 'Follow-up' },
  { id: 'relationship', label: 'Stay in touch' },
] as const

export type SprintStage = (typeof SPRINT_STAGES)[number]['id']

export interface SprintProcessStep {
  title: string
  body: string
  /** The part of the body set in bold. */
  bold?: string
  label: string
  output: string
  note: string
}

export const SPRINT_PROCESS: SprintProcessStep[] = [
  {
    title: 'Shape the show with a seasoned host',
    body: 'A 75-minute one-on-one strategy call with Deepak to define the show angle, guest profile, questions and recording setup.',
    bold: '75-minute one-on-one strategy call',
    label: 'Before launch · Step 1 of 5',
    output: 'Your show strategy',
    note: 'Leave the strategy session with a clear show angle, target guest profile and question framework.',
  },
  {
    title: 'Rehearse before the first real guest',
    body: 'Host a coached practice episode with Deepak as your guest. We prepare the name, cover art, show page and trailer framework.',
    label: 'Before launch · Step 2 of 5',
    output: 'Your practice recording',
    note: 'Rehearse a real interview with Deepak and review your camera, mic, lighting and delivery.',
  },
  {
    title: 'Approve your target list',
    body: 'Review 150+ target accounts and the invitation copy. You decide which companies and guest profiles count.',
    bold: '150+ target accounts',
    label: 'Before launch · Step 3 of 5',
    output: 'Your approved target list',
    note: 'Review the guest criteria, 150+ accounts and outreach copy. Nothing goes out until launch.',
  },
  {
    title: 'We send the invitations',
    body: 'Our team runs outreach, handles replies, scheduling, reminders, reschedules and a short brief for each guest.',
    label: 'Outreach begins on Launch Day · Step 4 of 5',
    output: 'Your first five bookings',
    note: 'We aim for five bookings in the first 14 days. The money-back guarantee allows up to one year from Launch Day to book five approved guests.',
  },
  {
    title: 'You record the conversations',
    body: 'Show up for roughly 45 minutes per interview. Keep the recordings, publish on your terms and use the follow-up kit if there’s a genuine business fit.',
    bold: '45 minutes per interview',
    label: 'Launch Day to day 45 · Step 5 of 5',
    output: 'Five recorded conversations',
    note: 'Host the interviews. Keep your recordings and use your follow-up kit when it is appropriate.',
  },
]

export interface SprintQuestion {
  q: string
  a: string
}

export const SPRINT_FAQ: SprintQuestion[] = [
  {
    q: 'How does this fit into our GTM strategy?',
    a: 'Start with the accounts and decision-makers you want to reach. We build the show and guest outreach around that profile. Your team hosts the interviews, uses buyer insights to improve messaging, and asks for a separate business conversation when there is a relevant fit. Track interviews, accepted follow-ups, qualified opportunities and sourced revenue in your sales process.',
  },
  {
    q: 'Do you still use cold email to invite guests?',
    a: 'Yes. The invitation gives the recipient a different reason to respond: sharing relevant expertise on your show. We research the guest, explain the topic and manage replies and scheduling. It is a different approach to starting a conversation, not a claim that cold email or paid ads never work.',
  },
  {
    q: 'Are these guests ready to buy?',
    a: 'Not necessarily. Guests agree to an interview, not a sales meeting. The sprint helps you meet people who match your target profile, understand their work and build a relationship. It does not guarantee buying intent, qualified sales opportunities or revenue.',
  },
  {
    q: 'Do I approve who gets invited?',
    a: 'Yes. We agree on the companies and decision-maker profiles that count, then you approve the target-account list and the invitation copy before outreach starts.',
  },
  {
    q: 'Why would a busy decision-maker join a new podcast?',
    a: 'The invitation needs a specific topic worth discussing and a credible show behind it. We prepare your show page, interview angle and host rehearsal so you can explain the format clearly. Some guests will want previous episodes or audience information; we are honest about a new show and never invent reach.',
  },
  {
    q: 'How does the money-back guarantee work?',
    a: 'We book five podcast interviews with prospects who match your approved criteria within one year of Launch Day, or refund your full $10,000 sprint fee. Launch Day is when your second payment clears and invitations go out. A booking is a confirmed calendar appointment for an interview, not an expression of interest or a sales opportunity. Full eligibility, client responsibilities and the refund process will be agreed in your service agreement before signing.',
  },
  {
    q: 'What counts as an ideal prospect?',
    a: 'Before outreach, we agree on the company type, size, geography and decision-maker role you want to reach. You approve the target list and invitation copy. Only confirmed interview bookings with people who match those criteria count toward the five. Agreeing to an interview does not establish buying intent.',
  },
  {
    q: 'What if someone cancels or doesn’t record?',
    a: 'We handle rescheduling and plan to complete five recorded interviews within 45 days of launch. A recording counts once the interview happens. The money-back guarantee is based on five confirmed interview bookings within one year of launch; a recording and a booking are separate milestones.',
  },
  {
    q: 'How much time does this take from me?',
    a: 'The 75-minute strategy call and five 45-minute interviews add up to five hours. Also allow time for the coached practice episode, a short trailer, approvals and publishing. During the sprint, keep at least six recording slots open per week.',
  },
  {
    q: 'When is the second payment due?',
    a: 'When everything is ready to launch: your strategy session is complete, and your show angle and name, cover and show page, approved list and invites, and recording room and calendar are ready. Invitations begin once the second $5,000 payment clears.',
  },
  {
    q: 'Do the campaign results prove this will generate sales?',
    a: 'No. They’re from The Deep End, a non-M&A podcast. They show guest interest and calendar bookings from one campaign, not sales, revenue or proof that every audience responds at the same rate.',
  },
  {
    q: 'Do you edit or publish episodes?',
    a: 'No. You keep the raw recordings and handle editing and publishing. Clips and social posting aren’t included.',
  },
  {
    q: 'Can we keep booking guests after the sprint?',
    a: 'Yes. Ongoing guest booking is $2,000 per month and covers list refreshes, scheduling, reschedules and a brief on each guest. Recording, editing and publishing stay with you. The first month is included as the founding bonus.',
  },
  {
    q: 'Can we use the interviews for customer research?',
    a: 'Yes, as a supporting benefit of the GTM channel. Build the interview around real workflows, priorities and experiences. Tell guests how you plan to use their input and agree on recording and publishing permissions. Keep confidential details out of the episode. Five interviews can surface useful patterns, but do not establish product-market fit on their own.',
  },
  {
    q: 'Can we invite both buyers and referral partners?',
    a: 'Yes. During strategy we can agree on a show angle that serves your target buyers and the trusted professionals around them. Agree on the guest mix before the list is approved so the five recordings align with your goals.',
  },
]
