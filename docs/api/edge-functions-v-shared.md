# Supabase Edge Functions API Documentation
## V Functions (validate-*, verify-*) & Shared Utilities

> **MVP status warning:** this file preserves historical request/response
> detail. `docs/invite-only-edge-manifest.json` is authoritative for deployed,
> retired (HTTP 410), and tenant-excluded functions; conflicting examples here
> are not supported release behavior.

This document provides comprehensive API documentation for all Supabase Edge Functions starting with "V" and the shared utilities used across the Get On A Pod platform.

---

## Table of Contents

1. [Shared Utilities](#shared-utilities)
   - [Email Templates](#email-templates)
   - [Podcast Cache](#podcast-cache)
2. [U-V Functions](#u-v-functions)
   - [update-order-status](#update-order-status)
   - [validate-portal-session](#validate-portal-session)
   - [verify-portal-token](#verify-portal-token)

---

## Shared Utilities

### Email Templates

**File:** `/supabase/functions/_shared/email-templates.ts`

A utility module for generating styled HTML and plain text email templates for the client portal system.

#### Interface

```typescript
interface EmailTemplate {
  subject: string
  html: string
  text: string
}
```

#### Functions

##### `getPortalInvitationEmail(clientName: string, portalUrl: string): EmailTemplate`

Generates a welcome email template for client portal invitations.

**Parameters:**
- `clientName` (string) - The client's name
- `portalUrl` (string) - The portal access URL

**Returns:** `EmailTemplate` object with subject, HTML, and text versions

**Example Usage:**
```typescript
import { getPortalInvitationEmail } from '../_shared/email-templates.ts'

const template = getPortalInvitationEmail('John Doe', 'https://portal.getonapod.com/abc123')
// Returns styled email with branding and portal features explanation
```

##### `getMagicLinkEmail(clientFirstName: string, magicLink: string): EmailTemplate`

Generates a magic link authentication email template.

**Parameters:**
- `clientFirstName` (string) - The client's first name
- `magicLink` (string) - The magic link URL for authentication

**Returns:** `EmailTemplate` object with subject, HTML, and text versions

**Example Usage:**
```typescript
import { getMagicLinkEmail } from '../_shared/email-templates.ts'

const template = getMagicLinkEmail('John', 'https://portal.getonapod.com/login?token=xyz789')
// Returns 15-minute expiry login email with branded styling
```

---

### Podcast Cache

**File:** `/supabase/functions/_shared/podcastCache.ts`

Centralized podcast cache management system that saves 60-80% on Podscan API calls by deduplicating podcast data across clients and prospects.

#### Interfaces

```typescript
interface PodcastCacheData {
  podscan_id: string;
  podcast_name: string;
  podcast_description?: string;
  podcast_image_url?: string;
  podcast_url?: string;
  publisher_name?: string;
  host_name?: string;
  podcast_categories?: any;
  language?: string;
  region?: string;
  episode_count?: number;
  last_posted_at?: string;
  is_active?: boolean;
  podcast_has_guests?: boolean;
  podcast_has_sponsors?: boolean;
  itunes_rating?: number;
  itunes_rating_count?: number;
  audience_size?: number;
  podcast_reach_score?: number;
  podscan_email?: string;
  website?: string;
  rss_url?: string;
  demographics?: any;
  demographics_episodes_analyzed?: number;
}

interface CachedPodcast extends PodcastCacheData {
  id: string;
  podscan_last_fetched_at: string;
  podscan_fetch_count: number;
  cache_hit_count: number;
  created_at: string;
  updated_at: string;
}
```

#### Functions

##### `getCachedPodcasts(supabaseClient, podcastIds: string[], staleDays: number = 7)`

Retrieves podcasts from central cache and identifies missing/stale entries.

**Parameters:**
- `supabaseClient` - Supabase client instance
- `podcastIds` (string[]) - Array of Podscan podcast IDs
- `staleDays` (number, optional) - Days after which cache is considered stale (default: 7)

**Returns:**
```typescript
{
  cached: CachedPodcast[];     // Successfully cached podcasts
  missing: string[];           // Podcast IDs not in cache
  stale: string[];            // Podcast IDs with stale data
}
```

**Example Usage:**
```typescript
import { getCachedPodcasts } from '../_shared/podcastCache.ts'

const result = await getCachedPodcasts(supabase, ['podcast1', 'podcast2', 'podcast3'])
// Returns cached data and identifies what needs fresh API calls
```

##### `upsertPodcastCache(supabaseClient, podcastData: PodcastCacheData)`

Creates or updates a single podcast cache entry.

**Parameters:**
- `supabaseClient` - Supabase client instance
- `podcastData` (PodcastCacheData) - Podcast data to cache

**Returns:**
```typescript
{
  success: boolean;
  podcast_id?: string;
  error?: any;
}
```

##### `batchUpsertPodcastCache(supabaseClient, podcastsData: PodcastCacheData[])`

Efficiently upserts multiple podcasts in a single operation.

**Parameters:**
- `supabaseClient` - Supabase client instance
- `podcastsData` (PodcastCacheData[]) - Array of podcast data

**Returns:**
```typescript
{
  success: boolean;
  count: number;
  errors: any[];
}
```

##### `updatePodcastDemographics(supabaseClient, podscanId: string, demographics: any, episodesAnalyzed?: number)`

Updates demographic data for a cached podcast.

##### `getCacheStatistics(supabaseClient)`

Returns cache usage statistics.

##### `cleanupStaleCache(supabaseClient, staleDays: number = 30)`

Maintenance function to remove old cache entries.

---

## U-V Functions

### update-order-status

Updates the status of an order with validation against allowed status values, with optional admin notes.

**Endpoint:** `/functions/v1/update-order-status`
**Method:** `POST`
**Authentication:** Service Role Key required via environment variables

#### Request Body
```json
{
  "order_id": "uuid",                  // Required: Order UUID
  "status": "completed",              // Required: New status value
  "admin_notes": "Fulfilled on 3/21"  // Optional: Admin notes to attach to order
}
```

#### Valid Status Values
- `pending`
- `processing`
- `completed`
- `cancelled`
- `refunded`

#### Response Format
```json
{
  "success": true,
  "order": {
    "id": "uuid",
    "status": "completed",
    "updated_at": "2026-03-21T10:30:00Z"
  }
}
```

#### Error Responses
```json
// 400 Bad Request
{
  "success": false,
  "error": "order_id is required"
}

// 400 Bad Request
{
  "success": false,
  "error": "status is required"
}

// 400 Bad Request
{
  "success": false,
  "error": "Invalid status 'invalid'. Must be one of: pending, processing, completed, cancelled, refunded"
}

// 404 Not Found
{
  "success": false,
  "error": "Order not found: uuid"
}

// 500 Internal Server Error
{
  "success": false,
  "error": "Internal server error"
}
```

#### Features
- **Status Validation**: Strictly validates against 5 allowed status values
- **Optional Notes**: Supports attaching admin notes during status transitions
- **Not Found Detection**: Returns 404 when order ID does not exist (PGRST116 error code handling)
- **Minimal Response**: Returns only the updated order ID, status, and timestamp

#### Example Request
```bash
curl -X POST https://your-project.supabase.co/functions/v1/update-order-status \
  -H "Authorization: Bearer YOUR_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "123e4567-e89b-12d3-a456-426614174000",
    "status": "completed",
    "admin_notes": "All recordings delivered to client"
  }'
```

---

### validate-portal-session

**Endpoint:** `/functions/v1/validate-portal-session`  
**Method:** `POST`  
**Purpose:** Validates an active client portal session and returns client information

#### Authentication
- **Type:** Service Role Key (internal function)
- **Requirements:** Valid session token

#### Request

**Headers:**
```http
Content-Type: application/json
```

**Body:**
```typescript
{
  "sessionToken": string  // Required: The session token to validate
}
```

**Example Request:**
```bash
curl -X POST https://your-project.supabase.co/functions/v1/validate-portal-session \
  -H "Content-Type: application/json" \
  -d '{"sessionToken": "abc123-def456-ghi789"}'
```

#### Response

**Success Response (200):**
```typescript
{
  "success": true,
  "client": {
    "id": string,
    "name": string,
    "email": string,
    "contact_person": string,
    "linkedin_url": string,
    "website": string,
    // ... other client fields
  }
}
```

**Error Responses:**

**400 Bad Request:**
```typescript
{
  "success": false,
  "error": "Session token is required"
}
```

**401 Unauthorized:**
```typescript
{
  "success": false,
  "error": "Session expired or invalid"
}
```

**500 Internal Server Error:**
```typescript
{
  "success": false,
  "error": "Failed to validate session"
}
```

#### Behavior

1. Validates the provided session token exists and is not expired
2. Updates the session's `last_active_at` timestamp
3. Returns associated client information
4. Handles CORS preflight requests

#### CORS Headers
```http
Access-Control-Allow-Origin: <configured application origin>
Access-Control-Allow-Headers: authorization, x-client-info, apikey, content-type
```

---

### verify-portal-token

> **Retired in the invite-only MVP.** The deployed compatibility tombstone
> returns HTTP 410. Magic-link portal authentication and its token table were
> removed; use `login-with-password` plus the hash-only, fixed-expiry portal
> session flow. The historical contract below is retained only for migration
> archaeology and must not be implemented or called.

**Endpoint:** `/functions/v1/verify-portal-token`  
**Method:** `POST`  
**Purpose:** Verifies a magic link token and creates a new portal session

#### Authentication
- **Type:** Service Role Key (internal function)
- **Requirements:** Valid magic link token

#### Request

**Headers:**
```http
Content-Type: application/json
```

**Body:**
```typescript
{
  "token": string  // Required: Magic link token from email
}
```

**Example Request:**
```bash
curl -X POST https://your-project.supabase.co/functions/v1/verify-portal-token \
  -H "Content-Type: application/json" \
  -d '{"token": "magic-link-token-12345"}'
```

#### Response

**Success Response (200):**
```typescript
{
  "success": true,
  "session": {
    "session_token": string,      // New session token (24h expiry)
    "expires_at": string,         // ISO timestamp
    "client_id": string
  },
  "client": {
    "id": string,
    "name": string,
    "email": string,
    "contact_person": string,
    "linkedin_url": string,
    "website": string
  }
}
```

**Error Responses:**

**400 Bad Request:**
```typescript
{
  "error": "Token is required"
}
```

**401 Unauthorized - Invalid/Expired Token:**
```typescript
{
  "error": "Invalid or expired login link. Please request a new one."
}
```

**401 Unauthorized - Already Used:**
```typescript
{
  "error": "This login link has already been used. Please request a new one."
}
```

**401 Unauthorized - Expired:**
```typescript
{
  "error": "This login link has expired. Please request a new one."
}
```

**403 Forbidden - Access Disabled:**
```typescript
{
  "error": "Portal access has been disabled. Please contact support."
}
```

**500 Internal Server Error:**
```typescript
{
  "error": "Internal server error"
}
```

#### Behavior

1. **Token Validation**: Checks if token exists in database
2. **Usage Check**: Ensures token hasn't been used before
3. **Expiration Check**: Validates token hasn't expired
4. **Client Verification**: Confirms client exists and has portal access enabled
5. **Token Consumption**: Marks token as used (single-use only)
6. **Session Creation**: Generates new 24-hour session
7. **Activity Logging**: Records login attempt and success/failure
8. **Client Update**: Updates last login timestamp

#### Security Features

- **Single-use tokens**: Each magic link can only be used once
- **IP and User-Agent logging**: Tracks login attempts for security
- **Session expiry**: 24-hour session timeout
- **Portal access control**: Can be disabled per client
- **Comprehensive audit trail**: All actions logged to `client_portal_activity_log`

#### CORS Headers
```http
Access-Control-Allow-Origin: <configured application origin>
Access-Control-Allow-Headers: authorization, x-client-info, apikey, content-type
```

#### Activity Logging

The function logs various events to `client_portal_activity_log`:

- `login_success` - Successful authentication
- `login_failed` - Failed authentication with reason:
  - `token_already_used`
  - `token_expired`  
  - `portal_access_disabled`

---

### workspace-guest-resources

Creates and manages the independent Guest Resources catalog owned by one
private workspace.

**Endpoint:** `/functions/v1/workspace-guest-resources`
**Method:** `POST`
**Authentication:** Supabase Auth JWT with a fresh active owner/admin
membership. Platform administrators may use `list` for the read-only workspace
preview but cannot mutate a tenant catalog.

#### Request

```json
{
  "action": "create",
  "workspace_id": "123e4567-e89b-12d3-a456-426614174000",
  "resource": {
    "title": "Interview checklist",
    "description": "A checklist for recording day",
    "content": "<p>Prepare your microphone...</p>",
    "category": "preparation",
    "type": "article",
    "url": null,
    "file_url": null,
    "featured": true,
    "display_order": 1,
    "status": "published",
    "visibility": "selected_clients",
    "client_ids": ["123e4567-e89b-12d3-a456-426614174001"]
  }
}
```

Supported actions are `list`, `create`, `update`, and `delete`. `update` and
`delete` also require `resource_id`. Create/update payloads are complete
replacements and reject unknown fields, invalid enums, unsafe URLs, duplicate
client IDs, and selected-client visibility without an audience.

Every object and assigned client is checked against `workspace_id` inside one
service-only transaction. Mutations append a workspace audit event. The browser
has no direct table privileges, and template provenance is server-controlled.

#### Response

`list` returns `{ "resources": [...] }`. Create/update return
`{ "success": true, "resource": {...} }`; delete returns a successful result
without exposing another record. Management rows contain only the workspace
resource DTO and their exact `client_ids` assignments.

---

### workspace-podcast-catalog-export

Downloads the Podcast Database as CSV: the selected shows, or every show the
current search and filters match across all pages, in the chosen sort.

**Endpoint:** `/functions/v1/workspace-podcast-catalog-export`
**Method:** `POST`
**Authentication:** Supabase Auth JWT with an active owner or admin membership
of `workspace_id` (or a platform admin in that workspace). Members get `403
EXPORT_NOT_ALLOWED`; any other workspace gets the usual workspace refusal.

#### Request

The same filter fields as `workspace-podcast-catalog` (`search`, `category`,
`exclude_category`, `exclude_terms`, `contact`, `activity`, `audience`,
`guests`, `research`, `b2b_fit`, `audiences`, `formats`, `junk`, `language`,
`region`, `sort`), read by the same shared parser
(`_shared/podcastCatalogQuery.ts`), without `action`, `page` or `page_size`.

```json
{
  "workspace_id": "123e4567-e89b-12d3-a456-426614174000",
  "search": "sustainability",
  "contact": "verified",
  "sort": "audience"
}
```

Add `podcast_ids` (1 to 500 Podscan ids) to export exactly those shows; the
filters are then ignored and only the sort applies.

#### Response

`200` with `Content-Type: text/csv; charset=utf-8`, `Content-Disposition:
attachment; filename="podcasts-<search|all|selected>-<YYYY-MM-DD>.csv"` and
`X-Export-Row-Count`. The body starts with a UTF-8 BOM and is streamed in
batches of 1,000 rows read through `workspace_podcast_catalog_page_v3`
(`p_export`), so it holds exactly what the page lists.

Columns, raw values with empty cells for missing data: show name, host name,
publisher, audience, rating, rating source (Apple or Spotify), reach score,
last episode date, podcast inbox email and its status (deliverable, catch-all,
public unverified, not available), host email, host email verified, host
LinkedIn URL, category, language, region, show URL, RSS feed URL, website,
internal podcast ID, episode count, takes guests, format, research data saved
and its date. Text cells that start with `=`, `+`, `-`, `@`, a tab or a
carriage return get a leading `'` so a spreadsheet never runs them.

More than 10,000 matching shows is refused before any CSV is sent with `422
EXPORT_TOO_LARGE`. Every export writes `podcast_catalog.exported` to the
workspace audit log.

---

## Error Handling

All functions implement comprehensive error handling with:

1. **Structured error responses** with consistent format
2. **Detailed logging** for debugging and monitoring
3. **Security considerations** (no sensitive data in error messages)
4. **CORS support** for web client integration
5. **Graceful degradation** with meaningful error messages

## Security Considerations

1. **Service Role Access**: Functions use service role key to bypass RLS
2. **Input Validation**: All inputs are validated before processing
3. **Single-Use Tokens**: Magic links can only be used once
4. **Session Management**: Automatic session expiry and cleanup
5. **Activity Logging**: Complete audit trail for security monitoring
6. **Rate Limiting**: Consider implementing rate limiting for production use

## Integration Examples

### Frontend Session Management

```javascript
// Validate existing session
async function validateSession(sessionToken) {
  const response = await fetch('/functions/v1/validate-portal-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken })
  })
  
  const data = await response.json()
  
  if (response.ok) {
    return data.client
  } else {
    // Redirect to login
    window.location.href = '/login'
  }
}

// Create a password-authenticated portal session.
async function login(email, password) {
  const response = await fetch('/functions/v1/login-with-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  })

  const data = await response.json()

  if (data.success) {
    // Bearers are tab-scoped. Production code uses portalSessionStore so a
    // partial/denied write safely falls back to memory and legacy localStorage
    // values are removed.
    sessionStorage.setItem('client_portal_session', JSON.stringify({
      session_token: data.session_token,
      expires_at: data.expires_at,
      client_id: data.client.id
    }))
    sessionStorage.setItem('client_portal_client', JSON.stringify(data.client))
    window.location.href = '/portal'
  } else {
    alert(data.error)
  }
}
```

Magic-link email integration is retired and must not be reintroduced for this
MVP. Portal access is provisioned by an administrator and authenticated with a
server-side PBKDF2 password verifier.

---

*This documentation is current as of the latest function implementations. Always refer to the source code for the most up-to-date implementation details.*
