import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  deleteClient,
  getClients,
  removeClientPhoto,
  getWorkspaceClientDetail,
  getWorkspaceClientSdrContext,
  getWorkspaceResearchContext,
  sendWorkspaceClientPortalInvite,
  setWorkspaceClientPassword,
  updateWorkspaceClientProfile,
  updateWorkspaceClientSdrProfile,
} from '@/services/clients'

const { from, invoke, storageFrom } = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn(), storageFrom: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from,
    functions: { invoke },
    storage: { from: storageFrom },
  },
}))

const emptySdrProfile = {
  positioning: '',
  topics_and_angles: '',
  listener_takeaways: '',
  proof_points: '',
  ideal_opportunities: '',
  booking_details: '',
}
const emptySdrReadiness = {
  ready: false,
  completed_fields: 0,
  total_fields: 6,
  missing_fields: ['positioning', 'topics_and_angles', 'listener_takeaways', 'proof_points', 'ideal_opportunities', 'booking_details'],
  missing_core_fields: ['positioning', 'topics_and_angles', 'listener_takeaways', 'booking_details'],
}

describe('getClients', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('applies the selected workspace before returning active research clients', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const terminalQuery = Promise.resolve({ data: [], error: null, count: 0 })
    const builder = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
    }
    builder.select.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.order.mockReturnValue(terminalQuery)
    from.mockReturnValue(builder)

    await expect(getClients({ workspaceId, status: 'active' })).resolves.toEqual({
      clients: [],
      total: 0,
    })
    expect(from).toHaveBeenCalledWith('clients')
    expect(builder.eq).toHaveBeenNthCalledWith(1, 'status', 'active')
    expect(builder.eq).toHaveBeenNthCalledWith(2, 'workspace_id', workspaceId)
  })

  it('fails closed if a workspace-scoped response contains another workspace', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const terminalQuery = Promise.resolve({
      data: [{ id: 'client-1', workspace_id: '22222222-2222-4222-8222-222222222222' }],
      error: null,
      count: 1,
    })
    const builder = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
    }
    builder.select.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.order.mockReturnValue(terminalQuery)
    from.mockReturnValue(builder)

    await expect(getClients({ workspaceId, status: 'active' })).rejects.toThrow(
      'The selected workspace response did not match the client scope.',
    )
  })
})

describe('getClients search', () => {
  beforeEach(() => vi.clearAllMocks())

  // A comma or parenthesis in the box used to be read as PostgREST filter
  // syntax and the whole request came back 400.
  it('quotes the search term so filter punctuation is matched, not parsed', async () => {
    const terminalQuery = Promise.resolve({ data: [], error: null, count: 0 })
    const builder = { select: vi.fn(), eq: vi.fn(), or: vi.fn(), order: vi.fn() }
    builder.select.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.or.mockReturnValue(builder)
    builder.order.mockReturnValue(terminalQuery)
    from.mockReturnValue(builder)

    await getClients({ search: 'Acme, Inc. (west) "quoted" back\\slash' })

    expect(builder.or).toHaveBeenCalledWith(
      'name.ilike."%Acme, Inc. (west) \\"quoted\\" back\\\\slash%",email.ilike."%Acme, Inc. (west) \\"quoted\\" back\\\\slash%"',
    )
  })
})

describe('deleteClient', () => {
  beforeEach(() => vi.clearAllMocks())

  const deleteBuilder = (result: { data: unknown; error: unknown }) => {
    const builder = { delete: vi.fn(), eq: vi.fn(), select: vi.fn() }
    builder.delete.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.select.mockReturnValue(Promise.resolve(result))
    from.mockReturnValue(builder)
    return builder
  }

  it('resolves when a row was actually deleted', async () => {
    const builder = deleteBuilder({ data: [{ id: 'client-1' }], error: null })
    await expect(deleteClient('client-1')).resolves.toBeUndefined()
    expect(builder.select).toHaveBeenCalledWith('id')
  })

  // RLS hides rows rather than refusing, so zero rows is the only signal.
  it('throws when nothing was deleted instead of reporting success', async () => {
    deleteBuilder({ data: [], error: null })
    await expect(deleteClient('client-1')).rejects.toThrow(/not found|permission/)
  })
})

