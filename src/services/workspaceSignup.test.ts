import { beforeEach, describe, expect, it, vi } from 'vitest'

import { signUpWorkspace } from './workspaceSignup'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)
const input = { fullName: 'A', workspaceName: 'B', email: 'a@b.co' }

describe('signUpWorkspace', () => {
  beforeEach(() => {
    invoke.mockReset()
  })

  it('sends the three fields, normalized, and never a password', async () => {
    invoke.mockResolvedValue({ data: { success: true, email_sent: true }, error: null } as never)

    await expect(signUpWorkspace({
      fullName: '  Dana Reyes ',
      workspaceName: ' Reyes PR  ',
      email: '  Dana@Example.COM ',
    })).resolves.toBeUndefined()

    expect(invoke).toHaveBeenCalledWith('workspace-self-signup', {
      body: {
        fullName: 'Dana Reyes',
        workspaceName: 'Reyes PR',
        email: 'dana@example.com',
      },
    })
  })

  it('surfaces the server reason and code when the function refuses', async () => {
    const response = new Response(JSON.stringify({ code: 'ACCOUNT_EXISTS', error: 'An account with this email already exists.' }), {
      status: 409,
      headers: { 'Content-Type': 'application/json' },
    })
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: response }) } as never)

    await expect(signUpWorkspace(input))
      .rejects.toMatchObject({ code: 'ACCOUNT_EXISTS', message: 'An account with this email already exists.' })
  })

  it('gives a plain message when the request never reached the function', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('Failed to send a request to the Edge Function') } as never)

    await expect(signUpWorkspace(input)).rejects.toThrow('Your workspace could not be created. Please try again.')
  })

  it('refuses a success response that does not say the link was sent', async () => {
    invoke.mockResolvedValue({ data: { success: true }, error: null } as never)

    await expect(signUpWorkspace(input)).rejects.toThrow('Your workspace could not be created. Please try again.')
  })
})
