import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { normalizeHexColor } from '@/lib/brandColor'
import { notACredentialField } from '@/lib/formAutofill'

interface BrandColorFieldProps {
  id: string
  label: string
  /** What this color does on a client page. */
  caption: string
  /** What the person typed, which may not be a color yet. */
  value: string
  disabled: boolean
  onChange: (value: string) => void
}

/**
 * A color, picked from the swatch or typed. Accepts what people paste (with
 * or without the #, three digits or six) and shows it back in the stored
 * form once the field loses focus. Half a color is normal while typing one;
 * it is wrong only once the person moves on.
 */
export const BrandColorField = ({ id, label, caption, value, disabled, onChange }: BrandColorFieldProps) => {
  const [editing, setEditing] = useState(false)
  const normalized = normalizeHexColor(value)
  const invalid = !normalized && !editing
  const errorId = `${id}-error`
  const captionId = `${id}-caption`

  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex min-w-0 items-center gap-2">
        {/* The swatch is the picker: a native color input, so it opens the
            system's own and works from the keyboard. */}
        <input
          type="color"
          aria-label={`${label} picker`}
          value={normalized ?? '#0D1B2A'}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-background p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&::-moz-color-swatch]:rounded-md [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0"
        />
        <Input
          id={id}
          {...notACredentialField}
          value={value}
          maxLength={7}
          spellCheck={false}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setEditing(true)}
          onBlur={() => {
            setEditing(false)
            if (normalized && normalized !== value) onChange(normalized)
          }}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? errorId : captionId}
          className="min-w-0 flex-1 font-mono uppercase"
        />
      </div>
      {invalid
        ? <p id={errorId} role="alert" className="text-xs text-destructive">Enter a hex color, like #2B4C7E.</p>
        : <p id={captionId} className="text-xs leading-5 text-muted-foreground">{caption}</p>}
    </div>
  )
}
