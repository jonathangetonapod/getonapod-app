import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'

export interface WorkspaceSignupInput {
  fullName: string
  workspaceName: string
  email: string
}

const SIGNUP_FAILED = 'Your workspace could not be created. Please try again.'

/**
 * Start a sign-up: creates the workspace and emails a link to the address.
 *
 * No password is collected here. The person sets one after opening the link,
 * which is what proves they own the address; until then the account cannot be
 * signed into. Calling this again for the same address sends the link again.
 */
export async function signUpWorkspace(input: WorkspaceSignupInput): Promise<void> {
  const { data, error } = await supabase.functions.invoke('workspace-self-signup', {
    body: {
      fullName: input.fullName.trim(),
      workspaceName: input.workspaceName.trim(),
      email: input.email.trim().toLowerCase(),
    },
  })

  if (error) {
    // No Response means the request never reached the function; its SDK
    // wording is meant for a developer, not the person at the form.
    const context = (error as { context?: unknown }).context
    if (!(context instanceof Response)) throw new Error(SIGNUP_FAILED)
    throw await toFunctionError(error, SIGNUP_FAILED)
  }
  if (!data || data.email_sent !== true) throw new Error(SIGNUP_FAILED)
}
