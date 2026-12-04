import { memberWorkspaceRole } from './workspaceRole.ts'

function assertEquals(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
}

Deno.test('a platform admin seated as admin or member on the default workspace acts as platform_admin', () => {
  assertEquals(memberWorkspaceRole('admin', true, true), 'platform_admin', 'admin on default')
  assertEquals(memberWorkspaceRole('member', true, true), 'platform_admin', 'member on default')
})

Deno.test('the default workspace owner keeps owner even as a platform admin', () => {
  assertEquals(memberWorkspaceRole('owner', true, true), 'owner', 'owner on default')
})

Deno.test('non-platform staff on the default workspace keep their own role', () => {
  assertEquals(memberWorkspaceRole('admin', true, false), 'admin', 'admin')
  assertEquals(memberWorkspaceRole('member', true, false), 'member', 'member')
  assertEquals(memberWorkspaceRole('owner', true, false), 'owner', 'owner')
})

Deno.test('a platform admin who is a member of another workspace keeps that membership role there', () => {
  assertEquals(memberWorkspaceRole('admin', false, true), 'admin', 'admin elsewhere')
  assertEquals(memberWorkspaceRole('member', false, true), 'member', 'member elsewhere')
  assertEquals(memberWorkspaceRole('owner', false, true), 'owner', 'owner elsewhere')
})
