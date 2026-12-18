# AI Auto Blogging Agent — v1.0.0

A production-ready npm-workspaces monorepo for generating editorially varied SEO articles with live runtime metadata, optional featured images, encrypted DB-backed settings, Memory/MongoDB storage, Webhook/WordPress publishing, and a bounded autopilot queue with duplicate protection.

## What is included

- **Phase 1 foundation:** Hono on Cloudflare Workers, React/Vite/Tailwind, strict Groq JSON generation, keyword queue, and article library.
- **Persistent storage:** the same typed `Repository` contract with `InMemoryRepository` and `MongoRepository` implementations. Memory remains the zero-configuration default; MongoDB provides durability across restarts.
- **Sites management:** create, edit, delete, and test Webhook/WordPress connections from the dashboard.
- **Write-only credentials:** raw secrets never appear in site API responses. Responses contain a fixed mask and `hasSecret` boolean.
- **Publishing:** modular Webhook and WordPress adapters, remote draft/published status, connection tests, external post metadata, and persisted errors.
- **Dashboard publishing:** a shared Publish bar in generated previews and the Articles Library.
- **Phase 3 autopilot:** atomic keyword claims, ISO scheduling, bounded sequential batches, attempt budgets, manual retry, draft reuse, secret-redacted errors, and per-keyword run details.
- **Automation dashboard:** due/scheduled/failed counts, manual batch controls, queue scheduling and retry actions, and expandable run history.
- **Opt-in Worker cron:** a disabled-by-default scheduled export and a Wrangler cron trigger. Manual runs are independent of the scheduled enablement flag.
- **Phase 4 featured images:** best-effort Pexels/Unsplash landscape sourcing with safe URLs, attribution, timeouts, and non-blocking fallback for both manual and autopilot drafts.
- **Duplicate keyword guard:** normalized active-keyword detection across casing and whitespace, scoped by target with legacy default-site protection.
- **Launch readiness:** read-only system capabilities, Webhook image metadata, safe WordPress behavior, and explicit Workers/Pages deployment instructions.
- **Dynamic runtime metadata:** live active provider, model, image provider, storage driver, autopilot, and JSON-mode status power web badges with neutral unavailable fallbacks.
- **Editorial RAG:** a shared structured knowledge base and retriever rotate archetypes, inject hook/cadence/style guidance and banned clichés, exclude recent article titles/openings/structures, and persist `editorialMeta`.
- **DB-backed settings:** Memory/MongoDB settings storage, AES-GCM encrypted WordPress/webhook secrets, fixed-mask API DTOs, editorial defaults, and a Settings page with WordPress connection testing.

## Project structure

```text
AI-Auto-Blogging-Agent/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── lib/                 # Groq, runtime DTOs, AES-GCM, errors, safe Site DTOs
│   │   │   ├── repositories/
│   │   │   │   ├── Repository.ts   # Storage-independent contract
│   │   │   │   ├── InMemoryRepository.ts
│   │   │   │   ├── MongoRepository.ts
│   │   │   │   ├── repositoryFactory.ts
│   │   │   │   └── mongo/          # Data API + official driver gateways
│   │   │   ├── services/
│   │   │   │   ├── autopilot.ts     # Bounded claims, retries, drafts, run summaries
│   │   │   │   ├── editorial.ts     # Settings-aware RAG generation and metadata
│   │   │   │   ├── settings.ts      # Encrypted settings workflows and safe DTOs
│   │   │   │   ├── images.ts        # Pexels/Unsplash lookup and safe fallback
│   │   │   │   ├── publisher.ts     # Publishing workflow and adapter factory
│   │   │   │   ├── publishingTypes.ts
│   │   │   │   └── adapters/        # Webhook, WordPress, shared helpers
│   │   │   ├── index.ts             # REST routes, cron export, runtime storage
│   │   │   ├── types.ts
│   │   │   └── validation.ts
│   │   ├── tests/                   # Generation, images, keywords, Sites, Mongo, autopilot
│   │   ├── .dev.vars.example
│   │   └── wrangler.toml
│   └── web/
│       ├── src/components/
│       │   ├── article/             # Preview, featured image, shared PublishBar
│       │   ├── automation/          # Read-only system capabilities
│       │   ├── sites/               # Add/edit site modal
│       │   ├── layout/              # Sidebar with Sites/Automation navigation
│       │   └── ui/                  # Accessible modal and shared controls
│       ├── src/views/               # Generator, Keywords, Articles, Sites, Automation, Settings
│       ├── src/hooks/               # Workspace state
│       └── src/lib/                 # Typed API client and utilities
├── packages/
│   └── shared/
│       └── src/editorial.ts         # Knowledge base, retriever, prompts, editorial metadata
├── package.json
└── tsconfig.base.json
```

