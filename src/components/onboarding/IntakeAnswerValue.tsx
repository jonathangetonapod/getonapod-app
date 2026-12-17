import { ExternalLink } from 'lucide-react'
import { answerIsEmpty, displayAnswer } from '@/lib/intakeAnswers'
import type { OnboardingAsset, OnboardingQuestion } from '@/services/workspaceOnboarding'

interface Props {
  question: OnboardingQuestion
  answer: unknown
  assets: OnboardingAsset[]
  className?: string
}

const IntakeAnswerValue = ({ question, answer, assets, className }: Props) => {
  const unanswered = answerIsEmpty(answer, assets)
  return (
    <dd className={className ?? (unanswered ? 'mt-2 text-sm italic text-muted-foreground' : 'mt-2 whitespace-pre-wrap text-base leading-7 text-foreground')}>
      {assets.length > 0 ? (
        <ul className="space-y-1">
          {assets.map((asset) => (
            <li key={asset.id}>
              {asset.signed_url ? (
                <a className="inline-flex items-center gap-2 font-medium text-primary hover:underline" href={asset.signed_url} target="_blank" rel="noreferrer">
                  {asset.original_name}<ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <span className="text-muted-foreground">{asset.original_name} · preview unavailable</span>
              )}
            </li>
          ))}
        </ul>
      ) : displayAnswer(question, answer)}
    </dd>
  )
}

export default IntakeAnswerValue
