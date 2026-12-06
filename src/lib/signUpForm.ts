export type SignUpField = 'fullName' | 'workspaceName' | 'email'

export interface SignUpInput {
  fullName: string
  workspaceName: string
  email: string
}

export interface SignUpProblem {
  field: SignUpField
  message: string
}

/**
 * The first thing wrong with the form, and which field it belongs to, so the
 * page can mark and focus it. The password is set later, from the emailed
 * link, on the same form an invited owner uses.
 */
export function signUpProblem(input: SignUpInput): SignUpProblem | null {
  if (!input.fullName.trim()) return { field: 'fullName', message: 'Add your name.' }
  if (!input.workspaceName.trim()) {
    return { field: 'workspaceName', message: 'Add a name for your workspace, such as your agency name.' }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(input.email.trim())) {
    return { field: 'email', message: 'Add a valid email address.' }
  }
  return null
}
