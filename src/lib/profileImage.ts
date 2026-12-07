/*
 * Pictures are shrunk in the browser before upload, so a phone photo of any
 * size works and the server only ever takes small files. The byte cap mirrors
 * CLIENT_IMAGE_MAX_BYTES in supabase/functions/_shared/clientImages.ts.
 */
export type ProfileImageKind = 'photo' | 'logo'

export interface ProfileImageUpload {
  kind: ProfileImageKind
  mime_type: string
  image_base64: string
}

export interface ProfileImageRemoval {
  kind: ProfileImageKind
  remove: true
}

export type ProfileImageChange = ProfileImageUpload | ProfileImageRemoval

const MAX_BYTES = 280 * 1024
const MAX_SOURCE_BYTES = 25 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const SIZES = [512, 384, 256]
export const PROFILE_IMAGE_ACCEPT = 'image/*'

const loadImage = (file: File): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
  image.onerror = () => {
    URL.revokeObjectURL(url)
    reject(new Error('That image could not be read. Try a PNG, JPEG, or WebP file.'))
  }
  image.src = url
})

const draw = (image: HTMLImageElement, kind: ProfileImageKind, size: number): HTMLCanvasElement => {
  // An SVG with no dimensions reports zero.
  const width = image.naturalWidth || size
  const height = image.naturalHeight || size
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not prepare the image.')
  if (kind === 'photo') {
    // A centred square, on white so a see-through PNG does not turn black.
    const side = Math.min(width, height)
    canvas.width = canvas.height = size
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size, size)
    context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size)
  } else {
    // The whole logo, uncropped and still transparent.
    const scale = Math.min(size / Math.max(width, height), 1)
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
  }
  return canvas
}

const encode = (canvas: HTMLCanvasElement, type: string): Promise<Blob | null> => (
  new Promise((resolve) => canvas.toBlob(resolve, type, 0.88))
)

const blobBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 32_768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768))
  }
  return btoa(binary)
}

/** Shrink a chosen file to something the server accepts. */
export async function prepareProfileImage(file: File, kind: ProfileImageKind): Promise<ProfileImageUpload> {
  if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('Choose an image of 25 MB or less.')
  const image = await loadImage(file)
  const types = kind === 'photo' ? ['image/jpeg'] : ['image/png', 'image/webp']
  for (const size of SIZES) {
    const canvas = draw(image, kind, size)
    for (const type of types) {
      const blob = await encode(canvas, type)
      // A browser that cannot write a type answers with PNG, so read blob.type.
      if (blob && blob.size <= MAX_BYTES && ALLOWED_TYPES.includes(blob.type)) {
        return { kind, mime_type: blob.type, image_base64: await blobBase64(blob) }
      }
    }
  }
  throw new Error('That image could not be made small enough. Try a simpler one.')
}
