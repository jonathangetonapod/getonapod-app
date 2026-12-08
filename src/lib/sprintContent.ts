/** Copy for the homepage (the Dream Client Podcast Sprint) that repeats: the sample outreach per industry, and the FAQ. */

export const SPRINT_PATH = '/'
export const SPRINT_CAL_URL = 'https://cal.com/jonathan-garces-x5v8tl/30minutes'

export const SPRINT_SEO = {
  image: '/sprint-og.png',
  imageAlt: 'Get On A Pod: get your dream clients on the mic. Five recorded buyer interviews in 45 days.',
  title: 'Get Dream Clients on Your Podcast in 45 Days | Get On A Pod',
  description: 'We build your B2B podcast, invite the buyers you want to work with and book five of them as guests in 45 days. You host the conversations. $5,000 one time.',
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
    id: 'search',
    label: 'Retained executive search',
    intro: 'You run a retained search firm for manufacturers. The guest you want to meet is the CEO who decides when a plant needs its first general manager.',
    invite: {
      subject: 'Who ran the first shift at your second plant?',
      body: [
        'Hi Luis, I saw the photos from your second plant opening. I’m putting together a show about the people decisions behind factory expansions. How did you decide who would run the new floor, and what did you want that person to handle without calling you?',
        'Would you walk me through opening week in a 45-minute interview? I can send the questions ahead.',
      ],
    },
    show: {
      name: 'The Second Plant',
      premise: 'Manufacturing leaders revisit the hires and handoffs that made their next plant possible.',
      question: 'Take us onto the floor that first Monday. Which call did your new plant leader make, and what did it tell you about the hire?',
    },
    followUp: {
      subject: 'The question you wish you’d asked in the interview',
      body: [
        'Luis, your story about the night shift explained why experience with a four-person crew mattered more to you than the size of someone’s last plant. I appreciated that detail.',
        'You mentioned you’ll be hiring another site leader next year. Would it help to compare notes on interview questions that bring out that kind of judgment?',
      ],
    },
  },
  {
    id: 'hotel',
    label: 'Hospitality design',
    intro: 'You lead a hospitality architecture or design studio. You’d like to meet independent hotel owners and developers while they’re still thinking through their next property.',
    invite: {
      subject: 'What made you keep the courtyard?',
      body: [
        'Hi Ana, I saw the original courtyard in the photos of your hotel reopening. I’d love to hear about the moment you decided to keep it. Did that mean giving up guest rooms, changing the budget, or convincing a partner it was worth it?',
        'I host Before the Doors Opened, a show about the decisions behind independent hotels. Would you tell that story in a 45-minute interview?',
      ],
    },
    show: {
      name: 'Before the Doors Opened',
      premise: 'Independent hotel owners walk us through one decision that shaped a property.',
      question: 'Pick a corner of the hotel that almost looked different. What was on the original plan, who argued for the change and how do guests use it today?',
    },
    followUp: {
      subject: 'Breakfast in the courtyard',
      body: [
        'Ana, I loved hearing that the space you nearly turned into two rooms is now where guests have breakfast. Thank you for sharing the argument on both sides.',
        'You mentioned facing a similar choice at your next property. Would it be useful to sketch a couple of options together on a separate call?',
      ],
    },
  },
  {
    id: 'cfo',
    label: 'Specialized CFO firms',
    intro: 'Your outsourced finance firm specializes in agencies. You want to meet founders working out when a new account can pay for their next hire.',
    invite: {
      subject: 'Who did you hire after you won the retail account?',
      body: [
        'Hi Alex, I saw you’re hiring a producer after landing the retail account. I’m interviewing agency owners about the decisions a new client sets in motion. How did you decide which role to fill first, especially before the first invoice cleared?',
        'Would you walk me through that decision on a 45-minute episode of Behind the Margin?',
      ],
    },
    show: {
      name: 'Behind the Margin',
      premise: 'Agency founders open up about one decision that changed what they earned on a piece of work.',
      question: 'Take us back to the week you signed the account. What did you know about the workload, and what were you still guessing?',
    },
    followUp: {
      subject: 'The gap before that first invoice',
      body: [
        'Alex, your point about making payroll twice before the first invoice was paid stuck with me. It explained the hiring decision better than any headcount number could.',
        'You mentioned another big account might land this spring. Would my cash-planning worksheet be useful as you think through that hire?',
      ],
    },
  },
  {
    id: 'benefits',
    label: 'Employee benefits',
    intro: 'You’re an independent benefits broker who wants to meet HR leaders at multi-location employers before the next renewal.',
    invite: {
      subject: 'How did your night shift hear about the new benefits?',
      body: [
        'Hi Denise, I saw your team opened a second distribution center this year. I’m interviewing HR leaders about the practical side of looking after people across shifts. How did you make sure someone starting at 10 p.m. could ask the same benefits questions as the office team?',
        'Would you share what worked in a 45-minute conversation? I’d send the questions first.',
      ],
    },
    show: {
      name: 'Across the Shifts',
      premise: 'HR leaders share the decisions that made a difference to employees working in different places and at different hours.',
      question: 'Take one enrollment week. When did you first hear from the night crew, and what did their questions change about your rollout?',
    },
    followUp: {
      subject: 'The five minutes before shift change',
      body: [
        'Denise, holding office hours just before shift change was such a practical idea. Thanks for explaining how you got the supervisors involved.',
        'You mentioned wanting clearer enrollment materials next year. Would a sample one-page guide be useful as you plan the next rollout?',
      ],
    },
  },
  {
    id: 'ma',
    label: 'M&A advisors',
    intro: 'You’re an M&A advisor building relationships with owners of privately held manufacturers, often years before they consider a sale.',
    invite: {
      subject: 'What changed when you hired your first plant manager?',
      body: [
        'Hi Elena, I saw you promoted someone from the shop floor to run the plant. I’m putting together a show about what owners pass on as their companies grow. What was the first decision you let the new manager make without checking with you?',
        'I’d love to hear that story in a 45-minute conversation. Would you be open to it?',
      ],
    },
    show: {
      name: 'The Owner’s Chair',
      premise: 'Owners of closely held businesses tell the story of one responsibility they learned to hand over.',
      question: 'Pick a call that used to come straight to you. Who answers it now, and what did it take to trust them with it?',
    },
    followUp: {
      subject: 'The quote your plant manager signed',
      body: [
        'Elena, I liked the moment when you saw the quote had already gone out and realized your manager had handled it. Thank you for telling that story.',
        'You mentioned customer relationships are the next thing you’d like to hand over. Would it help to compare notes on how other owners approach that transition?',
      ],
    },
  },
  {
    id: 'insurance',
    label: 'Commercial insurance',
    intro: 'Imagine you’re a commercial insurance broker who wants to meet CFOs at regional contractors. Here’s one way to invite a CFO onto a brand-new show.',
    invite: {
      subject: 'Could we talk about your first hospital build?',
      body: [
        'Hi Maya, I saw your team just finished its first hospital project. I’m starting a podcast about the decisions behind big construction jobs. I’d love to hear how you decided the contract was worth taking and what you’d look for in the next one.',
        'Would you be up for a 45-minute interview? Happy to send the questions first.',
      ],
    },
    show: {
      name: 'The Contractor’s Chair',
      premise: 'Conversations with the people who decide which jobs to bid, which risks to take and when to walk away.',
      question: 'Pick one project and take us inside the decision. We’ll send the questions in advance. Allow 45 minutes to record.',
    },
    followUp: {
      subject: 'Thanks for walking me through that bid.',
      body: [
        'Maya, I keep thinking about the insurance requirement you spotted before signing. That’s the kind of detail another contractor could easily miss.',
        'You mentioned your next renewal is coming up. Would it be useful to compare notes on what changed after the hospital job?',
      ],
    },
  },
  {
    id: 'it',
    label: 'Managed IT services',
    intro: 'You run an IT services firm and want to meet operations leaders opening new outpatient clinics.',
    invite: {
      subject: 'What surprised you about opening clinic three?',
      body: [
        'Hi Jordan, I saw your third clinic opened last month. I’m interviewing healthcare operators about what opening day actually takes. Which routine from your first two sites did you have to rethink before the first patient walked in?',
        'Would you share the story in a 45-minute interview? We can keep it focused on operations.',
      ],
    },
    show: {
      name: 'Opening the Next Clinic',
      premise: 'Clinic operators revisit the decisions that got a new location ready for its first patient.',
      question: 'Walk us through the last week before opening. What looked ready on paper but needed one more test?',
    },
    followUp: {
      subject: 'Your front-desk rehearsal',
      body: [
        'Jordan, having the front-desk team run a mock check-in was a great detail. I can see why you want to repeat it at site four.',
        'You mentioned login setup held up the rehearsal. Would it help if I sent the account-readiness checklist we use with multi-site teams?',
      ],
    },
  },
  {
    id: 'build',
    label: 'Commercial contractors',
    intro: 'You’re a commercial contractor who wants to meet facilities directors planning renovations across occupied properties.',
    invite: {
      subject: 'How did you keep the lobby open during the renovation?',
      body: [
        'Hi Dana, I saw the photos of the lobby reopening on Market Street. I’m recording interviews about projects where the building has to stay open. How did you decide which work could happen around tenants and which had to wait until night?',
        'Could we spend 45 minutes on that one project? I’ll send the questions ahead.',
      ],
    },
    show: {
      name: 'While the Building Stays Open',
      premise: 'Facilities leaders talk through a renovation from the perspective of the people who had to keep the building running.',
      question: 'Choose the week when the schedule got tight. Who needed to be in the room, and which decision kept the doors open?',
    },
    followUp: {
      subject: 'The delivery window you moved',
      body: [
        'Dana, moving deliveries before the morning tenant rush sounded simple until you explained how many people had to agree. Thanks for taking me inside it.',
        'You mentioned a similar lobby project is coming up. Would you like the phasing checklist our site teams use when tenants are still in the building?',
      ],
    },
  },
  {
    id: 'recruit',
    label: 'Recruiting firms',
    intro: 'You run a recruiting firm and want to meet agency owners who are building their client-success team.',
    invite: {
      subject: 'When did you hand off your biggest client?',
      body: [
        'Hi Sam, I saw you promoted your first head of client services. I’m talking to agency owners about the account they found hardest to hand off. How did you decide your biggest client was ready for someone else to lead the weekly call?',
        'Would you join me for a 45-minute episode? I’d love to dig into that handoff.',
      ],
    },
    show: {
      name: 'Who Owns the Account?',
      premise: 'Agency owners and client-service leads unpack the hires and handoffs that changed how they work with clients.',
      question: 'Bring one handoff to mind. Tell us what you said to the client, who ran the next call and what surprised you.',
    },
    followUp: {
      subject: 'The first client call you skipped',
      body: [
        'Sam, the detail I’ll remember is that you stayed off the call but left your new lead a one-page brief. That gave them room to own the conversation.',
        'You said you’re hiring a second account lead. Would it be useful to see a sample interview exercise for that role?',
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
    q: 'Do I get to choose who counts as a dream guest?',
    a: 'Yes. Before outreach, we agree on the types of companies and the roles you want to meet. If you sell commercial insurance to regional contractors and their CFO makes the buying decision, that’s who we target. You approve the list and the invites.',
  },
  {
    q: 'Why would a buyer say yes to episode one?',
    a: 'Give them a question they’re especially well placed to answer. A guest who led a major project can tell the story behind a decision few people saw. Your show page and three-minute trailer let them hear the premise before they commit.',
    link: { href: '#sample-invite', label: 'Read a sample invitation.' },
  },
  {
    q: 'How do I follow up without making the interview feel like a pitch?',
    a: 'Keep the recording focused on the story you invited them to tell. If they raise a problem you can help solve, ask permission afterward for a separate conversation. The follow-up kit gives you an off-air script and emails you can adapt.',
  },
  {
    q: 'What happens if someone cancels or misses a recording?',
    a: 'We handle rescheduling. A guest counts toward your five recordings once the interview happens. Keep at least six slots open each week and attend the sessions. If we miss either guaranteed milestone, we keep working free until five approved guests record and add two more on us.',
  },
  {
    q: 'How much of my time should I set aside?',
    a: 'The 75-minute strategy call and five 45-minute interviews add up to five hours. Also set aside time for one coached practice episode, a three-minute trailer, approvals and publishing. During the sprint, open at least six recording slots per week so guests can choose a time.',
  },
  {
    q: 'When is the second payment due?',
    a: 'Once your strategy session is complete, the angle and name are set, the cover and page are ready, you’ve approved the guest list and invites, and the recording room and booking calendar are set up. We send invites when the payment clears.',
  },
  {
    q: 'Do you edit or publish episodes?',
    a: 'No. You keep the raw recordings and handle editing and publishing. Clips and social posting aren’t included.',
  },
  {
    q: 'Who isn’t this for?',
    a: 'It’s not a fit for consumer businesses, low-ticket offers or businesses that win sales through bids. We take one client per niche per metro area so two clients aren’t inviting the same buyers.',
  },
  {
    q: 'Can you keep booking after the sprint?',
    a: 'Yes. Ongoing guest booking is $2,000 per month and covers list refreshes, scheduling, reschedules and a brief on each guest. Recording, editing and publishing stay with you.',
  },
]
