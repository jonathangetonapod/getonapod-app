import { useRef, useState } from 'react'
import { AlertTriangle, Check, Maximize2, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { BrandColorField } from '@/components/workspace/settings/BrandColorField'
import { ClientPreviewPanel } from '@/components/workspace/settings/preview/ClientPreviewPanel'
import type { PreviewBrand, PreviewDelivery } from '@/components/workspace/settings/preview/previewTypes'
import { SettingsSectionHeader } from '@/components/workspace/settings/SettingsSectionHeader'
import type { SettingsDraft } from '@/components/workspace/settings/useSettingsDraft'
import { darkenForWhiteText, MIN_TEXT_CONTRAST, normalizeHexColor, readableColor, whiteTextContrast } from '@/lib/brandColor'
import { notACredentialField } from '@/lib/formAutofill'
import { cn } from '@/lib/utils'
import { WORKSPACE_LOGO_MIME_TYPES } from '@/lib/workspaceLogo'

interface BrandingSectionProps {
  draft: SettingsDraft
  brand: PreviewBrand
  delivery: PreviewDelivery
  canManageLogo: boolean
  canManageClientBrand: boolean
  domainHref: string
  emailHref: string
  /** Extra top offset for the sticky preview, when a banner sits above. */
  stickyClassName?: string
}

/** Starting points. Choosing one changes the draft and nothing else. */
const BRAND_PRESETS = [
  { name: 'Original', primary: '#0D1B2A', accent: '#C7794F' },
  { name: 'Indigo', primary: '#201D49', accent: '#6652CF' },
  { name: 'Evergreen', primary: '#0B3735', accent: '#137B63' },
  { name: 'Berry', primary: '#41213B', accent: '#B43765' },
  { name: 'Ocean', primary: '#122F59', accent: '#2562C2' },
]

const COLOR_FIELDS = [
  { key: 'primary' as const, id: 'client_brand_primary_color', label: 'Primary color', caption: 'Headers and buttons on client pages.' },
  { key: 'accent' as const, id: 'client_brand_accent_color', label: 'Accent color', caption: 'Highlights, the current tab and the intake form.' },
]

/**
 * The brand clients see, edited beside a preview of it. Nothing here saves
 * as it is typed: every control changes the draft, and the review sends it.
 */
export const BrandingSection = ({
  draft, brand, delivery, canManageLogo, canManageClientBrand, domainHref, emailHref, stickyClassName = 'md:top-24',
}: BrandingSectionProps) => {
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const { values, setField, errors, saving } = draft
  const fieldsDisabled = !canManageClientBrand || saving
  const logoDisabled = !canManageLogo || saving
  const nameError = errors.agencyName

  // White text is what buttons and headers put on these colors wherever the
  // page cannot choose its ink, so a color too light for it says so here.
  const contrastProblems = COLOR_FIELDS.flatMap((field) => {
    const color = normalizeHexColor(values[field.key])
    if (!color || whiteTextContrast(color) >= MIN_TEXT_CONTRAST) return []
    return [{ ...field, color, ratio: whiteTextContrast(color), fix: darkenForWhiteText(color) }]
  })
  const activePreset = BRAND_PRESETS.find((preset) => (
    preset.primary === normalizeHexColor(values.primary) && preset.accent === normalizeHexColor(values.accent)
  ))

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title="Client branding"
        description="How your agency appears on client dashboards, onboarding and emails. Changes stay a draft until you review and save them."
        actions={(
          <Button type="button" variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
            <Maximize2 className="mr-2 h-4 w-4" aria-hidden="true" />Preview as a client
          </Button>
        )}
      />

      <div className="grid min-w-0 items-start gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Identity</CardTitle>
              <CardDescription>The name and logo at the top of every client page.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center gap-4">
                {/* On the primary color, which is what it sits on in the
                    client's header, so a dark logo on a dark brand shows up
                    here first. */}
                <span
                  data-testid="workspace-logo-on-primary"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl p-2 shadow-sm"
                  style={{ backgroundColor: brand.primary, color: readableColor(brand.primary) }}
                >
                  {brand.logoUrl
                    ? <img src={brand.logoUrl} alt={`${brand.name} logo`} className="max-h-full max-w-full object-contain" />
                    : <span className="text-base font-bold">{brand.initials}</span>}
                </span>
                <div className="min-w-0 space-y-2">
                  <p className="text-sm font-medium">Agency logo</p>
                  {/* A native input, not the styled one: Input's h-10 w-full
                      survive sr-only and stretch the page past the window. */}
                  <input
                    ref={logoInputRef}
                    id="workspace-logo"
                    aria-label="Workspace logo file"
                    type="file"
                    className="sr-only"
                    tabIndex={-1}
                    accept={WORKSPACE_LOGO_MIME_TYPES.join(',')}
                    disabled={logoDisabled}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0]
                      event.currentTarget.value = ''
                      if (file) draft.chooseLogo(file)
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button id="workspace-logo-button" type="button" size="sm" variant="outline" disabled={logoDisabled} onClick={() => logoInputRef.current?.click()}>
                      <Upload className="mr-2 h-4 w-4" aria-hidden="true" />{brand.logoUrl ? 'Replace logo' : 'Upload logo'}
                    </Button>
                    {brand.logoUrl && (
                      <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={logoDisabled} onClick={draft.removeLogo}>
                        <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Remove logo
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              {errors.logo
                ? <p role="alert" className="text-xs text-destructive">{errors.logo}</p>
                : (
                  <p className="text-xs leading-5 text-muted-foreground">
                    {canManageLogo ? 'PNG, JPEG or WebP up to 2 MB. Square works best, at least 256 by 256 pixels.' : 'Logo controls are not available for your role.'}
                  </p>
                )}

              <div className="space-y-1.5">
                <Label htmlFor="client-brand-name">Agency name</Label>
                <Input
                  id="client-brand-name"
                  {...notACredentialField}
                  value={values.agencyName}
                  maxLength={120}
                  disabled={fieldsDisabled}
                  onChange={(event) => setField('agencyName', event.target.value)}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? 'client-brand-name-error' : 'client-brand-name-hint'}
                />
                {nameError
                  ? <p id="client-brand-name-error" role="alert" className="text-xs text-destructive">{nameError}</p>
                  : <p id="client-brand-name-hint" className="text-xs leading-5 text-muted-foreground">Shown on client dashboards, the portal and the intake form.</p>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Colors</CardTitle>
              <CardDescription>Pick a color, type a hex code, or start from a preset.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
                {COLOR_FIELDS.map((field) => (
                  <BrandColorField
                    key={field.key}
                    id={field.id}
                    label={field.label}
                    caption={field.caption}
                    value={values[field.key]}
                    disabled={fieldsDisabled}
                    onChange={(value) => setField(field.key, value)}
                  />
                ))}
              </div>

              <div aria-live="polite" className="space-y-2 empty:hidden">
                {contrastProblems.map((problem) => (
                  <div key={problem.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <p className="min-w-0 flex-1 basis-48">
                      White text on the {problem.label.toLowerCase()} scores {problem.ratio.toFixed(1)}:1. Aim for {MIN_TEXT_CONTRAST}:1 so buttons stay readable.
                    </p>
                    {problem.fix && (
                      <Button type="button" size="sm" variant="outline" className="h-8 border-amber-400 bg-white text-amber-900 hover:bg-amber-100" disabled={fieldsDisabled} onClick={() => setField(problem.key, problem.fix)}>
                        Fix contrast · {problem.fix}
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium" id="brand-presets-label">Presets</p>
                <div role="group" aria-labelledby="brand-presets-label" className="flex flex-wrap gap-2">
                  {BRAND_PRESETS.map((preset) => {
                    const active = activePreset?.name === preset.name
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        aria-pressed={active}
                        disabled={fieldsDisabled}
                        onClick={() => {
                          setField('primary', preset.primary)
                          setField('accent', preset.accent)
                        }}
                        className={cn(
                          'flex min-h-9 items-center gap-2 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
                          active ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground',
                        )}
                      >
                        <span className="flex h-5 w-5 overflow-hidden rounded-full ring-1 ring-black/10" aria-hidden="true">
                          <span className="flex-1" style={{ backgroundColor: preset.primary }} />
                          <span className="flex-1" style={{ backgroundColor: preset.accent }} />
                        </span>
                        {preset.name}
                        {active && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              {!canManageClientBrand && (
                <p className="text-sm text-muted-foreground">Client-facing brand controls are not available for your role.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <ClientPreviewPanel
          brand={brand}
          delivery={delivery}
          defaultSurface="dashboard"
          fullOpen={previewOpen}
          onFullOpenChange={setPreviewOpen}
          domainHref={domainHref}
          emailHref={emailHref}
          className={cn('md:sticky', stickyClassName)}
        />
      </div>
    </div>
  )
}