describe('removeClientPhoto', () => {
  beforeEach(() => vi.clearAllMocks())

  const clientId = 'client-1'
  const photoUrl = `https://example.supabase.co/storage/v1/object/public/client-assets/client-photos/${clientId}-photo.png`

  const updateBuilder = (result: { data: unknown; error: unknown }) => {
    const builder = { update: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn() }
    builder.update.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.select.mockReturnValue(builder)
    builder.single.mockReturnValue(Promise.resolve(result))
    from.mockReturnValue(builder)
    return builder
  }

  it('clears the column before removing the object', async () => {
    const order: string[] = []
    const builder = updateBuilder({ data: { id: clientId, photo_url: null }, error: null })
    builder.single.mockImplementation(async () => {
      order.push('update')
      return { data: { id: clientId, photo_url: null }, error: null }
    })
    const remove = vi.fn(async () => {
      order.push('remove')
      return { error: null }
    })
    storageFrom.mockReturnValue({ remove })

    await expect(removeClientPhoto(clientId, photoUrl)).resolves.toEqual({ id: clientId, photo_url: null })
    expect(order).toEqual(['update', 'remove'])
    expect(remove).toHaveBeenCalledWith([`client-photos/${clientId}-photo.png`])
  })

  // If the row cannot be updated the object must stay, or the client shows a broken image.
  it('leaves the object alone when the row update fails', async () => {
    updateBuilder({ data: null, error: { message: 'denied' } })
    const remove = vi.fn()
    storageFrom.mockReturnValue({ remove })

    await expect(removeClientPhoto(clientId, photoUrl)).rejects.toThrow('Failed to clear client photo URL: denied')
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('getWorkspaceResearchContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads one client through the workspace-bound function contract', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    const context = {
      workspace: {
        id: workspaceId,
        name: 'Agency',
        slug: 'agency',
        status: 'active',
        is_default: false,
        logo_path: null,
        logo_updated_at: null,
      },
      client: {
        id: clientId,
        workspace_id: workspaceId,
        name: 'Client',
        email: 'client@example.com',
        website: null,
        status: 'active',
        bio: 'Approved client profile',
        photo_url: null,
        updated_at: '2026-07-23T00:00:00.000Z',
      },
      existing_podcast_ids: ['podcast-one', 'podcast-two'],
    }
    invoke.mockResolvedValue({ data: context, error: null })

    await expect(getWorkspaceResearchContext(workspaceId.toUpperCase(), clientId.toUpperCase())).resolves.toEqual(context)
    expect(invoke).toHaveBeenCalledWith('workspace-clients', {
      body: {
        action: 'research-get',
        workspace_id: workspaceId,
        client_id: clientId,
      },
    })
  })

  it('keeps older research responses usable with an empty history', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        workspace: { id: workspaceId },
        client: { id: clientId, workspace_id: workspaceId, status: 'active' },
      },
      error: null,
    })

    await expect(getWorkspaceResearchContext(workspaceId, clientId)).resolves.toMatchObject({
      existing_podcast_ids: [],
    })
  })

  it('rejects malformed client podcast history instead of weakening dedupe', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        workspace: { id: workspaceId },
        client: { id: clientId, workspace_id: workspaceId, status: 'active' },
        existing_podcast_ids: ['valid-id', ''],
      },
      error: null,
    })

    await expect(getWorkspaceResearchContext(workspaceId, clientId)).rejects.toThrow(
      'The podcast research history response was invalid.',
    )
  })

  it('rejects a client response from another workspace', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        workspace: { id: workspaceId },
        client: {
          id: clientId,
          workspace_id: '33333333-3333-4333-8333-333333333333',
          status: 'active',
        },
      },
      error: null,
    })

    await expect(getWorkspaceResearchContext(workspaceId, clientId)).rejects.toThrow(
      'The podcast research context did not match the workspace client address.',
    )
  })
})

