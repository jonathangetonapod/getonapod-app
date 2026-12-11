/**
 * Copy for the homepage: the 45-day podcast sprint, sold to M&A firms.
 *
 * House rules for this page: no em dashes, no exclamation marks, no hype, no
 * promise of deals. The guarantee covers recorded interviews with approved
 * guests. Every guest profile below is fictional.
 */

export const SPRINT_PATH = '/'
export const SPRINT_CAL_URL = 'https://cal.com/jonathan-garces-x5v8tl/30minutes'

export const SPRINT_SEO = {
  title: 'Meet Business Owners Before They Sell | Get On A Pod',
  description: 'For M&A firms: we build your podcast and book five business owners you want to work with as guests in 45 days. You host. $5,000 one time.',
  image: '/sprint-og.png',
  imageAlt: 'Get On A Pod for M&A firms: meet owners before the deal.',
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
  sell: [
    {
      initial: 'M', company: 'Industrial manufacturer', role: 'Founder & CEO', show: 'Built to Last',
      subject: 'The decisions behind a second manufacturing facility',
      question: 'How did you decide when the leadership team was ready to run a second facility?',
      topic: 'the leadership decisions that come with expanding a manufacturing business',
      takeaway: 'developing leaders who can run the business independently',
      hook: '[verified facility expansion or production milestone]',
      followUps: ['What was the hardest part of keeping both sites aligned?', 'What would you tell another owner who is considering a second location?'],
      why: 'An expansion is a concrete achievement an owner can discuss with pride, without revealing transaction plans.',
    },
    {
      initial: 'H', company: 'Commercial contractor', role: 'Second-generation owner', show: 'The Business Behind the Build',
      subject: 'What changes when a family business moves to the next generation?',
      question: 'Which decisions did the next generation need to make differently?',
      topic: 'the decisions that help a family-owned contracting business grow across generations',
      takeaway: 'how the next generation earns trust from the team',
      hook: '[verified family leadership transition or major project]',
      followUps: ['Which responsibility was hardest to hand over?', 'What traditions have you deliberately kept as the company grows?'],
      why: 'A generational leadership story recognizes the owner’s work without treating succession as a signal they want to sell.',
    },
    {
      initial: 'D', company: 'Specialty distributor', role: 'President & owner', show: 'The Owner’s Playbook',
      subject: 'Building a distribution business that can grow beyond the founder',
      question: 'What did you need to put in place before you could step away from day-to-day operations?',
      topic: 'the systems and relationships behind a durable distribution business',
      takeaway: 'building a company that can operate independently of its founder',
      hook: '[verified new branch, product line or distribution milestone]',
      followUps: ['Which customer relationships were hardest to delegate?', 'What do you wish you had documented earlier?'],
      why: 'Operational independence is a real business challenge, not an assumption about the owner’s exit plans.',
    },
  ],
  buy: [
    {
      initial: 'H', company: 'Commercial HVAC', role: 'Founder & owner', show: 'Built for the Long Run',
      subject: 'Growing an HVAC business without losing its culture',
      question: 'How do you keep the culture that made your company successful as the team grows?',
      topic: 'the challenge of growing a commercial services business while preserving its culture',
      takeaway: 'the importance of preserving culture as the business grows',
      hook: '[verified new market, branch opening or team milestone]',
      followUps: ['How do you teach new technicians the standards customers expect?', 'What would you refuse to compromise on as you expand?'],
      why: 'The owner gets to explain what makes their company distinctive. The investor listens instead of opening with an acquisition pitch.',
    },
    {
      initial: 'I', company: 'Industrial services', role: 'Owner / president', show: 'The Long Game',
      subject: 'What is worth protecting as a business modernizes?',
      question: 'Which parts of the business would you never change, even as you modernize?',
      topic: 'how independent industrial services owners balance modernization with the traditions that work',
      takeaway: 'what you choose to modernize and what you choose to preserve',
      hook: '[verified equipment investment or service expansion]',
      followUps: ['How did your team respond when you introduced a new way of working?', 'What makes a modernization decision worth the disruption?'],
      why: 'A conversation about change and continuity gives the owner room to describe their priorities in their own words.',
    },
    {
      initial: 'S', company: 'Specialty distribution', role: 'CEO & shareholder', show: 'Beyond the Warehouse',
      subject: 'The customer relationships that endure',
      question: 'How do you protect customer relationships as the business adds new markets?',
      topic: 'the choices that keep customer trust intact as distributors expand',
      takeaway: 'maintaining customer trust while entering new markets',
      hook: '[verified regional expansion or new distribution partnership]',
      followUps: ['What tells you a new market is ready for your company?', 'How do you keep service consistent as the network grows?'],
      why: 'Customer trust is a topic the owner can own, without sharing financials or entertaining an offer.',
    },
  ],
  referral: [
    {
      initial: 'C', company: 'Regional CPA firm', role: 'Managing partner', show: 'The Owner’s Table',
      subject: 'What owners wish they had discussed earlier',
      question: 'What conversations should owners have with their advisors years before succession?',
      topic: 'the conversations that help privately held business owners plan ahead',
      takeaway: 'the importance of early succession conversations',
      hook: '[verified advisory article, succession event or relevant practice focus]',
      followUps: ['What is one question owners should ask their accountant sooner?', 'Where do you see advisors working together particularly well?'],
      why: 'A CPA can share useful expertise without disclosing confidential client information.',
    },
    {
      initial: 'L', company: 'Transaction law firm', role: 'Partner', show: 'Before the Handshake',
      subject: 'The decisions owners make long before a transaction',
      question: 'What legal or governance decisions do founders tend to postpone too long?',
      topic: 'the governance and ownership decisions that shape privately held companies',
      takeaway: 'the governance issues owners benefit from addressing early',
      hook: '[verified article, speaking engagement or private-company practice]',
      followUps: ['What is a governance issue that can be addressed before it becomes urgent?', 'How can owners coordinate legal and financial advice earlier?'],
      why: 'A transaction attorney can share practical expertise without revealing any client matter.',
    },
    {
      initial: 'W', company: 'Wealth advisory firm', role: 'Founder & advisor', show: 'The Owner’s Next Chapter',
      subject: 'Separating personal goals from business goals',
      question: 'How do you help owners think about their personal future while still running a company?',
      topic: 'the personal decisions that business owners face as their companies mature',
      takeaway: 'the balance between personal and business goals',
      hook: '[verified owner-focused article, event or advisory practice]',
      followUps: ['How can an owner distinguish company wealth from personal financial goals?', 'When is a good time to bring other advisors into the conversation?'],
      why: 'A wealth advisor can educate owners and establish common ground without disclosing client information.',
    },
  ],
}

