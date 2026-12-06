import { beforeEach, describe, expect, it, vi } from 'vitest'

import { signUpWorkspace } from './workspaceSignup'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)

describe('signUpWorkspace', () => {
  beforeEach(() => {
    invoke.mockReset()
  })

  it('sends the four fields, normalizing everything except the password', async () => {
    invoke.mockResolvedValue({ data: { success: true, workspace_id: 'ws-1' }, error: null } as never)

    const result = await signUpWorkspace({
      fullName: '  Dana Reyes ',
      workspaceName: ' Reyes PR  ',
      email: '  Dana@Example.COM ',
      password: ' Secret-Pass-123 ',
    })

    expect(result).toEqual({ workspaceId: 'ws-1' })
    expect(invoke).toHaveBeenCalledWith('workspace-self-signup', {
      body: {
        fullName: 'Dana Reyes',
        workspaceName: 'Reyes PR',
        email: 'dana@example.com',
        password: ' Secret-Pass-123 ',
      },
    })
  })

  it('surfaces the server reason and code when the function refuses', async () => {
    const response = new Response(JSON.stringify({ code: 'ACCOUNT_EXISTS', error: 'An account with this email already exists.' }), {
      status: 409,
      headers: { 'Content-Type': 'application/json' },
    })
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: response }) } as never)

    await expect(signUpWorkspace({ fullName: 'A', workspaceName: 'B', email: 'a@b.co', password: 'x' }))
      .rejects.toMatchObject({ code: 'ACCOUNT_EXISTS', message: 'An account with this email already exists.' })
  })

  it('gives a plain message when the request never reached the function', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('Failed to send a request to the Edge Function') } as never)

    await expect(signUpWorkspace({ fullName: 'A', workspaceName: 'B', email: 'a@b.co', password: 'x' }))
      .rejects.toThrow('Your account could not be created. Please try again.')
  })

  it('refuses a success response with no workspace', async () => {
    invoke.mockResolvedValue({ data: { success: true }, error: null } as never)

    await expect(signUpWorkspace({ fullName: 'A', workspaceName: 'B', email: 'a@b.co', password: 'x' }))
      .rejects.toThrow('Your account could not be created. Please try again.')
  })
})
