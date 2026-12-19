import { isRootDomain, normalizeDomainInput, subdomainLabel } from '@/lib/customDomain'
import type { WorkspaceDomainStatus } from '@/services/workspaceDomains'
import type { WorkspaceOwnDomainRecord } from '@/services/workspaceOwnDomain'

const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u
const LAST_LABEL_PATTERN = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/u
const NOT_AN_ADDRESS = 'Enter an address like podcasts.youragency.com: letters, numbers and hyphens, with dots between.'

/** Why what was typed cannot be used, in the owner's own terms. Null when it can. */
export function ownDomainProblem(value: string, platformHost: string): string | null {
  const hostname = normalizeDomainInput(value)
  if (!hostname) return null
  // Checked first: an accented address fails the pattern below, and the
  // general message would not say what to type instead.
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7f]/u.test(hostname)) {
    return 'Use plain letters, numbers and hyphens. For an address with accents or other scripts, enter the form that starts with xn--.'
  }
  const labels = hostname.split('.')
  if (
    labels.length < 2
    || !HOSTNAME_PATTERN.test(hostname)
    || hostname.length > 253
    || labels.some((label) => label.length > 63)
    || !LAST_LABEL_PATTERN.test(labels[labels.length - 1])
  ) {
    return NOT_AN_ADDRESS
  }
  if (hostname === platformHost || hostname.endsWith(`.${platformHost}`)) {
    return 'That is our address. Use one on a domain you own and can edit the DNS for.'
  }
  if (hostname.startsWith('www.')) {
    const rest = hostname.slice(4)
    // www in front of a subdomain is a habit, not a website to protect.
    if (!isRootDomain(rest)) return `Leave off the www: use ${rest}.`
    return `${hostname} is the address your website is on, and pointing it here would replace your site. Use a subdomain such as podcasts.${rest}.`
  }
  if (isRootDomain(hostname)) {
    return `${hostname} is the address your website is on, and pointing it here would replace your site. Use a subdomain such as podcasts.${hostname}.`
  }
  return null
}

export interface OwnDomainAdvice {
  /** Good news reads differently from something to fix. */
  tone: 'ok' | 'fix' | 'wait'
  /** What the check found, in one line. */
  title: string
  /** What to do about it. */
  detail: string
}

/**
 * What a check of the owner's DNS record found, in their terms.
 *
 * Every one of these looks the same from the outside: the address is not live
 * yet. The fix is different each time, and the commonest (the full address
 * typed into a Name field that adds the domain itself) is one no amount of
 * waiting cures.
 *
 * The address's status changes what a correct record means. On one that is
 * being set up it is good news. On one that has stopped working it says the
 * fault is not in the owner's DNS, and waiting will not mend it.
 */
export function ownDomainRecordAdvice(
  record: WorkspaceOwnDomainRecord,
  hostname: string,
  status: WorkspaceDomainStatus = 'awaiting_dns',
): OwnDomainAdvice {
  const label = subdomainLabel(hostname)
  const expected = record.expected ?? 'the value shown below'
  switch (record.finding) {
    case 'correct':
      if (status === 'failed') {
        return {
          tone: 'fix',
          title: 'Your DNS record is correct, but the address is not being served.',
          detail: 'Nothing needs changing at your DNS host. Remove this address and add it again. If it still does not work, contact support.',
        }
      }
      return {
        tone: 'ok',
        title: 'Your DNS record is correct.',
        detail: 'Nothing more to do at your DNS host. The secure certificate is being issued, which usually takes a few minutes, and this page will switch to Live on its own.',
      }
    case 'not_found':
      return {
        tone: 'wait',
        title: `No record found for ${hostname} yet.`,
        detail: `If you saved it in the last few minutes, give it time to spread. If it has been longer, check the Name field at your DNS host: most want only "${label}", and a few want the full address.`,
      }
    case 'doubled_name':
      return {
        tone: 'fix',
        title: `The record was saved as ${record.found ?? `${hostname} with your domain repeated`}.`,
        detail: `Your DNS host adds your domain to the name itself. Edit the record and put only "${label}" in the Name field.`,
      }
    case 'shared_target':
      return {
        tone: 'fix',
        title: `Your record points at ${record.found ?? 'an older value'}.`,
        detail: `That is an older value. Edit the record and change its value to ${expected}.`,
      }
    case 'other_workspace':
      return {
        tone: 'fix',
        title: 'Your record points at a different workspace.',
        detail: `Edit the record and change its value to ${expected}, which is the one for this workspace.`,
      }
    case 'wrong_target':
      return {
        tone: 'fix',
        title: `Your record points at ${record.found ?? 'a different value'}.`,
        detail: `Edit the record and change its value to ${expected}.`,
      }
    case 'proxied':
      return {
        tone: 'fix',
        title: 'Your record is behind a proxy, so its value cannot be read.',
        detail: 'On Cloudflare, open the record and set Proxy status to DNS only: a grey cloud, not orange. Then check again.',
      }
    case 'address_record':
      return {
        tone: 'fix',
        title: `${hostname} has an address record${record.found ? ` pointing at ${record.found}` : ''}, not the one shown below.`,
        detail: `Delete that record at your DNS host, then create a CNAME record named "${label}" with the value ${expected}.`,
      }
    default:
      return {
        tone: 'wait',
        title: 'Your DNS record could not be read just now.',
        detail: 'Nothing is wrong on your side as far as we can tell. Check again in a minute.',
      }
  }
}

/** The record, written out for whoever looks after the agency's website. */
export function ownDomainInstructions(hostname: string, value: string): string {
  const label = subdomainLabel(hostname)
  return [
    `Please add this DNS record so our client pages can open on ${hostname}.`,
    '',
    'Type: CNAME',
    `Name: ${label} (if your DNS host wants the full name, use ${hostname})`,
    `Value: ${value}`,
    '',
    'If the domain is on Cloudflare, set Proxy status to DNS only (grey cloud).',
    'This adds one new address. It does not change the website or email.',
  ].join('\n')
}
