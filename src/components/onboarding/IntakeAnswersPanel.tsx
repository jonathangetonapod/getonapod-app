import { useMemo, type ReactNode, type RefObject } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'
import IntakeAnswerValue from '@/components/onboarding/IntakeAnswerValue'
import { answerIsEmpty, assetsByQuestion } from '@/lib/intakeAnswers'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import type { OnboardingInstanceDetail } from '@/services/workspaceOnboarding'

interface Props {
  /** True for a submitted or approved intake: show the answers, not progress. */
  showingSubmission: boolean
  detail: OnboardingInstanceDetail | null
  loading: boolean
  error: string | null
  onRetry: () => void
  completed: number
  started: boolean
  openSections: Set<string>
  onOpenSectionsChange: (next: Set<string>) => void
  headingRef: RefObject<HTMLHeadingElement>
  /** Shown after the last answer: the approval action, for instance. */
  footer?: ReactNode
  /** Opens the existing reviewer, which shows the client's current draft. */
  onOpenDraft?: () => void
}

/*
 * The answers come from the intake's own detail: its definition is the
 * template version it was sent with, so a later edit to the template never
 * relabels or reorders an earlier submission.
 */
const IntakeAnswersPanel = ({
  showingSubmission,
  detail,
  loading,
  error,
  onRetry,
  completed,
  started,
  openSections,
  onOpenSectionsChange,
  headingRef,
  footer,
  onOpenDraft,
}: Props) => {
  const assets = useMemo(() => assetsByQuestion(detail?.assets), [detail?.assets])
  const sections = detail?.definition.sections ?? []
  const allOpen = sections.length > 0 && sections.every((section) => openSections.has(section.id))
  const title = showingSubmission ? 'Submitted answers' : 'Section progress'

  const toggle = (sectionId: string, open: boolean) => {
    const next = new Set(openSections)
    if (open) next.add(sectionId)
    else next.delete(sectionId)
    onOpenSectionsChange(next)
  }

  return (
    <Card>
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="intake-answers-heading" ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            {title}
          </h2>
          {showingSubmission && sections.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-primary"
              onClick={() => onOpenSectionsChange(allOpen ? new Set() : new Set(sections.map((section) => section.id)))}
            >
              {allOpen ? 'Collapse all' : 'Expand all'}
            </Button>
          )}
        </div>
        {detail && (
          <p className="mt-1 text-sm text-muted-foreground">
            {detail.template_name} v{detail.template_version}
            {showingSubmission ? ' · shown exactly as submitted' : ' · the client has not submitted yet'}
          </p>
        )}

        {error ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm" role="alert">
            <span>{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={onRetry}><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Try again</Button>
          </div>
        ) : loading || !detail ? (
          <div className="mt-4 space-y-3" aria-label="Loading answers">{[0, 1, 2].map((row) => <Skeleton key={row} className="h-11 w-full" />)}</div>
        ) : showingSubmission ? (
          <div className="mt-3 divide-y border-t">
            {sections.map((section) => {
              const open = openSections.has(section.id)
              return (
                <Collapsible key={section.id} open={open} onOpenChange={(next) => toggle(section.id, next)}>
                  <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 py-3.5 text-left text-[0.95rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span>{section.title}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-primary transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <dl className="space-y-4 pb-5">
                      {section.questions.map((question) => (
                        <div key={question.id}>
                          <dt className="text-sm font-semibold text-foreground">{question.label}</dt>
                          <IntakeAnswerValue
                            question={question}
                            answer={detail.answers[question.id]}
                            assets={assets.get(question.id) ?? []}
                          />
                        </div>
                      ))}
                      {section.questions.length === 0 && <p className="text-sm text-muted-foreground">This section has no questions.</p>}
                    </dl>
                  </CollapsibleContent>
                </Collapsible>
              )
            })}
          </div>
        ) : (
          <>
            <ol className="mt-3 divide-y border-t">
              {sections.map((section, index) => {
                const answered = section.questions.filter((question) => !answerIsEmpty(detail.answers[question.id], assets.get(question.id) ?? [])).length
                const state = index < completed ? 'Complete' : index === completed && started ? 'In progress' : 'Not started'
                return (
                  <li key={section.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="font-medium">{section.title}</span>
                    <span className="shrink-0 text-right text-sm text-muted-foreground">
                      {state}
                      {section.questions.length > 0 && answered > 0 && <span className="block text-xs">{answered} of {section.questions.length} answered</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
            {onOpenDraft && started && (
              <Button type="button" variant="link" className="mt-2 h-auto px-0" onClick={onOpenDraft}>View their current draft</Button>
            )}
          </>
        )}
        {footer}
      </CardContent>
    </Card>
  )
}

export default IntakeAnswersPanel
