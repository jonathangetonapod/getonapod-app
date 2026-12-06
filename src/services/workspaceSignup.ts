import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'

export interface WorkspaceSignupInput {
  fullName: string
  workspaceName: string
  email: string
  password: string
}

export interface WorkspaceSignupResult {
  workspaceId: string
}

const SIGNUP_FAILED = 'Your account could not be created. Please try again.'

/**
 * Create an account and its workspace in one step.
 *
 * The caller has no session yet, so this goes through the public
 * workspace-self-signup function. The workspace it creates is locked until the
 * first Stripe payment; the caller signs in with the same password afterwards
 * and is sent to checkout.
 */
export async function signUpWorkspace(input: WorkspaceSignupInput): Promise<WorkspaceSignupResult> {
  const { data, error } = await supabase.functions.invoke('workspace-self-signup', {
    body: {
      fullName: input.fullName.trim(),
      workspaceName: input.workspaceName.trim(),
      email: input.email.trim().toLowerCase(),
      // Never trimmed: spaces are legal password characters.
      password: input.password,
    },
  })

  if (error) {
    // No Response means the request never reached the function; its SDK
    // wording is meant for a developer, not the person at the form.
    const context = (error as { context?: unknown }).context
    if (!(context instanceof Response)) throw new Error(SIGNUP_FAILED)
    throw await toFunctionError(error, SIGNUP_FAILED)
  }
  if (!data || typeof data.workspace_id !== 'string') throw new Error(SIGNUP_FAILED)
  return { workspaceId: data.workspace_id }
}