describe('getWorkspaceClientDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads the legacy client command-center data through a workspace-bound contract', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    const detail = {
      workspace: {
        id: workspaceId,
        name: 'Agency',
        slug: 'agency',
        status: 'active',
        is_default: false,
        logo_path: null,
        logo_updated_at: null,
      },
      viewer_role: 'owner',
      can_manage: true,
      client: {
        id: clientId,
        workspace_id: workspaceId,
        name: 'Client',
        bookings: undefined,
        dashboard_slug: 'client-dashboard',
        dashboard_enabled: true,
        ai_sdr_profile: emptySdrProfile,
        ai_sdr_profile_updated_at: null,
        ai_sdr_readiness: emptySdrReadiness,
      },
      dashboard: {
        configured: true,
        enabled: true,
        tagline: null,
        view_count: 3,
        last_viewed_at: null,
        podcast_count: 10,
        reviewed_count: 6,
        approved_count: 4,
        rejected_count: 2,
        to_review_count: 4,
        analyzed_count: 8,
        last_synced_at: null,
        last_feedback_at: null,
      },
      outreach: {
        initial_emails_sent: 24,
        podcasts_contacted: 20,
        pending_review_count: 3,
        approved_count: 2,
        failed_count: 1,
        last_sent_at: '2026-07-23T09:00:00.000Z',
      },
      bookings: [{ id: 'booking-1', client_id: clientId }],
      onboarding: { id: 'onboarding-1', workspace_id: workspaceId, client_id: clientId },
    }
    invoke.mockResolvedValue({ data: detail, error: null })

    // An older function build sends no public_base_url; it reads as null and
    // the page falls back to the app origin.
    // An older function build sends no approvals either; nothing reads as approved.
    await expect(getWorkspaceClientDetail(workspaceId.toUpperCase(), clientId.toUpperCase())).resolves.toEqual({
      ...detail,
      public_base_url: null,
      prospect_page_live: null,
      client: { ...detail.client, ai_sdr_profile_approved_fields: [] },
    })
    expect(invoke).toHaveBeenCalledWith('workspace-clients', {
      body: {
        action: 'detail-get',
        workspace_id: workspaceId,
        client_id: clientId,
      },
    })

    // The agency's link origin passes through as an origin; anything that is
    // not an https origin is dropped rather than used to build a share link.
    invoke.mockResolvedValue({ data: { ...detail, public_base_url: 'https://pods.agency.example/' }, error: null })
    expect((await getWorkspaceClientDetail(workspaceId, clientId)).public_base_url).toBe('https://pods.agency.example')
    invoke.mockResolvedValue({ data: { ...detail, public_base_url: 'javascript:alert(1)' }, error: null })
    expect((await getWorkspaceClientDetail(workspaceId, clientId)).public_base_url).toBeNull()
  })

  it('rejects podcast or onboarding data belonging to another client', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        workspace: { id: workspaceId },
        client: {
          id: clientId,
          workspace_id: workspaceId,
          dashboard_slug: null,
          dashboard_enabled: false,
          ai_sdr_profile: emptySdrProfile,
          ai_sdr_profile_updated_at: null,
          ai_sdr_readiness: emptySdrReadiness,
        },
        dashboard: {
          configured: false,
          enabled: false,
          tagline: null,
          view_count: 0,
          last_viewed_at: null,
          podcast_count: 0,
          reviewed_count: 0,
          approved_count: 0,
          rejected_count: 0,
          to_review_count: 0,
          analyzed_count: 0,
          last_synced_at: null,
          last_feedback_at: null,
        },
        bookings: [{ id: 'booking-1', client_id: '33333333-3333-4333-8333-333333333333' }],
        onboarding: null,
      },
      error: null,
    })

    await expect(getWorkspaceClientDetail(workspaceId, clientId)).rejects.toThrow(
      'The client detail response did not match the workspace client address.',
    )
  })

  it('rejects an internally inconsistent dashboard summary', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        workspace: { id: workspaceId },
        client: {
          id: clientId,
          workspace_id: workspaceId,
          dashboard_slug: 'client-dashboard',
          dashboard_enabled: true,
          ai_sdr_profile: emptySdrProfile,
          ai_sdr_profile_updated_at: null,
          ai_sdr_readiness: emptySdrReadiness,
        },
        dashboard: {
          configured: true,
          enabled: true,
          tagline: null,
          view_count: 1,
          last_viewed_at: null,
          podcast_count: 4,
          reviewed_count: 3,
          approved_count: 2,
          rejected_count: 0,
          to_review_count: 1,
          analyzed_count: 2,
          last_synced_at: null,
          last_feedback_at: null,
        },
        bookings: [],
        onboarding: null,
      },
      error: null,
    })

    await expect(getWorkspaceClientDetail(workspaceId, clientId)).rejects.toThrow(
      'The client detail response did not match the workspace client address.',
    )
  })
})

