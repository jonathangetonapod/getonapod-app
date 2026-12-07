/** "Jane Doe", "headshot" -> "jane-doe-headshot.jpg". */
export function imageFileName(name: string, suffix: string, url: string): string {
  const extension = /\.(jpe?g|png|webp|gif|avif)$/iu.exec(new URL(url).pathname)?.[0].toLowerCase() ?? ''
  const base = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/gu, '') || 'client'
  return `${base}-${suffix}${extension}`
}

/**
 * Browsers ignore the download attribute across origins, so ask Supabase
 * storage to send the file as an attachment. Any other host just opens.
 */
export function imageDownloadUrl(url: string, fileName: string): string {
  const parsed = new URL(url)
  if (!parsed.pathname.startsWith('/storage/v1/object/')) return url
  parsed.searchParams.set('download', fileName)
  return parsed.toString()
}
