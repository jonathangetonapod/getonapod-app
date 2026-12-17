import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock3, Link2 } from 'lucide-react'
import type { IntakeStatus } from '@/lib/intakeStatus'

/** Icon and colour for each intake status, shared by the queue and the client view. */
export const intakeStatusMeta: Record<IntakeStatus, { icon: typeof Clock3; tone: string; pill: string }> = {
  chasing: { icon: AlertTriangle, tone: 'text-amber-600', pill: 'border-amber-200 bg-amber-50 text-amber-800' },
  in_progress: { icon: Clock3, tone: 'text-violet-500', pill: 'border-violet-200 bg-violet-50 text-violet-700' },
  review: { icon: ClipboardCheck, tone: 'text-amber-500', pill: 'border-amber-200 bg-amber-50 text-amber-800' },
  approved: { icon: CheckCircle2, tone: 'text-emerald-500', pill: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  expired: { icon: Link2, tone: 'text-muted-foreground', pill: 'border-slate-200 bg-slate-50 text-slate-600' },
}
