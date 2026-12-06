const TEMPORARY_PASSWORD_PREFIX = 'Tmp-'

export type SignUpField = 'fullName' | 'workspaceName' | 'email' | 'password'

export interface SignUpInput {
  fullName: string
  workspaceName: string
  email: string
  password: string
}

export interface SignUpProblem {
  field: SignUpField
  message: string
}

/**
 * The first thing wrong with the form, and which field it belongs to, so the
 * page can mark and focus it. The password rule is the same as the other
 * password forms and the server.
 */
export function signUpProblem(input: SignUpInput): SignUpProblem | null {
  if (!input.fullName.trim()) return { field: 'fullName', message: 'Add your name.' }
  if (!input.workspaceName.trim()) {
    return { field: 'workspaceName', message: 'Add a name for your workspace, such as your agency name.' }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(input.email.trim())) {
    return { field: 'email', message: 'Add a valid email address.' }
  }
  const password = input.password
  if (password.length < 12) return { field: 'password', message: 'Passwords need at least 12 characters.' }
  if (new TextEncoder().encode(password).length > 72) {
    return { field: 'password', message: 'Passwords can be at most 72 characters.' }
  }
  if (password.startsWith(TEMPORARY_PASSWORD_PREFIX)) {
    return { field: 'password', message: 'Choose a password that does not start with Tmp-.' }
  }
  if (!/[a-z]/u.test(password) || !/[A-Z]/u.test(password) || !/[0-9]/u.test(password) || !/[^a-zA-Z0-9]/u.test(password)) {
    return { field: 'password', message: 'Include a capital letter, a lowercase letter, a number and a symbol.' }
  }
  return null
}
