import { useCallback, useEffect } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { SETTINGS_HASH_SECTIONS, type SettingsSectionId } from '@/components/workspace/settings/settingsSections'

export type { SettingsSectionId }

export const SETTINGS_SECTION_PARAM = 'section'

// What can take the cursor when a link names it.
const FOCUSABLE = 'input, textarea, select, button, [tabindex]'

/**
 * Which settings section is on screen. It lives in ?section= so a link, a
 * refresh and the back button all land on the same one.
 */
export function useSettingsSection(available: SettingsSectionId[], ready: boolean) {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const requested = searchParams.get(SETTINGS_SECTION_PARAM) as SettingsSectionId | null
  const hash = decodeURIComponent(location.hash.slice(1))
  const fromHash = hash ? SETTINGS_HASH_SECTIONS[hash] : undefined
  // A field named in the hash wins over ?section=: sections have been split
  // since some links were written, so ?section=branding#own-domain still
  // reaches the domain where it lives now.
  const candidate = fromHash ?? requested ?? null
  const active: SettingsSectionId | null = candidate && available.includes(candidate) ? candidate : available[0] ?? null

  // A field named in the hash gets the cursor once its section has drawn.
  // Some fields arrive late (a card still loading, a group that opens for
  // the link), and a dialog that just closed hands focus back to the page,
  // so the field is looked for again for a moment before giving up.
  useEffect(() => {
    if (!ready || !hash) return
    let tries = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const land = () => {
      const element = document.getElementById(hash)
      if (!element) {
        if (tries++ < 30) timer = setTimeout(land, 100)
        return
      }
      const isField = element.matches(FOCUSABLE)
      element.scrollIntoView?.({ block: isField ? 'center' : 'start' })
      if (!isField) return
      ;(element as HTMLElement).focus({ preventScroll: true })
      if (document.activeElement !== element && tries++ < 30) timer = setTimeout(land, 100)
    }
    land()
    return () => clearTimeout(timer)
  }, [ready, hash, location.key, active])

  const hrefFor = useCallback((id: SettingsSectionId, fieldId?: string) => {
    const next = new URLSearchParams(searchParams)
    next.set(SETTINGS_SECTION_PARAM, id)
    return `${location.pathname}?${next.toString()}${fieldId ? `#${fieldId}` : ''}`
  }, [location.pathname, searchParams])

  const select = useCallback((id: SettingsSectionId, fieldId?: string) => navigate(hrefFor(id, fieldId)), [hrefFor, navigate])

  return { active, hrefFor, select }
}
