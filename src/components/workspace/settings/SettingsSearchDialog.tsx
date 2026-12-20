import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  SETTINGS_SEARCH_ENTRIES,
  SETTINGS_SECTION_BY_ID,
  SETTINGS_SECTIONS,
  type SettingsSectionId,
} from '@/components/workspace/settings/settingsSections'

interface SettingsSearchDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Only these are searched, so a result never names a section the viewer cannot open. */
  available: SettingsSectionId[]
  onSelect: (section: SettingsSectionId, fieldId?: string) => void
}

/**
 * Finds a setting by its name or by what people call it (DNS, Gmail, logo, a
 * model step), then opens its section with the field in view.
 */
export const SettingsSearchDialog = ({ open, onOpenChange, available, onSelect }: SettingsSearchDialogProps) => {
  const sections = SETTINGS_SECTIONS.filter((section) => available.includes(section.id))
  const fields = SETTINGS_SEARCH_ENTRIES.filter((entry) => available.includes(entry.section))
  const choose = (section: SettingsSectionId, fieldId?: string) => {
    onOpenChange(false)
    onSelect(section, fieldId)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search settings</DialogTitle>
        <DialogDescription className="sr-only">Type to find a setting, then press Enter to open it.</DialogDescription>
        <Command>
          <CommandInput placeholder="Try logo, Gmail, DNS or a model step" aria-label="Search settings" />
          <CommandList className="max-h-[min(24rem,60vh)]">
            <CommandEmpty>No settings found. Try “logo”, “sender” or “DNS”.</CommandEmpty>
            <CommandGroup heading="Sections">
              {sections.map((section) => {
                const Icon = section.icon
                return (
                  <CommandItem
                    key={section.id}
                    value={`${section.label} ${section.group}`}
                    onSelect={() => choose(section.id)}
                    className="min-h-11 gap-3"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{section.label}</span>
                    <span className="text-xs text-muted-foreground">{section.group}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
            <CommandGroup heading="Settings">
              {fields.map((entry) => {
                const section = SETTINGS_SECTION_BY_ID[entry.section]
                const Icon = section.icon
                return (
                  <CommandItem
                    key={`${entry.section}-${entry.label}`}
                    value={`${entry.label} ${section.label}`}
                    keywords={[entry.keywords]}
                    onSelect={() => choose(entry.section, entry.fieldId)}
                    className="min-h-11 gap-3"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{entry.label}</span>
                    <span className="text-xs text-muted-foreground">{section.label}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