describe('updateWorkspaceClientProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('updates only the canonical profile through the workspace-scoped contract', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    const expectedUpdatedAt = '2026-07-23T00:00:00.000Z'
    const updatedAt = '2026-07-24T00:00:00.000Z'
    invoke.mockResolvedValue({
      data: {
        client: {
          id: clientId,
          workspace_id: workspaceId,
          bio: 'A concise approved profile.',
          updated_at: updatedAt,
        },
      },
      error: null,
    })

    await expect(updateWorkspaceClientProfile(
      workspaceId.toUpperCase(),
      clientId.toUpperCase(),
      '  A concise approved profile.  ',
      expectedUpdatedAt,
    )).resolves.toEqual({
      id: clientId,
      workspace_id: workspaceId,
      bio: 'A concise approved profile.',
      updated_at: updatedAt,
    })
    expect(invoke).toHaveBeenCalledWith('workspace-clients', {
      body: {
        action: 'profile-update',
        workspace_id: workspaceId,
        client_id: clientId,
        bio: 'A concise approved profile.',
        expected_updated_at: expectedUpdatedAt,
      },
    })
  })

  it('rejects a profile response outside the requested client scope', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        client: {
          id: clientId,
          workspace_id: '33333333-3333-4333-8333-333333333333',
          bio: 'Wrong workspace.',
          updated_at: '2026-07-24T00:00:00.000Z',
        },
      },
      error: null,
    })

    await expect(updateWorkspaceClientProfile(
      workspaceId,
      clientId,
      'Wrong workspace.',
      '2026-07-23T00:00:00.000Z',
    )).rejects.toThrow('did not match the workspace client address')
  })
})

