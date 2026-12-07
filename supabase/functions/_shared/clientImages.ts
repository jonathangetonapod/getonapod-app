import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'
import { HttpError } from './httpError.ts'

/*
 * A client's profile photo and company logo, written by the client in the
 * portal or by their agency. The browser shrinks every picture before sending
 * it, so the cap is small: it fits the body limits both callers already have.
 */
export const CLIENT_IMAGE_MAX_BYTES = 280 * 1024
/** Base64 of the largest picture plus the rest of the request. */
export const CLIENT_IMAGE_MAX_BODY_BYTES = 400_000
const BUCKET = 'client-assets'
const PUBLIC_MARKER = `/storage/v1/object/public/${BUCKET}/`
const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export type ClientImageKind = 'photo' | 'logo'
type ClientImageColumn = 'photo_url' | 'company_logo_url'

export interface ClientImageChange {
  kind: ClientImageKind
  /** Null removes the picture. */
  image: { bytes: Uint8Array; mimeType: string; extension: string } | null
}

function signatureMatches(bytes: Uint8Array, mimeType: string): boolean {
  const starts = (signature: number[], at = 0) => signature.every((byte, index) => bytes[at + index] === byte)
  if (mimeType === 'image/png') return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (mimeType === 'image/jpeg') return starts([0xff, 0xd8, 0xff])
  // RIFF....WEBP
  return starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)
}

/** Reads { kind, mime_type, image_base64 } or { kind, remove: true }. */
export function parseClientImage(value: unknown): ClientImageChange {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_FIELD', 'profile_image must be an object')
  }
  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => !['kind', 'mime_type', 'image_base64', 'remove'].includes(key))) {
    throw new HttpError(400, 'INVALID_FIELD', 'profile_image has an unknown field')
  }
  if (input.kind !== 'photo' && input.kind !== 'logo') {
    throw new HttpError(400, 'INVALID_FIELD', 'profile_image.kind must be photo or logo')
  }
  if (input.remove === true) return { kind: input.kind, image: null }

  const mimeType = typeof input.mime_type === 'string' ? input.mime_type : ''
  const extension = Object.hasOwn(EXTENSIONS, mimeType) ? EXTENSIONS[mimeType] : null
  if (!extension) throw new HttpError(400, 'INVALID_IMAGE_TYPE', 'Choose a PNG, JPEG, or WebP image')
  const base64 = typeof input.image_base64 === 'string' ? input.image_base64 : ''
  if (base64.length > Math.ceil(CLIENT_IMAGE_MAX_BYTES / 3) * 4) {
    throw new HttpError(413, 'IMAGE_TOO_LARGE', 'That image is too large')
  }
  let bytes: Uint8Array
  try {
    bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
  } catch {
    throw new HttpError(400, 'INVALID_IMAGE', 'That image could not be read')
  }
  if (bytes.byteLength > CLIENT_IMAGE_MAX_BYTES) {
    throw new HttpError(413, 'IMAGE_TOO_LARGE', 'That image is too large')
  }
  if (!signatureMatches(bytes, mimeType)) {
    throw new HttpError(400, 'INVALID_IMAGE', 'That image could not be read')
  }
  return { kind: input.kind, image: { bytes, mimeType, extension } }
}

/**
 * The stored object behind a URL, only when it is this client's own file.
 * photo_url can also hold an outside link or another folder's file (onboarding,
 * old uploads); those are never deleted here.
 */
export function ownedClientImagePath(url: unknown, clientId: string): string | null {
  if (typeof url !== 'string') return null
  try {
    const { pathname } = new URL(url)
    const at = pathname.indexOf(PUBLIC_MARKER)
    if (at === -1) return null
    const path = decodeURIComponent(pathname.slice(at + PUBLIC_MARKER.length))
    return path.startsWith(`client-images/${clientId}/`) && !path.includes('..') ? path : null
  } catch {
    return null
  }
}

/**
 * Store (or remove) the picture and point the client at it. The caller has
 * already authorized this client; workspaceId narrows it further when known.
 */
export async function applyClientImage(
  admin: SupabaseClient,
  change: ClientImageChange,
  clientId: string,
  workspaceId?: string,
): Promise<{ photo_url: string | null; company_logo_url: string | null }> {
  const column: ClientImageColumn = change.kind === 'photo' ? 'photo_url' : 'company_logo_url'
  let lookup = admin.from('clients').select('id,photo_url,company_logo_url').eq('id', clientId)
  if (workspaceId) lookup = lookup.eq('workspace_id', workspaceId)
  const { data: client, error: lookupError } = await lookup.maybeSingle()
  if (lookupError) throw new HttpError(503, 'IMAGE_SAVE_FAILED', 'That image could not be saved. Try again')
  if (!client) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client not found')

  const bucket = admin.storage.from(BUCKET)
  const discard = async (path: string | null) => {
    if (!path) return
    const { error } = await bucket.remove([path])
    // An orphaned file costs storage, not a broken page.
    if (error) console.error('[Client Images] Cleanup failed')
  }

  let path: string | null = null
  let url: string | null = null
  if (change.image) {
    path = `client-images/${clientId}/${change.kind}-${crypto.randomUUID()}.${change.image.extension}`
    const { error } = await bucket.upload(path, change.image.bytes, {
      cacheControl: '31536000',
      contentType: change.image.mimeType,
      upsert: false,
    })
    if (error) throw new HttpError(502, 'IMAGE_UPLOAD_FAILED', 'That image could not be uploaded. Try again')
    url = bucket.getPublicUrl(path).data.publicUrl
  }

  // Only over the value just read, so two saves at once cannot leave the
  // client pointing at a file the other one deleted.
  const previous = client[column] as string | null
  let update = admin.from('clients').update({ [column]: url }).eq('id', clientId)
  if (workspaceId) update = update.eq('workspace_id', workspaceId)
  update = previous === null ? update.is(column, null) : update.eq(column, previous)
  const { data: saved, error: saveError } = await update.select('photo_url,company_logo_url').maybeSingle()
  if (saveError || !saved) {
    await discard(path)
    if (saveError) throw new HttpError(503, 'IMAGE_SAVE_FAILED', 'That image could not be saved. Try again')
    throw new HttpError(409, 'IMAGE_CHANGED', 'That image was just changed somewhere else. Refresh and try again')
  }
  await discard(ownedClientImagePath(previous, clientId))
  return saved as { photo_url: string | null; company_logo_url: string | null }
}