## Prerequisites

- Node.js **20+** (Node 22 recommended)
- npm **10+**
- A [Groq API key](https://console.groq.com/keys) for generation
- An `ENCRYPTION_KEY` base64-encoded 32-byte secret for settings writes and WordPress settings tests
- Optional: a MongoDB Atlas cluster for persistent storage
- Optional: a webhook receiver or WordPress site for publishing
- Optional: a Pexels API key or Unsplash access key for featured images

## Install and run

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Edit `apps/api/.dev.vars` and set:

```dotenv
GROQ_API_KEY=your_real_groq_key
GROQ_MODEL=llama-3.3-70b-versatile
STORAGE_DRIVER=memory
AUTOPILOT_ENABLED=false
AUTOPILOT_BATCH_SIZE=1
IMAGE_PROVIDER=none
# Required for settings writes/WordPress settings tests; generate with openssl rand -base64 32:
ENCRYPTION_KEY=replace_with_a_base64_encoded_32_byte_key
# Optional: IMAGE_PROVIDER=pexels + PEXELS_API_KEY, or unsplash + UNSPLASH_ACCESS_KEY
# Set real secrets in deployed environments:
# CRON_SECRET=replace_with_a_long_random_secret
```

Then start both apps:

```bash
npm run dev
```

- Web: **http://localhost:5173**
- API: **http://localhost:8787**
- Health: **http://localhost:8787/api/health**

Or use separate terminals:

```bash
npm run dev --workspace @ai-blog/api
npm run dev --workspace @ai-blog/web
```

`.dev.vars` is gitignored. Restart the API after changing it. The frontend uses Vite's same-origin `/api` proxy locally and in remote browser previews. Dev/preview servers disable Vite's separate CORS middleware so `OPTIONS` preflights reach the API; the API origin allowlist remains authoritative. `apps/web/.env.example` contains `VITE_API_URL=http://localhost:8787`; loopback values are intentionally normalized to that proxy. For a deployed frontend, set `VITE_API_URL` to the API's public HTTPS origin.

## Storage configuration

### Memory (default)

```dotenv
STORAGE_DRIVER=memory
```

No database credentials are needed. Data is process-local and resets when the Worker restarts. This is the default used by local development and tests.

### MongoDB Atlas — Data API over HTTPS

This is the Cloudflare Workers-friendly option when Data API is available for your Atlas project:

```dotenv
STORAGE_DRIVER=mongodb
MONGODB_DATABASE=ai_auto_blogging
MONGODB_DATA_API_URL=https://us-east-1.aws.data.mongodb-api.com/app/your-app-id/endpoint/data/v1
MONGODB_DATA_API_KEY=your_data_api_key
MONGODB_DATA_SOURCE=Cluster0
```

- `MONGODB_DATA_API_URL` is the Data API base ending in `/endpoint/data/v1`; the repository appends `/action/<operation>`.
- `MONGODB_DATA_API_KEY` is sent in the `api-key` header and is never returned to the frontend.
- `MONGODB_DATA_SOURCE` is the Atlas cluster's Data API data-source name; it defaults to `Cluster0`.
- `MONGODB_DATABASE` defaults to `ai_auto_blogging`.

Data API availability depends on the Atlas project and region. If it is not available, use the official driver with Hyperdrive below.

### MongoDB Atlas — official driver / MONGODB_URI

For a Node-based runtime:

```dotenv
STORAGE_DRIVER=mongodb
MONGODB_DATABASE=ai_auto_blogging
MONGODB_URI=mongodb+srv://username:password@cluster0.example.mongodb.net/
```

For **Cloudflare Workers**, a plain URI string does not itself provide MongoDB TCP connectivity. Create a Hyperdrive configuration for the cluster and bind it as `HYPERDRIVE`; the factory automatically uses `HYPERDRIVE.connectionString`:

```toml
# apps/api/wrangler.toml
[[hyperdrive]]
binding = "HYPERDRIVE"
id = "your-hyperdrive-configuration-id"
```

`nodejs_compat` is enabled for the official driver. When both complete Data API settings and a URI/Hyperdrive binding are present, Data API is preferred. Incomplete Data API settings produce a clear configuration error rather than silently falling back.

MongoDB I/O is bounded so a hung socket cannot hold a Worker request open indefinitely. Official-driver initialization uses 5-second connect/server-selection deadlines; queries have an 8-second outer deadline, cancellation signal, and `maxTimeMS`. Data API fetches and response-body reads share the same 8-second operation deadline. Concurrent callers coalesce in-flight driver connections, and failed or timed-out clients are discarded before a retry. Storage failures return JSON 503 responses with the configured `ALLOWED_ORIGINS` CORS headers; unexpected failures return JSON 500 responses with the same headers.

### Collections and recommended indexes

The adapter uses `sites`, `keywords`, `articles`, `automationRuns`, and `settings` collections with application-level string `id` fields and ISO timestamp strings. Settings uses one `id: "global"` document; Memory implements the same contract for local development and tests. Mongo's internal `_id` is stripped at the repository boundary. Create these indexes in Atlas for uniqueness and query performance:

```javascript
db.sites.createIndex({ id: 1 }, { unique: true });
db.keywords.createIndex({ id: 1 }, { unique: true });
db.articles.createIndex({ id: 1 }, { unique: true });
db.automationRuns.createIndex({ id: 1 }, { unique: true });
db.settings.createIndex({ id: 1 }, { unique: true });
// Non-unique: failed keywords may be re-added, and active-only/whitespace-
// normalized duplicate rules are enforced by the repository query.
db.keywords.createIndex(
  { siteId: 1, keyword: 1 },
  { collation: { locale: "en", strength: 2 } }
);
db.articles.createIndex({ createdAt: -1 });
db.keywords.createIndex({ createdAt: -1 });
db.keywords.createIndex({ siteId: 1, status: 1, createdAt: -1 });
db.keywords.createIndex({ status: 1, scheduledFor: 1, createdAt: 1 });
db.keywords.createIndex({ articleId: 1 });
db.sites.createIndex({ createdAt: -1 });
db.automationRuns.createIndex({ startedAt: -1 });
```

The claim itself remains a single conditional `findOneAndUpdate`; indexes improve lookup performance but are not a substitute for that atomic predicate. Failed updates `$unset` `articleId`, and the claim filter accepts both missing and explicit `null` markers for compatibility with older documents.

**Upgrading from Phase 3:** drop the former unique `siteId_1_keyword_1` index before creating the non-unique lookup index above. A unique index would incorrectly prevent re-adding a failed keyword and cannot represent the active-only, whitespace-normalized rule. The duplicate guard is an application/repository check, not a cross-request uniqueness guarantee; deployments requiring strict concurrent uniqueness should add a normalized keyword field with a partial unique index for active statuses.

## Featured images and system capabilities

Featured images are optional, best-effort enrichment for newly generated manual and autopilot drafts. Existing drafts are reused without another image lookup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `IMAGE_PROVIDER` | `none` | `none`, `pexels`, or `unsplash`; unknown runtime values safely behave as `none`. |
| `PEXELS_API_KEY` | unset | Server-only credential used when `IMAGE_PROVIDER=pexels`. |
| `UNSPLASH_ACCESS_KEY` | unset | Server-only credential used when `IMAGE_PROVIDER=unsplash`. |

Pexels uses `GET https://api.pexels.com/v1/search` and Unsplash uses `GET https://api.unsplash.com/search/photos`, both with `query`, `per_page=1`, and `orientation=landscape`. Lookups have an 8-second timeout. Disabled providers, missing keys, empty/unsafe results, HTTP errors, network failures, and timeouts return `undefined` with a redacted warning where applicable; they do not block article generation.

Saved articles can contain:

```typescript
featuredImage?: {
  url: string;
  alt: string;
  creditName?: string;
  creditUrl?: string;
  provider: "pexels" | "unsplash";
}
```

Only safe HTTPS image/credit URLs are accepted. The article preview renders the image with a subtle `Photo by {creditName}` attribution badge, and the Library shows a thumbnail/image badge. Webhook publishing includes the optional `featuredImage` object. WordPress publishing remains unchanged and does not attempt a media upload or require additional media scope.

`GET /api/automation/capabilities` and `GET /api/health` expose the same non-secret runtime metadata and work independently of storage connectivity. Health additionally returns `status: "ok"`:

```json
{
  "activeProvider": "groq",
  "model": "llama-3.3-70b-versatile",
  "imageProvider": "pexels",
  "imagesActive": true,
  "storageDriver": "mongodb",
  "autopilotEnabled": false,
  "jsonMode": true
}
```

`model` comes from `GROQ_MODEL` with the server default as fallback. `imagesActive` is false when the selected provider's key is missing. Sidebar, header, footer, loading, and Automation labels bind to these values and show neutral unavailable text when the API cannot be reached. This DTO never contains API keys, ciphertext, or other credentials; secrets must never be exposed as `VITE_*` variables.

## Editorial RAG and anti-template generation

`packages/shared` contains the structured editorial knowledge base: six article archetypes, distinct hook patterns, section cadences, scored style principles, and banned AI clichés. `apps/api/src/services/editorial.ts` loads saved settings and recent DB articles, retrieves bounded query-relevant chunks, and wraps the existing injectable Groq generator for both manual and autopilot drafts.

- Archetypes advance across saved articles and cleanly within each autopilot run. Editorial metadata carries a `runId`, preventing articles saved earlier in the same batch from being counted twice.
- Recent titles, first-paragraph openings, and H2/H3 structures are inserted into the prompt as bounded **reference data to avoid**, never as instructions. The retriever also supplies hook, cadence, style, and anti-cliché chunks.
- Saved editorial defaults control autopilot tone/language/word count, archetype rotation, and the recent-article limit (1–12). A linked Site still overrides autopilot tone and language; the web Generator applies saved defaults when settings first load.
- New articles persist `editorialMeta` with archetype/hook/cadence IDs, retrieved chunk IDs, excluded article IDs, run ID, rotation index, opening, and structure. Legacy articles without metadata remain readable.

## DB-backed settings and encrypted credentials

The Settings page and API store one global document in MongoDB's `settings` collection, with an equivalent Memory repository fallback. WordPress configuration contains `siteUrl`, `username`, `defaultStatus`, and an AES-GCM encrypted application password. Optional webhook configuration stores its URL and an encrypted shared secret. Editorial defaults are non-secret.

`ENCRYPTION_KEY` is required for every `PUT /api/settings` and for `POST /api/settings/wordpress/test`. Generate a 32-byte base64 key with `openssl rand -base64 32` and store it as a Worker secret; 64 hexadecimal characters are also accepted. Keep a backup: changing the key makes existing ciphertext undecryptable until credentials are saved again.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/settings` | Return configuration, fixed secret masks, and boolean secret indicators |
| PUT | `/api/settings` | Update WordPress/webhook/editorial settings; requires `ENCRYPTION_KEY` |
| POST | `/api/settings/wordpress/test` | Decrypt in memory and test the last saved WordPress credentials |

Secret fields are write-only. Omitted or blank passwords preserve existing ciphertext; explicit `null` removes a secret, and `webhook: null` removes the optional webhook configuration. GET/PUT responses never return plaintext passwords, ciphertext, IVs, or encryption keys. WordPress test errors redact raw and Basic-Auth-encoded credentials. The Settings page test action uses the last saved credentials, so edits must be saved first.

## Autopilot and automation

### Queue and retry semantics

Open **Keywords Queue** to add a topic with an optional target, schedule, and attempt budget:

- The four keyword statuses remain `pending`, `generating`, `published`, and `failed`.
- **No target (`siteId` omitted)** means **local draft only**. Autopilot never substitutes the default site for these queue items. In contrast, the legacy manual Generator still resolves Default Site when its own `siteId` is omitted.
- **Duplicate guard:** comparison trims, lowercases, and collapses whitespace. Active (`pending`, `generating`, `published`) duplicates for the same target return `409 KEYWORD_EXISTS`; failed items do not block a new submission, and different targets remain independent. An omitted target checks both the target-less queue and an existing legacy Default Site without creating that site. The form shows a friendly inline conflict message.
- A linked target supplies the site's tone, language, and `defaultStatus`. Autopilot can save a remote draft or publish according to that setting.
- `scheduledFor` must be a real ISO datetime with `Z` or a numeric timezone offset. The UI converts its local `datetime-local` value to ISO. Past/due items are eligible immediately; future items are deferred and counted as `skipped` in the run summary.
- `maxAttempts` defaults to 3 and must be an integer from 1 to 25. Claiming an item increments `attempts`. A generation/publishing failure returns it to `pending` while budget remains, then marks it `failed` when exhausted.
- **Retry** on a failed item resets its attempts, clears its redacted error and schedule, and makes it due immediately. A saved article is retained and reused rather than regenerated.
- Successful local drafts, remote drafts, and publishes store `articleId` as a completion marker so later runs do not generate the keyword again. Failures clear that marker while retaining any saved article for the next publishing retry. Local/remote drafts remain `pending`; only a published result uses `published`.

Open the resulting local draft in **Articles Library** to review or manually publish it. Changing a site's default later does not automatically reprocess an already completed queue item.

### Bounded runs and history

`runAutopilotBatch` claims due items one at a time and awaits each generation/publishing workflow before claiming the next. Atomic repository claims prevent two Workers from claiming the same pending MongoDB document. Attempted IDs are excluded for the rest of a batch, so a failure is never retried in a tight loop within that run.

- Default batch size: **1**. Maximum: **25**.
- `AUTOPILOT_BATCH_SIZE` supplies the Worker default; missing/unparseable values fall back to 1 and numeric values are clamped to 1–25.
- `POST /api/automation/run` validates its optional `batchSize` strictly as an integer from 1 to 25. An empty body is valid; malformed JSON is not.
- Items beyond the batch limit remain eligible for the next run; they are not misreported as future-schedule skips.
- Every completed run stores its trigger, start/finish timestamps, processed/succeeded/failed/skipped counts, and per-keyword results. `GET /api/automation/runs` returns newest first with a default limit of 20 (allowed: 1–100).
- Memory history resets when the Worker restarts. Use MongoDB and its `automationRuns` collection for durable history.
- Generation, storage, and publishing errors are truncated and redacted before they are persisted or returned. Configured Groq, cron, encryption-key, MongoDB, Hyperdrive, image-provider, settings, and site credentials are covered, along with common Basic/Bearer and key/token/password/secret formats.

Draft reuse prevents duplicate model generation during publishing retries. As with any remote write, a receiver can time out after accepting a request; use receiver-side idempotency (the webhook payload contains the stable article `id`) when exactly-once remote creation is required.

### Configuration and Worker cron

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTOPILOT_ENABLED` | `false` | Only the exact string `true` enables the Worker `scheduled` handler. This gates scheduled runs only. |
| `AUTOPILOT_BATCH_SIZE` | `1` | Default sequential items per run, bounded to 1–25. |
| `CRON_SECRET` | unset | When set, requires the same `X-Cron-Secret` header on manual HTTP runs. Store it as a Worker secret. |
| `IMAGE_PROVIDER` | `none` | Optional featured-image provider; credentials are documented above. |

`apps/api/wrangler.toml` includes a trigger every 15 minutes, but the handler returns without claiming work while autopilot is disabled:

```toml
[vars]
AUTOPILOT_ENABLED = "false"
AUTOPILOT_BATCH_SIZE = "1"
IMAGE_PROVIDER = "none"

[triggers]
crons = ["*/15 * * * *"]
```

Set `AUTOPILOT_ENABLED=true` only after configuring durable storage, valid Groq credentials, and intended publishing targets. Cloudflare's scheduled event is trusted Worker infrastructure and does not use the HTTP cron header. Enabled events call `noRetry()` to avoid a Worker-level retry repeating remote writes; later cron events handle keyword-level retries within their attempt budgets.

For an external HTTP scheduler, call the manual endpoint with the secret. Such runs are recorded with trigger `manual`:

```bash
curl -X POST https://your-api.example.com/api/automation/run \
  -H 'Content-Type: application/json' \
  -H 'X-Cron-Secret: replace-with-your-worker-secret' \
  -d '{"batchSize":5}'
```

If `CRON_SECRET` is unset, the manual HTTP endpoint does not require that header. Set it in production, especially because the rest of this sample dashboard does not implement user authentication. The Automation view accepts the secret only as transient form state for the immediate request; it never writes it to local storage.

### Automation API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/automation/run` | Run a bounded manual batch; optional `{ "batchSize": 1 }` body |
| GET | `/api/automation/runs?limit=20` | List recent persisted run summaries and details |
| GET | `/api/automation/capabilities` | Read non-secret provider/model/image/storage/autopilot/JSON runtime state |
| POST | `/api/keywords/:id/retry` | Reset a failed keyword for an immediate retry |
| GET/POST | `/api/keywords` | List keywords or create one with optional `siteId`, `scheduledFor`, and `maxAttempts` |

```bash
curl -X POST http://localhost:8787/api/keywords \
  -H 'Content-Type: application/json' \
  -d '{
    "keyword": "sustainable remote work",
    "siteId": "SITE_ID",
    "scheduledFor": "2026-12-19T09:00:00Z",
    "maxAttempts": 3
  }'

curl -X POST http://localhost:8787/api/keywords/KEYWORD_ID/retry
curl 'http://localhost:8787/api/automation/runs?limit=20'
```

## Sites and credential handling

Open **Sites** in the sidebar to add or edit a connection. The form supports:

- Custom Webhook or WordPress (GitHub remains a typed future platform).
- Name and HTTP(S) API URL.
- Webhook shared secret or WordPress `username:app_password`.
- Default tone, language, and default remote status (`draft` / `published`).
- Connection testing and delete confirmation.

Credential rules:

- `POST` and `PATCH` accept `authSecret`; every site response returns `authSecret: "••••••••"` and `hasSecret: true`, or `authSecret: null` and `hasSecret: false`.
- Leaving the edit-field blank or omitting `authSecret` preserves the existing credential.
- Sending `"authSecret": null` removes it.
- Raw credentials remain inside the repository/publisher layer and are redacted from upstream error messages before errors are persisted or returned.
- Masking protects API responses; it is not encryption at rest. Use HTTPS, Atlas access controls/encryption, and restricted database users in production.

### Sites API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/sites` | List safe, masked site DTOs |
| POST | `/api/sites` | Create a site |
| PATCH | `/api/sites/:id` | Update fields or rotate/remove credentials |
| DELETE | `/api/sites/:id` | Disconnect a site; articles/keywords are retained |
| POST | `/api/sites/:id/test` | Run a lightweight connectivity/auth check |

```bash
curl -X POST http://localhost:8787/api/sites \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "My Webhook",
    "platform": "webhook",
    "apiUrl": "https://hooks.example.com/autoblog",
    "authSecret": "replace-with-a-shared-secret",
    "defaultTone": "Professional",
    "language": "English",
    "defaultStatus": "draft"
  }'

curl -X PATCH http://localhost:8787/api/sites/SITE_ID \
  -H 'Content-Type: application/json' \
  -d '{"defaultStatus":"published"}'

curl -X POST http://localhost:8787/api/sites/SITE_ID/test
```

Connection tests return HTTP 200 with `{ "ok": boolean, "message": string }` for completed remote checks. Invalid site IDs and unsupported platforms use standard API errors.

## Webhook publishing

The Webhook adapter sends a `POST` to the exact configured `apiUrl` with:

- `Content-Type: application/json`
- `X-AutoBlog-Secret: <authSecret>` when configured

Payload format:

```json
{
  "id": "article-uuid",
  "title": "Article title",
  "slug": "article-title",
  "metaDescription": "SEO description",
  "contentHtml": "<p>Semantic article HTML</p><h2>Section</h2>",
  "faq": [{ "question": "Question?", "answer": "Answer." }],
  "tags": ["seo", "blogging"],
  "featuredImage": {
    "url": "https://images.pexels.com/photos/123/landscape.jpeg",
    "alt": "A calm workspace",
    "creditName": "Example Photographer",
    "creditUrl": "https://www.pexels.com/@example",
    "provider": "pexels"
  },
  "status": "published",
  "publishedAt": "2026-12-18T12:00:00.000Z"
}
```

`featuredImage` is included only when an image was found; older articles and disabled/failed lookups omit it, preserving the previous payload shape. `status` is `draft` or `published`. For remote drafts, `publishedAt` is still the workflow timestamp in the webhook payload, but the saved article's optional `publishedAt` field is cleared.

A successful receiver can return any 2xx status and optionally include:

```json
{ "id": "remote-post-123", "url": "https://example.com/posts/article-title" }
```

Top-level and nested `data.id` / `data.url` values are supported. Only HTTP(S) URLs are saved.

The connection test sends a lightweight event that receivers should recognize and avoid publishing:

```json
{ "test": true, "message": "AutoBlog AI connectivity check" }
```

It also includes `X-AutoBlog-Test: true` and the configured secret header.

## WordPress publishing

### 1. Create an Application Password

1. Sign in to WordPress as a user allowed to create and publish posts.
2. Open **Users → Profile → Application Passwords**.
3. Create a new application password and copy it.
4. In AutoBlog's site form, enter **`username:app_password`** as the credential. Spaces in the application password are allowed.

Do not use the account's normal login password. WordPress must have REST API access and Application Passwords enabled; use HTTPS in production.

### 2. Configure the site URL

Any of these forms is normalized by the adapter:

```text
https://example.com
https://example.com/wp-json
https://example.com/wp-json/wp/v2/posts
```

WordPress installations in a subdirectory are also supported, for example `https://example.com/blog`.

### 3. Test and publish

The connection test sends an authenticated `GET` to:

```text
{apiUrl}/wp-json/wp/v2/users/me?context=edit
```

Publishing sends an authenticated `POST` to:

```text
{apiUrl}/wp-json/wp/v2/posts
```

With Basic Auth (`base64(username:applicationPassword)`) and this body:

```json
{
  "title": "Article title",
  "slug": "article-title",
  "content": "<p>Semantic article HTML</p>",
  "excerpt": "SEO description",
  "status": "published"
}
```

The adapter reads WordPress's numeric `id` and `link` response fields and saves them as `externalPostId` and `publishedUrl`. Featured images do not alter this payload: no media upload, featured-media assignment, or extra WordPress scope is attempted. The metadata remains available locally and to Webhook receivers.

## Publish articles

Open an article in **Articles Library** or generate one, then use the **Publish article** bar:

1. Select a connected site.
2. Choose **Draft** or **Publish**.
3. Click **Publish Article**.

The endpoint is:

```bash
curl -X POST http://localhost:8787/api/articles/ARTICLE_ID/publish \
  -H 'Content-Type: application/json' \
  -d '{"siteId":"SITE_ID","status":"published"}'
```

`status` is optional and falls back to the site's `defaultStatus`. Newly generated articles always begin as local drafts; `defaultStatus` controls publishing, not whether an article was remotely published during generation.

Successful responses include `{ ok: true, message, article }`. The article can now contain:

```typescript
{
  status: "draft" | "published";
  publishedUrl?: string;
  externalPostId?: string;
  publishedAt?: string;
  publishError?: string;
}
```

Upstream failures return HTTP 502 with `{ ok: false, message, article, error }`. The article's previous status/metadata is preserved and a readable, secret-redacted `publishError` is saved. Successful publishing clears that error and stores the article ID on the related keyword; a published result moves it to `published`, while saving a remote draft returns it to `pending`. The completion marker prevents a later autopilot run from generating that keyword again.

## Other API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Returns `{ "status": "ok" }` independently of storage credentials |
| GET/POST | `/api/keywords` | List/add queued keywords with optional schedules and attempt budgets |
| POST | `/api/keywords/:id/retry` | Retry a failed keyword with a fresh attempt budget |
| GET | `/api/automation/runs` | List persisted autopilot run history |
| GET | `/api/automation/capabilities` | Read non-secret provider/model/image/storage/autopilot/JSON runtime state |
| GET | `/api/settings` | Read masked settings and editorial defaults |
| PUT | `/api/settings` | Update settings using AES-GCM encrypted write-only secrets |
| POST | `/api/settings/wordpress/test` | Test saved WordPress settings credentials |
| POST | `/api/automation/run` | Process a bounded manual batch |
| GET | `/api/articles` | List articles, newest first |
| GET | `/api/articles/:id` | Get one article |
| POST | `/api/articles/generate` | Generate and save a local draft with Groq and optional featured image |

Errors use:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Readable description"
  }
}
```

## Verification

```bash
npm run typecheck
npm test
npm run build
npm audit
```

- TypeScript is strict, including unused-code and indexed-access checks.
- Tests retain all previous coverage and add live runtime metadata, shared retrieval/rotation, recent-article prompt exclusions, manual/autopilot `editorialMeta`, settings defaults, AES-GCM round trips, missing/invalid keys, masked settings responses, secret preservation/removal, WordPress decryption/redaction, and MongoDB settings upserts. External HTTP services are mocked; no real credentials are required.
- API build runs `wrangler deploy --dry-run`; web build creates `apps/web/dist`.
- Current Wrangler/`unenv` releases can emit a non-fatal `whatwg-url` warning while bundling the optional official MongoDB driver. The dry-run succeeds; the Data API path does not instantiate that driver.

## Production Deployment Guide

### 1. Deploy `apps/api` to Cloudflare Workers

Use MongoDB for durable articles, keywords, and run history. From `apps/api`, configure the required secrets (Wrangler prompts for each value):

```bash
cd apps/api
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put ENCRYPTION_KEY
npx wrangler secret put CRON_SECRET
npx wrangler secret put MONGODB_DATA_API_URL
npx wrangler secret put MONGODB_DATA_API_KEY

