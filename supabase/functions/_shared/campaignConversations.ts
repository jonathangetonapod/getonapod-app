/**
 * Client campaign conversations: a host's replies and the team's answers on
 * one provider campaign, grouped into one conversation, with whoever owes
 * the next message worked out from data the app can actually trust.
 *
 * Pure apart from hashing, so the rule that decides "Needs reply" and the
 * counts beside it are the same code everywhere they are drawn: the client
 * overview, its filter chips and the portfolio's Needs reply column.
 */
import type { ProviderReply, ProviderTeamReply } from "./outreachProvider.ts";

/** Work status the campaign screens show. Stored statuses map onto these. */
export type ConversationWorkStatus = "needs_reply" | "waiting_on_host" | "closed" | "unresolved";

/** Why a conversation is unresolved, so the screen can say so plainly. */
export type ConversationUnresolvedReason = "unmatched_sender" | "direction_unknown";

/** Statuses an operator may set from the campaign screens. */
export const SETTABLE_CONVERSATION_STATUSES = ["needs_reply", "waiting_on_host", "closed"] as const;
export type SettableConversationStatus = typeof SETTABLE_CONVERSATION_STATUSES[number];

/**
 * The stored column predates these screens (the retired inbox wrote it).
 * Waiting on host is "replied" there: the team answered, the host owes the
 * next message. Closed is "archived"; "booked" also reads as closed.
 */
export function storedStatusFor(status: SettableConversationStatus): "needs_reply" | "replied" | "archived" {
  if (status === "waiting_on_host") return "replied";
  if (status === "closed") return "archived";
  return "needs_reply";
}

export function workStatusFromStored(stored: unknown): ConversationWorkStatus | null {
  if (stored === "needs_reply") return "needs_reply";
  if (stored === "replied") return "waiting_on_host";
  if (stored === "archived" || stored === "booked") return "closed";
  return null;
}

export interface ConversationTarget {
  id: string;
  shortlist_podcast_id: string;
  podcast_id: string;
  podcast_name: string | null;
  host_name: string | null;
}

export interface ConversationStateRow {
  thread_key: string;
  status: string | null;
  /** False when the row exists only to hold a draft: its status is a placeholder. */
  status_explicit: boolean | null;
  status_set_at: string | null;
  draft: unknown;
  updated_at: string | null;
}

export interface ConversationMessage {
  id: string;
  direction: "inbound" | "outbound";
  from_email: string | null;
  from_name: string | null;
  to_email: string | null;
  subject: string | null;
  body_text: string;
  sent_at: string | null;
  automated: boolean;
}

export interface CampaignConversation {
  key: string;
  provider_campaign_id: string;
  host_email: string;
  target: ConversationTarget | null;
  messages: ConversationMessage[];
  status: ConversationWorkStatus;
  /** operator: someone set it; derived: read from message direction; unresolved: neither. */
  status_source: "operator" | "derived" | "unresolved";
  unresolved_reason: ConversationUnresolvedReason | null;
  /** Every host message is an automatic answer (out of office and the like). */
  automatic: boolean;
  interested: boolean | null;
  draft: { body: string; saved_at: string | null } | null;
}

export interface ConversationCounts {
  all: number;
  needs_reply: number;
  waiting_on_host: number;
  closed: number;
  unresolved: number;
  automatic: number;
}

const HEX = "0123456789abcdef";

/**
 * The stored key for one host on one provider campaign. Hashed so a long
 * address still fits the 120-character column, and so the key names no one.
 */