/** The example status shown beside each row of the guest pipeline. */
export const SPRINT_PIPELINE_STATUS = [
  { label: 'Interview booked', tone: '', avatar: '' },
  { label: 'Invitation accepted', tone: 'pending', avatar: 'gold' },
  { label: 'Ready for approval', tone: 'review', avatar: 'blue' },
]

export const SPRINT_AUDIENCE_GOAL: Record<SprintAudience, string> = {
  sell: 'Build familiarity before the owner considers an exit.',
  buy: 'Build a direct relationship before a deal process.',
  referral: 'Build relationships with the people owners already trust.',
}

export const sprintInvitationEmail = (audience: SprintAudience, guest: SprintGuestProfile) => {
  const intro = audience === 'referral'
    ? 'I’m putting together a series about the advisors behind privately held businesses.'
    : 'I’m putting together a series about the decisions behind enduring privately owned businesses.'
  return `Hi [First Name],\n\nI came across ${guest.hook} and thought it would make a great conversation. ${intro} I’d love to hear your perspective on ${guest.topic}.\n\nOne question I’d like to explore: ${guest.question}\n\nWould you be open to a 45-minute interview? Happy to share a few questions beforehand.\n\nBest,\n[Your Name]`
}

export const sprintFollowUpEmail = (guest: SprintGuestProfile) =>
  `Hi [First Name],\n\nThanks again for joining me. I especially appreciated your perspective on ${guest.takeaway}.\n\nHere’s the recording we discussed: [agreed recording link]. I’ll keep you posted on publication if you’ve approved it.\n\nI enjoyed getting to know you. Would you be comfortable if I stayed in touch?\n\nBest,\n[Your Name]`