describe('client AI SDR profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const profile = {
    positioning: 'The client is a practical operations expert for growth-stage founders.',
    topics_and_angles: 'Durable systems, founder leverage, and sustainable scale.',
    listener_takeaways: 'A framework for diagnosing the operational bottleneck behind stalled growth.',
    proof_points: '',
    ideal_opportunities: '',
    booking_details: 'Remote interviews preferred. Route uncertain scheduling to a human.',
  }
  const readiness = {
    ready: true,
    completed_fields: 4,
    total_fields: 6,
    missing_fields: ['proof_points', 'ideal_opportunities'],
    missing_core_fields: [],
  }

  it('loads the exact read-only context Master Inbox may attach to a mapped reply', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        context: {
          client_id: clientId,
          workspace_id: workspaceId,
          client_name: 'Client',
          client_status: 'active',
          approved_guest_profile: 'Approved guest profile.',
          calendar_link: null,
          ai_sdr_profile: profile,
          ai_sdr_profile_updated_at: '2026-07-25T00:00:00.000Z',
          readiness,
          safe_to_draft: true,
          delivery_authorized: false,
        },
      },
      error: null,
    })

    await expect(getWorkspaceClientSdrContext(
      workspaceId.toUpperCase(),
      clientId.toUpperCase(),
    )).resolves.toMatchObject({
      client_id: clientId,
      workspace_id: workspaceId,
      ai_sdr_profile: profile,
      safe_to_draft: true,
      delivery_authorized: false,
    })
    expect(invoke).toHaveBeenCalledWith('workspace-clients', {
      body: {
        action: 'sdr-context-get',
        workspace_id: workspaceId,
        client_id: clientId,
      },
    })
  })

  it('saves a partial profile without granting delivery authority', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        client: {
          id: clientId,
          workspace_id: workspaceId,
          ai_sdr_profile: {
            positioning: profile.positioning,
            topics_and_angles: profile.topics_and_angles,
            listener_takeaways: profile.listener_takeaways,
            booking_details: profile.booking_details,
          },
          ai_sdr_profile_updated_at: '2026-07-25T00:00:00.000Z',
          ai_sdr_readiness: readiness,
        },
      },
      error: null,
    })

    await expect(updateWorkspaceClientSdrProfile(
      workspaceId,
      clientId,
      profile,
      null,
    )).resolves.toMatchObject({
      id: clientId,
      workspace_id: workspaceId,
      ai_sdr_profile: profile,
      ai_sdr_readiness: readiness,
    })
    expect(invoke).toHaveBeenCalledWith('workspace-clients', {
      body: {
        action: 'sdr-profile-update',
        workspace_id: workspaceId,
        client_id: clientId,
        ai_sdr_profile: {
          positioning: profile.positioning,
          topics_and_angles: profile.topics_and_angles,
          listener_takeaways: profile.listener_takeaways,
          booking_details: profile.booking_details,
        },
        expected_profile_updated_at: null,
      },
    })
  })

  it('sends section approvals in brief order, only for sections with text', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValue({
      data: {
        client: {
          id: clientId,
          workspace_id: workspaceId,
          ai_sdr_profile: { positioning: profile.positioning, booking_details: profile.booking_details },
          ai_sdr_profile_approved_fields: ['booking_details', 'positioning', 'not_a_section'],
          ai_sdr_profile_updated_at: '2026-07-25T00:00:00.000Z',
          ai_sdr_readiness: {
            ready: false, completed_fields: 2, total_fields: 6,
            missing_fields: ['topics_and_angles', 'listener_takeaways', 'proof_points', 'ideal_opportunities'],
            missing_core_fields: ['topics_and_angles', 'listener_takeaways'],
          },
        },
      },
      error: null,
    })

    const result = await updateWorkspaceClientSdrProfile(
      workspaceId,
      clientId,
      { ...profile, topics_and_angles: '', listener_takeaways: '' },
      '2026-07-24T00:00:00.000Z',
      ['booking_details', 'topics_and_angles', 'positioning'],
    )
    expect(result.ai_sdr_profile_approved_fields).toEqual(['positioning', 'booking_details'])
    expect(invoke).toHaveBeenCalledWith('workspace-clients', {
      body: expect.objectContaining({
        action: 'sdr-profile-update',
        // topics_and_angles has no text, so it cannot be approved.
        approved_fields: ['positioning', 'booking_details'],
        expected_profile_updated_at: '2026-07-24T00:00:00.000Z',
      }),
    })
  })
})

