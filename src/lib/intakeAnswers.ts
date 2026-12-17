import type { OnboardingAsset, OnboardingQuestion } from '@/services/workspaceOnboarding'

/*
 * How a staff screen shows one intake answer: option ids become their
 * labels, yes/no reads as words, and uploads list every file the question
 * holds. Shared by the review dialog and the client intake view so the two
 * never render the same submission differently.
 */

export function emptyAnswer(answer: unknown): boolean {
  return answer === undefined
    || answer === null
    || answer === ''
    || (Array.isArray(answer) && answer.length === 0)
}

export function displayAnswer(question: OnboardingQuestion, answer: unknown): string {
  if (emptyAnswer(answer)) return 'Not answered'
  if (question.type === 'yes_no') return answer === true ? 'Yes' : 'No'
  if (question.type === 'single_select' && typeof answer === 'string') {
    return question.options?.find((option) => option.id === answer)?.label ?? answer
  }
  if (question.type === 'multi_select' && Array.isArray(answer)) {
    return answer.map((entry) => question.options?.find((option) => option.id === entry)?.label ?? String(entry)).join(', ')
  }
  if (question.type === 'image_upload' || question.type === 'document_upload') return 'Uploaded file'
  return String(answer)
}

/**
 * A question can hold more than one file (earlier uploads survive a
 * replacement until purge), so every file is grouped under its question.
 */
export function assetsByQuestion(assets: OnboardingAsset[] | undefined): Map<string, OnboardingAsset[]> {
  const result = new Map<string, OnboardingAsset[]>()
  for (const asset of assets ?? []) {
    result.set(asset.question_id, [...(result.get(asset.question_id) ?? []), asset])
  }
  return result
}

export function answerIsEmpty(answer: unknown, assets: OnboardingAsset[]): boolean {
  return emptyAnswer(answer) && assets.length === 0
}