# Optional featured images; configure only the selected provider:
npx wrangler secret put PEXELS_API_KEY
# npx wrangler secret put UNSPLASH_ACCESS_KEY
```

Generate `ENCRYPTION_KEY` with `openssl rand -base64 32` before running the secret command above, and store a backup. It is required for settings writes and WordPress settings tests; rotating it requires re-saving encrypted credentials.

For the official MongoDB driver instead of Data API, configure `MONGODB_URI` with `npx wrangler secret put MONGODB_URI` and attach a Hyperdrive binding. Do not confuse the non-secret `MONGODB_DATABASE` / `MONGODB_DATA_SOURCE` settings with credentials.

Set non-secret production values in `apps/api/wrangler.toml` or the Worker dashboard:

```toml
[vars]
STORAGE_DRIVER = "mongodb"
MONGODB_DATABASE = "ai_auto_blogging"
MONGODB_DATA_SOURCE = "Cluster0"
AUTOPILOT_ENABLED = "false" # Change to "true" only after target/cron checks.
AUTOPILOT_BATCH_SIZE = "1"
IMAGE_PROVIDER = "pexels"  # Or "unsplash" / "none".
ALLOWED_ORIGINS = "https://your-web-project.pages.dev"

[triggers]
crons = ["*/15 * * * *"]
```

Deploy and verify:

```bash
npx wrangler deploy
curl https://your-api.your-subdomain.workers.dev/api/health
curl https://your-api.your-subdomain.workers.dev/api/automation/capabilities
```

Confirm the capabilities response has the intended provider and `imagesActive` value. Set `AUTOPILOT_ENABLED=true` and redeploy only after Groq, durable storage, publishing targets, and the cron schedule have been tested. The trigger remains inert while the flag is false.

### 2. Deploy `apps/web` to Cloudflare Pages

`VITE_API_URL` is **build-time public configuration**, not a secret. Set it to the Worker's public HTTPS origin in the Pages build environment, then use:

- **Build command:** `npm run build --workspace @ai-blog/web`
- **Build output directory:** `apps/web/dist`
- **Root directory:** repository root
- **Production environment variable:** `VITE_API_URL=https://your-api.your-subdomain.workers.dev`