describe('setWorkspaceClientPassword', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the explicit workspace/client boundary and accepts only a configured response', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111'
    const clientId = '22222222-2222-4222-8222-222222222222'
    invoke.mockResolvedValueOnce({
      data: { success: true, configured: true },
      error: null,
    })

    await expect(setWorkspaceClientPassword(
      workspaceId,
      clientId,
      'Secure-Portal-42!',
    )).resolves.toBeUndefined()
    expect(invoke).toHaveBeenCalledWith('manage-client-portal-password', {
      body: {
        action: 'set',
        workspace_id: workspaceId,
        client_id: clientId,
        password: 'Secure-Portal-42!',
      },
    })

    invoke.mockResolvedValueOnce({ data: { success: true, configured: false }, error: null })
    await expect(setWorkspaceClientPassword(
      workspaceId,
      clientId,
      'Secure-Portal-42!',
    )).rejects.toThrow('client portal password response was invalid')
  })
})

describe('sendWorkspaceClientPortalInvite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('invokes the invite action and returns the delivery status', async () => {
    invoke.mockResolvedValueOnce({
      data: { success: true, delivery: { status: 'sent' } },
      error: null,
    })

    const status = await sendWorkspaceClientPortalInvite(
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    )

    expect(invoke).toHaveBeenCalledWith('manage-client-portal-password', {
      body: {
        action: 'invite',
        workspace_id: '11111111-1111-4111-8111-111111111111',
        client_id: '22222222-2222-4222-8222-222222222222',
      },
    })
    expect(status).toBe('sent')
  })

  it('rejects responses without a recognized delivery status', async () => {
    invoke.mockResolvedValueOnce({ data: { success: true, delivery: { status: 'later' } }, error: null })

    await expect(sendWorkspaceClientPortalInvite(
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    )).rejects.toThrow('portal invitation response was invalid')
  })
})

describe('parseWorkspaceClientHostBrief', () => {
  it('reads the required-sections count and rejects malformed ones', async () => {
    const { parseWorkspaceClientHostBrief } = await import('./clients')
    expect(parseWorkspaceClientHostBrief({ approved_required: 4, total_required: 4 })).toEqual({ approved_required: 4, total_required: 4, ready: true })
    expect(parseWorkspaceClientHostBrief({ approved_required: 9, total_required: 4 })).toEqual({ approved_required: 4, total_required: 4, ready: true })
    expect(parseWorkspaceClientHostBrief({ approved_required: 1 })).toBeNull()
    expect(parseWorkspaceClientHostBrief(undefined)).toBeNull()
  })
})

describe('client portal provisioning', () => {
  const workspaceId = '11111111-1111-4111-8111-111111111111'
  const clientId = '22222222-2222-4222-8222-222222222222'

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('carries the portal outcome of a create onto the returned client', async () => {
    const { createWorkspaceClient } = await import('./clients')
    invoke.mockResolvedValueOnce({
      data: { success: true, client: { id: clientId, name: 'Ada' }, portal: { status: 'enabled' } },
      error: null,
    })
    await expect(createWorkspaceClient(workspaceId, {
      name: 'Ada', email: 'ada@example.com', contact_person: '', linkedin_url: '', website: '', status: 'active', notes: '',
    })).resolves.toMatchObject({ id: clientId, portal_status: 'enabled' })

    invoke.mockResolvedValueOnce({ data: { success: true, client: { id: clientId }, portal: { status: 'bogus' } }, error: null })
    const unknown = await createWorkspaceClient(workspaceId, {
      name: 'Ada', email: '', contact_person: '', linkedin_url: '', website: '', status: 'active', notes: '',
    })
    expect(unknown.portal_status).toBeUndefined()
  })

  it('turns a portal on through the portal function', async () => {
    const { enableWorkspaceClientPortal } = await import('./clients')
    invoke.mockResolvedValueOnce({ data: { success: true, enabled: true, status: 'enabled' }, error: null })
    await enableWorkspaceClientPortal(workspaceId, clientId)
    expect(invoke).toHaveBeenCalledWith('manage-client-portal-password', {
      body: { action: 'enable', workspace_id: workspaceId, client_id: clientId },
    })

    invoke.mockResolvedValueOnce({ data: { success: true }, error: null })
    await expect(enableWorkspaceClientPortal(workspaceId, clientId)).rejects.toThrow('client portal response was invalid')
  })
})
