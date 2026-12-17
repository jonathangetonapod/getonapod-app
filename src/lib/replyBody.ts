export interface SplitReplyBody {
  /** What the sender wrote this time. */
  latest: string
  /** The quoted conversation below it, oldest-last as mail clients quote it; empty when none. */
  earlier: string
}

// Lines that open the quoted history a mail client appends under a reply.
const QUOTE_HEADERS: RegExp[] = [
  /^-{2,}\s*(original|forwarded) message\s*-{2,}\s*$/i,
  /^_{5,}\s*$/,
  // Gmail and Apple Mail: "On <date>, <name> wrote:", sometimes wrapped onto two lines.
  /^on\s.+\bwrote:\s*$/i,
  // Outlook: a "From:" line followed within a few lines by "Sent:" or "Date:".
  /^from:\s.+/i,
]

function opensQuote(lines: string[], index: number): boolean {
  const line = lines[index].trim()
  if (!line) return false
  if (/^>/.test(line)) return true
  if (/^on\s/i.test(line) && !/wrote:\s*$/i.test(line)) {
    const next = (lines[index + 1] ?? '').trim()
    return /wrote:\s*$/i.test(next) && `${line} ${next}`.length < 300
  }
  if (/^from:\s/i.test(line)) {
    return lines.slice(index + 1, index + 5).some((next) => /^(sent|date):\s/i.test(next.trim()))
  }
  return QUOTE_HEADERS.some((pattern) => pattern.test(line))
}

/**
 * Separates a reply's own words from the history quoted under it, so the
 * reading pane can show the newest message first and fold the rest away.
 * Plain text in, plain text out: nothing here is ever rendered as markup.
 */
export function splitReplyBody(body: string | null | undefined): SplitReplyBody {
  const text = (body ?? '').replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  const start = lines.findIndex((_, index) => opensQuote(lines, index))
  if (start <= 0) {
    // No quote, or the whole body is quoted: show it all as the message.
    return { latest: text.trim(), earlier: '' }
  }
  const latest = lines.slice(0, start).join('\n').trim()
  const earlier = lines.slice(start)
    .map((line) => line.replace(/^\s*(>\s?)+/, ''))
    .join('\n')
    .trim()
  if (!latest) return { latest: text.trim(), earlier: '' }
  return { latest, earlier }
}