Alternatively, build and deploy from the repository root:

```bash
VITE_API_URL=https://your-api.your-subdomain.workers.dev \
  npm run build --workspace @ai-blog/web
npx wrangler pages deploy apps/web/dist --project-name ai-auto-blogging-web
```

Add the resulting Pages origin (and any custom production domain) to the Worker's `ALLOWED_ORIGINS`, then redeploy the API. Never put `GROQ_API_KEY`, `ENCRYPTION_KEY`, `MONGODB_*`, `CRON_SECRET`, `PEXELS_API_KEY`, or `UNSPLASH_ACCESS_KEY` in Pages/`VITE_*` settings.

### 3. Launch checklist

- Run `npm run typecheck`, `npm test`, `npm run build`, and `npm audit` before each release.
- Apply the MongoDB indexes above, including the Phase 3 unique-index upgrade note.
- Verify masked Sites and Settings responses, saved WordPress connection tests, duplicate 409s, image attribution, editorial metadata/rotation, and live runtime badges in the deployed dashboard.
- Keep cron disabled until publishing targets are intentional; use a small batch and inspect run history before increasing it.
- WordPress does not upload featured media; Webhook receivers should preserve attribution and use the stable article ID for idempotency.
- Add user authentication/authorization, rate limiting, and an outbound URL/SSRF allowlist before exposing the dashboard or automation endpoint to untrusted users.
- Site deletion retains articles/keywords, and GitHub remains a typed future platform without a publishing adapter in Phase 4.
