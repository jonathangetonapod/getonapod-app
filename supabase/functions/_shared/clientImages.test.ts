import { deepStrictEqual as assertEquals, throws as assertThrows } from 'node:assert/strict'
import { CLIENT_IMAGE_MAX_BYTES, ownedClientImagePath, parseClientImage } from './clientImages.ts'

const ID = '11111111-1111-4111-8111-111111111111'
const base64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes))
const PNG = base64([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])

Deno.test('a picture whose bytes match its type is accepted', () => {
  const change = parseClientImage({ kind: 'logo', mime_type: 'image/png', image_base64: PNG })
  assertEquals(change.kind, 'logo')
  assertEquals(change.image?.extension, 'png')
})

Deno.test('a removal carries no image', () => {
  assertEquals(parseClientImage({ kind: 'photo', remove: true }), { kind: 'photo', image: null })
})

Deno.test('wrong kinds, types, contents and sizes are refused', () => {
  for (const bad of [
    null,
    { kind: 'banner', remove: true },
    { kind: 'photo' },
    { kind: 'photo', mime_type: 'image/svg+xml', image_base64: PNG },
    { kind: 'photo', mime_type: 'image/jpeg', image_base64: PNG },
    { kind: 'photo', mime_type: 'image/png', image_base64: '%%%' },
    { kind: 'photo', mime_type: 'image/png', image_base64: 'A'.repeat(CLIENT_IMAGE_MAX_BYTES * 2) },
    { kind: 'photo', mime_type: 'image/png', image_base64: PNG, client_id: ID },
  ]) assertThrows(() => parseClientImage(bad))
})

Deno.test('only the client’s own uploads are ever deleted', () => {
  const base = 'https://x.supabase.co/storage/v1/object/public/client-assets/'
  assertEquals(ownedClientImagePath(`${base}client-images/${ID}/photo-a.jpg`, ID), `client-images/${ID}/photo-a.jpg`)
  assertEquals(ownedClientImagePath(`${base}client-images/22222222-2222-4222-8222-222222222222/photo-a.jpg`, ID), null)
  assertEquals(ownedClientImagePath('https://example.com/me.jpg', ID), null)
  assertEquals(ownedClientImagePath(null, ID), null)
})