export const sprintGuestReply = (audience: SprintAudience) =>
  `Thanks for reaching out. ${audience === 'referral' ? 'That’s a topic I spend a lot of time discussing with business owners.' : 'That’s a topic we’ve spent a lot of time thinking about as a team.'} I’d be happy to hear more about the format. Could you send the questions and a few times that work?`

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
        sell: 'I’ve actually started thinking about my options down the road. Could we talk separately?',
        buy: 'I’m curious about how you approach ownership partnerships. Can we talk separately?',
        referral: 'I think there might be some overlap between our practices. Would you be open to comparing notes?',
      }[audience],
      action: 'Schedule a separate conversation, with their permission.',
      message: {
        sell: 'Of course. We advise owners on ownership transitions. Happy to set up a separate call, understand your goals and explain what options may be worth exploring.',
        buy: 'Happy to. We invest in businesses in your industry. Let’s set up a separate conversation about what you’re looking for and whether there might be a fit.',
        referral: 'Absolutely. Let’s compare the types of owners we each work with and where our services might complement each other.',
      }[audience],
    }
  }
  return {
    label: 'NO REPLY',
    reply: 'The guest has not replied to your thank-you.',
    action: 'Respect their time.',
    message: 'Send the agreed recording or publication update when appropriate. Don’t infer interest in a transaction or launch an automated deal pitch. Leave the door open.',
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
    body: 'A 75-minute one-on-one strategy call with Deepak to define the show angle, owner profile, questions and recording setup.',
    bold: '75-minute one-on-one strategy call',
    label: 'Before launch · Step 1 of 5',
    output: 'Your show strategy',
    note: 'Leave the strategy session with a clear show angle, target owner profile and question framework.',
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
    body: 'Review 150+ target accounts and the invitation copy. You decide which companies and owner profiles count.',
    bold: '150+ target accounts',
    label: 'Before launch · Step 3 of 5',
    output: 'Your approved target list',
    note: 'Review the guest criteria, 150+ accounts and outreach copy. Nothing goes out until launch.',
  },
  {
    title: 'We send the invitations',
    body: 'Our team runs outreach, handles replies, scheduling, reminders, reschedules and a short brief for each guest.',
    label: 'Launch Day to day 14 · Step 4 of 5',
    output: 'Your first five bookings',
    note: 'Once the second payment clears and invites go out, the booking guarantee starts.',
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
    q: 'Are these owners actually looking to sell?',
    a: 'Not necessarily, and that’s intentional. The show is designed to build relationships with owners before they enter a sale process. We don’t represent guests as active sellers or promise that interviews will turn into mandates or acquisitions.',
  },
  {
    q: 'Do I approve who gets invited?',
    a: 'Yes. We agree on the companies and owner profiles that count, then you approve the target-account list and the invitation copy before outreach starts.',
  },
  {
    q: 'Won’t owners see through a podcast invitation?',
    a: 'The interview has to stand on its own merits. We help you build a credible show angle around the guest’s experience, not a disguised request to discuss a transaction. If a business discussion makes sense, keep it separate and ask permission afterward.',
  },
  {
    q: 'What if someone cancels or doesn’t record?',
    a: 'We handle rescheduling. A guest counts toward your five recordings once the interview happens. If we miss either guaranteed milestone, we keep working free until five approved guests record and add two more on us, subject to the participation conditions above.',
  },
  {
    q: 'How much time does this take from me?',
    a: 'The 75-minute strategy call and five 45-minute interviews add up to five hours. Also allow time for the coached practice episode, a short trailer, approvals and publishing. During the sprint, keep at least six recording slots open per week.',
  },
  {
    q: 'When is the second payment due?',
    a: 'On Launch Day, after your strategy session, show angle and name, cover and show page, approved list and invites, and recording room and calendar are ready. Invitations begin once the second $2,500 payment clears.',
  },
  {
    q: 'Are the 40+ bookings from M&A?',
    a: 'No. They’re from The Deep End, a non-M&A podcast. We show that campaign as evidence of our ability to generate guest interest and bookings, not as proof of M&A mandates, closed transactions or guaranteed response rates.',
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
    q: 'What if an owner wants to keep sensitive information private?',
    a: 'Build the show around the owner’s experience, not confidential financials or a potential transaction. Agree on interview topics and publishing permissions in advance, and keep any sensitive business discussion separate from the recording.',
  },
  {
    q: 'Can the show be relevant to both owners and referral partners?',
    a: 'Yes. During strategy we can agree on a show angle that serves your target owner and the trusted professionals around them. Agree on the guest mix before the list is approved so the five recordings align with your goals.',
  },
]