export async function conversationThreadKey(providerCampaignId: string, hostEmail: string): Promise<string> {
  const input = new TextEncoder().encode(`${providerCampaignId.trim()}\n${hostEmail.trim().toLowerCase()}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  let hex = "";
  for (const byte of digest) hex += HEX[byte >> 4] + HEX[byte & 15];
  return `cc:${hex}`;
}

function time(value: string | null): number {
  const parsed = Date.parse(value ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

function draftOf(state: ConversationStateRow | undefined): CampaignConversation["draft"] {
  const draft = state?.draft;
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return null;
  const body = (draft as Record<string, unknown>).body;
  if (typeof body !== "string" || body === "") return null;
  const editedAt = (draft as Record<string, unknown>).edited_at;
  return { body, saved_at: typeof editedAt === "string" ? editedAt : null };
}

/**
 * Who owes the next message.
 *
 * 1. Closed, set by a person, always holds: a declined show stays declined.
 * 2. Needs reply / Waiting on host, set by a person, holds until a message
 *    newer than that decision arrives; then the newer message decides.
 * 3. A sender nobody pitched is unresolved: it may be an assistant, or
 *    someone else entirely, and is not counted until someone classifies it.
 * 4. Without the team's own sent replies the direction is unknown, and the
 *    conversation is unresolved rather than guessed to need a reply.
 * 5. Otherwise the newest human message decides: the host's means the team
 *    owes a reply; the team's means the host does. Automatic answers never
 *    put the ball in the team's court.
 */
export function deriveConversationStatus(input: {
  messages: ConversationMessage[];
  matched: boolean;
  directionKnown: boolean;
  state: ConversationStateRow | undefined;
}): Pick<CampaignConversation, "status" | "status_source" | "unresolved_reason"> {
  const { messages, matched, directionKnown, state } = input;
  const explicit = state && state.status_explicit !== false ? workStatusFromStored(state.status) : null;
  if (explicit === "closed") return { status: "closed", status_source: "operator", unresolved_reason: null };
  const human = messages.filter((message) => !message.automated);
  const newest = human.reduce<ConversationMessage | null>(
    (latest, message) => (!latest || time(message.sent_at) >= time(latest.sent_at) ? message : latest),
    null,
  );
  if (explicit) {
    const decidedAt = time(state?.status_set_at ?? state?.updated_at ?? null);
    if (!newest || time(newest.sent_at) <= decidedAt) {
      return { status: explicit, status_source: "operator", unresolved_reason: null };
    }
  }
  if (!matched) return { status: "unresolved", status_source: "unresolved", unresolved_reason: "unmatched_sender" };
  // Only automatic answers: the pitch is still the last thing a person sent.
  if (!newest) return { status: "waiting_on_host", status_source: "derived", unresolved_reason: null };
  if (!directionKnown) {
    return { status: "unresolved", status_source: "unresolved", unresolved_reason: "direction_unknown" };
  }
  return newest.direction === "inbound"
    ? { status: "needs_reply", status_source: "derived", unresolved_reason: null }
    : { status: "waiting_on_host", status_source: "derived", unresolved_reason: null };
}

/**
 * Host replies and team answers → one conversation per host per provider
 * campaign, newest activity first. A team answer only joins a conversation
 * the host started; on its own it is not a conversation to work.
 */
export async function buildConversations(input: {
  inbound: ProviderReply[];
  outbound: ProviderTeamReply[];
  /** Whether the team's sent replies were read for this provider campaign. */
  directionKnown: (providerCampaignId: string) => boolean;
  /** Mailboxes this workspace sends from: their messages are the team's, whichever folder they sit in. */
  teamEmails: Set<string>;
  targetFor: (hostEmail: string) => ConversationTarget | null;
  states: Map<string, ConversationStateRow>;
  fallbackCampaignId: string;
}): Promise<CampaignConversation[]> {
  const groups = new Map<string, { campaignId: string; hostEmail: string; messages: ConversationMessage[]; interested: boolean | null }>();
  const groupFor = (campaignId: string, hostEmail: string) => {
    const id = `${campaignId}\n${hostEmail}`;
    let group = groups.get(id);
    if (!group) {
      group = { campaignId, hostEmail, messages: [], interested: null };
      groups.set(id, group);
    }
    return group;
  };
  for (const reply of input.inbound) {
    const from = reply.from_email?.trim().toLowerCase();
    if (!from || input.teamEmails.has(from)) continue;
    const group = groupFor(reply.campaign_id ?? input.fallbackCampaignId, from);
    group.messages.push({
      id: `in:${reply.id}`,
      direction: "inbound",
      from_email: from,
      from_name: reply.from_name,
      to_email: null,
      subject: reply.subject,
      body_text: reply.body_text,
      sent_at: reply.received_at,
      automated: reply.automated,
    });
    if (reply.interested !== null) group.interested = group.interested === true ? true : reply.interested;
  }
  for (const reply of input.outbound) {
    const to = reply.to_email?.trim().toLowerCase();
    if (!to) continue;
    const group = groups.get(`${reply.campaign_id ?? input.fallbackCampaignId}\n${to}`);
    if (!group) continue;
    group.messages.push({
      id: `out:${reply.id}`,
      direction: "outbound",
      from_email: reply.from_email,
      from_name: reply.from_name,
      to_email: to,
      subject: reply.subject,
      body_text: reply.body_text,
      sent_at: reply.sent_at,
      automated: false,
    });
  }
  const conversations: CampaignConversation[] = [];
  for (const group of groups.values()) {
    group.messages.sort((a, b) => time(a.sent_at) - time(b.sent_at));
    const key = await conversationThreadKey(group.campaignId, group.hostEmail);
    const state = input.states.get(key);
    const target = input.targetFor(group.hostEmail);
    const inbound = group.messages.filter((message) => message.direction === "inbound");
    conversations.push({
      key,
      provider_campaign_id: group.campaignId,
      host_email: group.hostEmail,
      target,
      messages: group.messages,
      ...deriveConversationStatus({
        messages: group.messages,
        matched: Boolean(target),
        directionKnown: input.directionKnown(group.campaignId),
        state,
      }),
      automatic: inbound.length > 0 && inbound.every((message) => message.automated),
      interested: group.interested,
      draft: draftOf(state),
    });
  }
  const latest = (conversation: CampaignConversation) =>
    time(conversation.messages[conversation.messages.length - 1]?.sent_at ?? null);
  return conversations.sort((a, b) => latest(b) - latest(a));
}

/**
 * The counts the filter chips and the portfolio show. Automatic-only
 * conversations sit outside the directional counts unless the operator chose
 * to see them, so a count never disagrees with the list it labels.
 */
export function countConversations(
  conversations: Array<Pick<CampaignConversation, "status" | "automatic">>,
  includeAutomatic = false,
): ConversationCounts {
  const counts: ConversationCounts = { all: 0, needs_reply: 0, waiting_on_host: 0, closed: 0, unresolved: 0, automatic: 0 };
  for (const conversation of conversations) {
    if (conversation.automatic) counts.automatic += 1;
    if (conversation.automatic && !includeAutomatic) continue;
    counts.all += 1;
    counts[conversation.status] += 1;
  }
  return counts;
}
