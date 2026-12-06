/**
 * The caller's address, for rate limiting public endpoints.
 *
 * `cf-connecting-ip` is set by the edge, not the caller, so it wins.
 * `x-forwarded-for` is a list the client can prepend to, so only the *last*
 * entry — the one the nearest proxy appended — is trusted. Reading the first
 * entry would let anyone reset their own bucket per request.
 */
export function callerAddress(req: Request): string | null {
  const direct = req.headers.get('cf-connecting-ip')?.trim()
  if (direct) return direct
  const chain = req.headers.get('x-forwarded-for')?.split(',').map((part) => part.trim()).filter(Boolean)
  return chain?.length ? chain[chain.length - 1] : null
}

/**
 * A salted hash of the caller's address, for counting only. Salted with the
 * service role key, which never leaves the function, so the stored value cannot
 * be reversed into an address by anyone reading the table.
 */
export async function hashSourceIp(req: Request, scope: string): Promise<string | null> {
  const address = callerAddress(req)
  if (!address) return null
  const salt = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${scope}:${address}`))
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
