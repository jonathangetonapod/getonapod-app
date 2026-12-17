import {
  buildConversations,
  type ConversationStateRow,
  conversationThreadKey,
  countConversations,
  deriveConversationStatus,
  storedStatusFor,
  workStatusFromStored,
  type ConversationMessage,
} from "./campaignConversations.ts";
import type { ProviderReply, ProviderTeamReply } from "./outreachProvider.ts";

function assertEquals(actual: unknown, expected: unknown, message: string): void {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) throw new Error(`${message}: expected ${right}, got ${left}`);
}

const target = { id: "t1", shortlist_podcast_id: "s1", podcast_id: "p1", podcast_name: "The Leadership Edit", host_name: "Pat" };

function inbound(id: string, at: string, extra: Partial<ProviderReply> = {}): ProviderReply {
  return {
    id, campaign_id: "42", from_email: "pat@show.fm", from_name: "Pat", subject: "Re: Guest",
    body_text: "Could you send two episode ideas?", received_at: at, automated: false, interested: null, ...extra,
  };
}

function outbound(id: string, at: string, extra: Partial<ProviderTeamReply> = {}): ProviderTeamReply {
  return {
    id, campaign_id: "42", from_email: "team@agency.com", from_name: "Team", to_email: "pat@show.fm",
    subject: "Re: Guest", body_text: "Here are two ideas.", sent_at: at, ...extra,
  };
}

function message(direction: "inbound" | "outbound", at: string, automated = false): ConversationMessage {
  return { id: at, direction, from_email: null, from_name: null, to_email: null, subject: null, body_text: "", sent_at: at, automated };
}

function state(status: string, setAt: string, explicit = true): ConversationStateRow {
  return { thread_key: "k", status, status_explicit: explicit, status_set_at: setAt, draft: null, updated_at: setAt };
}

Deno.test("thread key is stable, case-insensitive on the address, and fits the column", async () => {
  const one = await conversationThreadKey("42", "Pat@Show.fm");
  const two = await conversationThreadKey("42", "pat@show.fm ");
  assertEquals(one, two, "same host, same key");
  assertEquals(one.length <= 120, true, "fits thread_key");
  assertEquals(one === await conversationThreadKey("43", "pat@show.fm"), false, "campaign is part of the identity");
});

Deno.test("stored statuses map both ways", () => {
  assertEquals(storedStatusFor("waiting_on_host"), "replied", "waiting is replied");
  assertEquals(storedStatusFor("closed"), "archived", "closed is archived");
  assertEquals(workStatusFromStored("booked"), "closed", "booked reads closed");
  assertEquals(workStatusFromStored("review"), null, "review is not a work status");
});

Deno.test("the newest human message decides who owes the reply", () => {
  const base = { matched: true, directionKnown: true, state: undefined };
  assertEquals(
    deriveConversationStatus({ ...base, messages: [message("outbound", "2026-12-15"), message("inbound", "2026-12-16")] }).status,
    "needs_reply", "host wrote last");
  assertEquals(
    deriveConversationStatus({ ...base, messages: [message("inbound", "2026-12-15"), message("outbound", "2026-12-16")] }).status,
    "waiting_on_host", "team wrote last");
  assertEquals(
    deriveConversationStatus({ ...base, messages: [message("outbound", "2026-12-15"), message("inbound", "2026-12-16", true)] }).status,
    "waiting_on_host", "an out-of-office does not put the ball in the team's court");
});

Deno.test("an unmatched sender or an unknown direction is unresolved, not guessed", () => {
  const messages = [message("inbound", "2026-12-16")];
  assertEquals(deriveConversationStatus({ messages, matched: false, directionKnown: true, state: undefined }),
    { status: "unresolved", status_source: "unresolved", unresolved_reason: "unmatched_sender" }, "unmatched");
  assertEquals(deriveConversationStatus({ messages, matched: true, directionKnown: false, state: undefined }),
    { status: "unresolved", status_source: "unresolved", unresolved_reason: "direction_unknown" }, "no sent folder");
  assertEquals(deriveConversationStatus({ messages, matched: false, directionKnown: true, state: state("replied", "2026-12-17") }).status,
    "waiting_on_host", "an operator's classification resolves an unmatched sender");
});

Deno.test("an operator's status holds until a newer message, and closed always holds", () => {
  const messages = [message("inbound", "2026-12-16T10:00:00Z")];
  const base = { messages, matched: true, directionKnown: true };
  assertEquals(deriveConversationStatus({ ...base, state: state("replied", "2026-12-16T11:00:00Z") }).status,
    "waiting_on_host", "set after the host's message");
  assertEquals(deriveConversationStatus({ ...base, state: state("replied", "2026-12-16T09:00:00Z") }).status,
    "needs_reply", "the host wrote again after it was set");
  assertEquals(deriveConversationStatus({ ...base, state: state("archived", "2026-12-01T00:00:00Z") }).status,
    "closed", "closed holds over newer mail");
});

Deno.test("a draft-only row carries no status", () => {
  const messages = [message("outbound", "2026-12-15"), message("inbound", "2026-12-16")];
  const result = deriveConversationStatus({ messages, matched: true, directionKnown: true, state: state("needs_reply", "2026-12-17", false) });
  assertEquals(result, { status: "needs_reply", status_source: "derived", unresolved_reason: null }, "derived, not operator");
  const waiting = deriveConversationStatus({
    messages: [message("inbound", "2026-12-15"), message("outbound", "2026-12-16")],
    matched: true, directionKnown: true, state: state("needs_reply", "2026-12-17", false),
  });
  assertEquals(waiting.status, "waiting_on_host", "saving a draft never moves the conversation to Needs reply");
});

Deno.test("conversations group a host's replies with the team's answers per campaign", async () => {
  const conversations = await buildConversations({
    inbound: [
      inbound("1", "2026-12-15T10:00:00Z"),
      inbound("2", "2026-12-17T10:00:00Z", { campaign_id: "43", from_email: "ann@other.fm", body_text: "Full this season" }),
      inbound("3", "2026-12-16T10:00:00Z", { from_email: "team@agency.com" }),
    ],
    outbound: [outbound("9", "2026-12-16T09:00:00Z"), outbound("10", "2026-12-16T09:00:00Z", { to_email: "stranger@x.fm" })],
    directionKnown: () => true,
    teamEmails: new Set(["team@agency.com"]),
    targetFor: (email) => (email === "pat@show.fm" ? target : null),
    states: new Map(),
    fallbackCampaignId: "42",
  });
  assertEquals(conversations.map((c) => [c.provider_campaign_id, c.host_email]), [["43", "ann@other.fm"], ["42", "pat@show.fm"]], "newest first, team mailbox excluded");
  assertEquals(conversations[1].messages.map((m) => m.direction), ["inbound", "outbound"], "oldest first inside");
  assertEquals(conversations[1].status, "waiting_on_host", "team answered last");
  assertEquals(conversations[0].status, "unresolved", "unmatched sender");
});

Deno.test("counts leave automatic-only conversations out unless asked", () => {
  const list = [
    { status: "needs_reply" as const, automatic: false },
    { status: "waiting_on_host" as const, automatic: true },
    { status: "unresolved" as const, automatic: false },
  ];
  assertEquals(countConversations(list), { all: 2, needs_reply: 1, waiting_on_host: 0, closed: 0, unresolved: 1, automatic: 1 }, "default");
  assertEquals(countConversations(list, true).waiting_on_host, 1, "with automatic");
});
