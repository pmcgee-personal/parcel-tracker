# parcel-tracker

A personal shipment tracking dashboard for inbound and outbound packages. Built as a serverless application on AWS using SAM, it ingests real carrier webhook events, stores a full event timeline, shows how each carrier's delivery estimate has moved over time, and serves a password-protected React dashboard through CloudFront at a custom domain.

---

## Overview

This project was built as a learning project and personal tool, combining real ShipStation webhook payloads with AWS serverless infrastructure. It lets you register tracking numbers, receive live carrier updates, and view the full event history for every shipment.

**Stack:**

- AWS Lambda (Node.js 24.x) — five handlers (webhook, track, list, delete, monitor-staleness) sharing a small `src/lib` of helper modules
- Amazon API Gateway — REST API with an API key + usage plan on the `/track` routes, RSA signature verification on `/webhook`, and CORS limited to the dashboard's origin
- Amazon DynamoDB — two on-demand (`PAY_PER_REQUEST`) tables, `Shipments` and `Events`, with point-in-time recovery
- AWS Secrets Manager — stores the ShipStation API key
- Amazon S3 + CloudFront + Route 53 — private bucket served through CloudFront at a custom domain, with HTTPS redirect, a basic-auth login and security headers
- Amazon SNS + CloudWatch — email alerts when a handler errors, the API returns 5XX, or the staleness monitor stops running
- ntfy — push notifications to your phone
- React + Vite + Tailwind CSS v4 — responsive single-page dashboard, set in Geist and Geist Mono
- Tests: Node's built-in runner for the backend (`node --test`), Vitest + React Testing Library for the frontend
- GitHub Actions — tests, lint and template checks on every pull request; deploy on every push to `main`, authenticating to AWS with OIDC

## Key Features

- **Unified dashboard**: Inbound and outbound shipments in one table, with a quiet status dot, direction icon and carrier name (USPS, UPS, FedEx) for each.
- **Delivery estimate drift**: When a carrier moves its delivery estimate, the dashboard shows the current date with the original one underneath ("was Dec 9"), plus an indicator for delayed, early, changed or passed estimates. Delivered shipments show how the actual date compared with the original promise. Click the indicator for the full trail of dates.
- **Paginated listing**: The 10 most recently active shipments first, with Previous/Next paging through the rest.
- **Expandable timelines**: Click a shipment to see its full event history and geographic routing, sortable newest or oldest first.
- **Quick registration**: Add a tracking number (USPS, UPS, FedEx) from the control panel.
- **Safe deletion**: Delete is offered only for shipments that have not reached delivery (Not Yet In System, Accepted, In Transit). The backend decides this and tells the UI; it also enforces the rule when the delete request arrives. Deleting also stops webhook tracking at ShipEngine.
- **Real-time webhooks**: Carrier push events update both tables and the dashboard.
- **Push notifications**: Delivered, exception and out-for-delivery events, plus a warning when an active shipment has had no events for 48 hours.

---

## Architecture

```
Carrier / ShipStation
        │
        ▼
  POST   /webhook             ──►  WebhookFunction  ──►  Events table (timeline)
                                                    ──►  Shipments table (latest status)
                                                    ──►  ntfy push (delivered / exception / out for delivery)

  POST   /track               ──►  TrackFunction    ──►  Fetches initial status via ShipStation API
                                                    ──►  Writes to both tables

  GET    /track               ──►  ListFunction     ──►  Reads Shipments table (sorted, paged)
                                                    ──►  Reads Events for the shipments on that page
                                                    ──►  Adds canDelete to each shipment

  DELETE /track/{trackingNumber} ─► DeleteFunction  ──►  Checks the delete rule
                                                    ──►  Stops webhook tracking at ShipEngine
                                                    ──►  Removes the shipment and its events

  EventBridge schedule (every 6 h) ► MonitorStalenessFunction ──► ntfy push for stale shipments

  Viewer ──► Route 53 ──► CloudFront (basic auth) ──► private S3 bucket ──► Frontend dashboard

  CloudWatch alarms ──► SNS topic ──► email
```

---

## Project Structure

```
parcel-tracker/
├── .github/
│   ├── workflows/
│   │   ├── test.yml         # Pull request checks: backend tests, frontend lint/test/build, template lint
│   │   └── deploy.yml       # Push to main: tests, SAM deploy, frontend deploy, smoke test
│   └── dependabot.yml       # Weekly dependency update PRs
├── events/                  # Sample JSON payloads for local Lambda testing
├── frontend/                # React/Vite/Tailwind SPA dashboard
│   ├── src/
│   │   ├── components/
│   │   │   ├── ShipmentForm.jsx      # Add tracking form + refresh button
│   │   │   ├── ShipmentCard.jsx      # One shipment row + expand toggle + delete button
│   │   │   ├── EventTimeline.jsx     # Tracking events table
│   │   │   └── icons.jsx             # One outline icon set (16px, 1.5 stroke)
│   │   ├── hooks/
│   │   │   └── useShipments.js       # Everything that talks to the API: list, add, delete
│   │   ├── utils/
│   │   │   ├── timeUtils.js          # Time formatting helpers
│   │   │   ├── sanitize.js           # Input sanitising for the add form
│   │   │   └── shipmentHelpers.js    # Status dot, carrier names, estimate drift logic
│   │   ├── App.jsx                   # Main container: table, pagination, delete dialog
│   │   ├── DriftIndicator.jsx        # Delivery date drift indicators
│   │   ├── index.css                 # Tailwind import + design tokens (colours, fonts, motion)
│   │   └── main.jsx                  # Vite entry point (loads the fonts)
│   └── package.json
├── src/
│   ├── handlers/
│   │   ├── webhook/             # Ingests carrier tracking updates (POST /webhook)
│   │   ├── track/               # Registers a new tracking number (POST /track)
│   │   ├── list/                # Returns one page of shipments, newest activity first (GET /track)
│   │   ├── delete/              # Deletes a shipment and stops its webhook (DELETE /track/{trackingNumber})
│   │   └── monitor-staleness/   # Scheduled check for shipments with no recent events
│   └── lib/                     # Shared helpers used by the handlers
│       ├── ddb.js               #   DynamoDB client, table names, scan/query/batchWrite helpers
│       ├── batch.js             #   SDK-free BatchWrite chunking/retry logic
│       ├── dynamodbRetry.js     #   Retry + error classification for DynamoDB calls
│       ├── operationTracker.js  #   Tracks the outcome of each step in a webhook request
│       ├── events.js            #   Events-table item builder, de-duplication
│       ├── dates.js             #   Timezone-aware date helpers
│       ├── deleteRule.js        #   The one place that decides if a shipment can be deleted
│       ├── http.js              #   Response headers, request ids, the allowed CORS origin
│       ├── fetchWithRetry.js    #   Retry with backoff for ShipEngine calls
│       ├── secrets.js           #   ShipStation API key from Secrets Manager (cached)
│       ├── ntfy.js              #   Push sender (returns true only when delivered)
│       ├── notifications.js     #   Push notification wording
│       └── verifyShipEngineSignature.js  # RSA webhook signature verification
├── test/                    # Backend unit tests (node --test)
├── .env.example             # Environment variables, documented
├── .gitignore
├── package.json             # Root: backend test script (no runtime deps)
├── samconfig.toml           # SAM deployment configuration
└── template.yaml            # AWS SAM infrastructure definition
```

---

## DynamoDB Tables

### `Shipments`

Stores high-level shipment details: carrier, direction, status, delivery estimate and its history, ship and delivery dates, and the time of the last event.

| Attribute        | Type   | Role        |
| ---------------- | ------ | ----------- |
| `trackingNumber` | String | Primary key |

### `Events`

Stores the full timeline of tracking events per shipment.

| Attribute        | Type   | Role          |
| ---------------- | ------ | ------------- |
| `trackingNumber` | String | Partition key |
| `occurredAt`     | String | Sort key      |

Both tables use on-demand billing, have point-in-time recovery enabled, and have `DeletionPolicy: Retain`, so they survive stack teardown. Nothing expires automatically: all history is kept for later analysis.

---

## API Endpoints

All endpoints are available under the API Gateway `Prod` stage. URLs are printed in the stack outputs after deployment.

| Method | Path                      | Function        | Description                                   | Auth                     |
| ------ | ------------------------- | --------------- | --------------------------------------------- | ------------------------ |
| POST   | `/webhook`                | WebhookFunction | Ingests a carrier tracking event              | ShipEngine RSA signature |
| POST   | `/track`                  | TrackFunction   | Registers a new tracking number               | API key (`x-api-key`)    |
| GET    | `/track`                  | ListFunction    | Returns one page of shipments, with events    | API key (`x-api-key`)    |
| DELETE | `/track/{trackingNumber}` | DeleteFunction  | Deletes a shipment that has not yet delivered | API key (`x-api-key`)    |

### List response

`GET /track` accepts `page` (default 1) and `pageSize` (default 10, maximum 50). It returns:

```json
{
  "shipments": [
    {
      "trackingNumber": "…",
      "statusCode": "IT",
      "canDelete": true,
      "events": []
    }
  ],
  "pagination": { "page": 1, "pageSize": 10, "totalItems": 42, "totalPages": 5 }
}
```

`canDelete` is computed by the backend from `src/lib/deleteRule.js`. The dashboard shows the Delete button only when it is `true`, so a missing field hides the button.

### Authentication and access

- **`/webhook`** verifies the `x-shipengine-rsa-sha256-*` signature headers against ShipEngine's published JWKS (`https://api.shipengine.com/jwks`). Requests with missing or invalid signatures, or timestamps more than 5 minutes old, are rejected. For local testing with unsigned payloads, set `WEBHOOK_VERIFY_DISABLED=true` (local only, never in a deployment). The webhook route also has its own stage-level throttle.
- **`/track`** (GET, POST and DELETE) requires an API key, enforced by an API Gateway usage plan that also throttles and quota-limits requests to protect the paid ShipEngine quota. The key is generated on deploy and exposed by ID through the `ApiKeyId` stack output.
  - **CI deploys**: handled automatically. The workflow reads `ApiKeyId` from the stack, resolves the value, and builds the frontend with `VITE_API_KEY`.
  - **Local use**: fetch the value once with:

    ```bash
    aws apigateway get-api-key \
      --api-key <ApiKeyId-from-stack-output> \
      --include-value --query value --output text
    ```

  The key is built into the JavaScript bundle, so anyone who can log in to the dashboard can see it. It is an abuse and throttle control, not a true secret.

- **CORS** allows exactly one browser origin: `https://wismo.mcgeestudios.com`. It is set in `template.yaml` (Globals > Api > Cors) and in `src/lib/http.js`, and `test/cors-origin.test.js` fails if the two disagree.
- **The dashboard** sits behind a basic-auth login enforced by a CloudFront Function, with the credentials injected from the `SiteUsername` and `SitePassword` deploy parameters. The S3 bucket is private and reachable only through CloudFront. Responses carry HSTS, `nosniff` and `X-Frame-Options: DENY` headers.

---

## Frontend

The React frontend is organised into small, focused pieces:

```
App.jsx (container: table, pagination, delete dialog)
├── useShipments (hook): list, add and delete calls, page and error state
│
├─ ShipmentForm
│  └─ Inputs (tracking, carrier, service level, source, direction), refresh button, messages
│
└─ ShipmentCard (one per shipment on the current page)
   ├─ Tracking number (mono), carrier and service level
   ├─ Direction icon, status dot and label
   ├─ DriftIndicator: estimated and delivered dates with "was …" and a trail tooltip
   ├─ Expand toggle, Delete button (only when canDelete is true)
   │
   └─ EventTimeline (expanded row): events table with timestamps, descriptions, locations
```

### Design decisions

- **State**: server data and API calls live in `useShipments`; `App.jsx` owns what is on screen (expanded rows, the delete dialog). Components receive data and callbacks as props.
- **Delete rule lives in one place**: the backend. The UI trusts `canDelete` and never re-derives it from the status.
- **Responsive**: mobile-first with `sm:`, `md:`, `lg:` and `xl:` breakpoints. Less important columns (label created, last activity) appear from `xl`. The expanded timeline stays at the left edge of the card, and its events table scrolls sideways on narrow screens.

### Visual design

The interface follows the [unslop](https://github.com/heydamir/unslop) design skill by Damir Sokolovsky (@heydamir), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The tokens live in `frontend/src/index.css` as Tailwind `@theme` values.

- **Surfaces**: one graphite ramp (`deep`, `page`, `card`, `raised`) with a hairline `line` border. There are three text roles: `fg`, `fg-2` and `fg-3`.
- **Colour carries meaning only**: one warm accent (packing-tape amber) marks what needs attention (out for delivery, a changed or passed estimate); green and red are outcomes (delivered, delayed or exception).
- **Type**: Geist for text and Geist Mono for tracking numbers and timestamps, both bundled through Fontsource (no external font requests). Sentence case throughout, weights 400 to 600, tabular figures for dates and numbers.
- **Shape and motion**: 8–10px radius on controls, 12–16px on cards. One easing curve and one 150 ms duration for every transition. Nothing animates unless it is live.
- **Icons**: one outline set in `components/icons.jsx`.
- **Focus**: every focusable element shows the same accent ring on keyboard focus.

---

## Prerequisites

- [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-install.html)
- [Node.js 24](https://nodejs.org/en/)
- [Docker](https://hub.docker.com/search/?type=edition&offering=community) (for `sam build --use-container` and local testing)
- An AWS account with appropriate IAM permissions
- A ShipStation API key stored in AWS Secrets Manager under `ParcelTracker/ShipStationApiKey`
- A Route 53 hosted zone for your domain, and an ACM certificate in `us-east-1` that covers the dashboard's domain name

---

## Deployment

### CI/CD (the normal route)

Pushing to `main` runs `.github/workflows/deploy.yml`, which performs, in order:

1. **Backend tests** (`node --test`): a gate; a failing test stops the deploy.
2. **Frontend dependency audit** (`npm audit --audit-level=high`) and **frontend tests** (Vitest): also gates.
3. **AWS sign-in with OIDC**: the workflow assumes the `parcel-tracker-github-actions` IAM role. No long-lived AWS keys are stored in GitHub.
4. **`sam build --use-container` + `sam deploy`** to the `parcel-tracker-stack` stack, passing the deploy parameters below.
5. **Frontend lint, build and sync**: reads the stack outputs (`ListApiUrl`, `FrontendBucketName`, `CloudFrontDistributionId`, `ApiKeyId`), resolves the API key value, builds the SPA with `VITE_API_BASE_URL` and `VITE_API_KEY`, syncs `dist/` to S3, and invalidates CloudFront.
6. **Smoke test**: confirms the dashboard refuses anonymous visitors (401), loads with the login (200), that the bucket is not publicly readable (403), and that the API answers with the key.

Every pull request into `main` runs `.github/workflows/test.yml`: backend tests, frontend lint + tests + build, and `cfn-lint` on `template.yaml`.

**Deploy configuration**

| Kind     | Name                   | Used for                                               |
| -------- | ---------------------- | ------------------------------------------------------ |
| Secret   | `NTFY_URL`             | ntfy channel URL for push notifications                |
| Secret   | `ALERT_EMAIL`          | Address that receives CloudWatch alarm emails          |
| Secret   | `SITE_USERNAME`        | Dashboard login user name                              |
| Secret   | `SITE_PASSWORD`        | Dashboard login password (12–64 characters)            |
| Variable | `AWS_ACCOUNT_ID`       | Builds the role ARN for OIDC sign-in                   |
| Variable | `SITE_CERTIFICATE_ARN` | ACM certificate (us-east-1) for the dashboard's domain |

### First-time deploy by hand

```bash
sam build
sam deploy --guided
```

The `--guided` flag walks you through stack name, region, IAM capability and parameter prompts. Answers are saved to `samconfig.toml`, so later deploys just need:

```bash
sam build && sam deploy
```

### Deploy the frontend by hand

After deploying the backend, build the frontend (injecting the API base URL and key from the stack outputs) and upload the built `dist/` to the S3 bucket:

```bash
cd frontend
API_URL=$(aws cloudformation describe-stacks --stack-name parcel-tracker-stack --query "Stacks[0].Outputs[?OutputKey=='ListApiUrl'].OutputValue" --output text)
API_KEY_ID=$(aws cloudformation describe-stacks --stack-name parcel-tracker-stack --query "Stacks[0].Outputs[?OutputKey=='ApiKeyId'].OutputValue" --output text)
API_KEY=$(aws apigateway get-api-key --api-key "$API_KEY_ID" --include-value --query value --output text)

npm ci
VITE_API_BASE_URL=$API_URL VITE_API_KEY=$API_KEY npm run build
aws s3 sync dist/ s3://<FrontendBucketName> --delete
aws cloudfront create-invalidation --distribution-id <CloudFrontDistributionId> --paths "/*"
```

Stack outputs include `FrontendBucketName`, `CloudFrontDistributionId`, `CloudFrontDomainName`, `ApiKeyId`, `ListApiUrl`, `TrackApiUrl` and `WebhookApiUrl`.

---

## Local Development & Testing

### Backend setup

Build locally:

```bash
sam build
```

Create an `env.json` for local Lambda testing (disables webhook signature verification):

```json
{
  "WebhookFunction": {
    "WEBHOOK_VERIFY_DISABLED": "true"
  },
  "TrackFunction": {},
  "ListFunction": {}
}
```

Invoke a function with a test event:

```bash
sam local invoke WebhookFunction --event events/event.json --env-vars env.json
sam local invoke TrackFunction --event events/event.json
```

Start the full API locally on port 3000:

```bash
sam local start-api --env-vars env.json
```

Test with curl:

```bash
curl -X POST http://localhost:3000/webhook -H "Content-Type: application/json" -d @events/event.json
curl http://localhost:3000/track
```

> **Note:** `WEBHOOK_VERIFY_DISABLED=true` is for local testing only. Never set it in a deployment, or the webhook will accept unsigned (forged) requests.

### Backend tests

The shared `src/lib` modules and the Lambda handlers are covered by unit tests using Node's built-in test runner (no dependencies to install):

```bash
npm test        # or: node --test
```

These run on every pull request and again as a gate before every deploy. Test files:

- `batch.test.js` — BatchWrite chunking and retry logic
- `dates.test.js` — timezone-aware date utilities
- `events.test.js`, `event-fields.test.js` — event item builder and the fields the list returns
- `fetchWithRetry.test.js` — retry with backoff
- `http.test.js`, `response-headers.test.js`, `cors-origin.test.js` — request helpers, exact response headers, and the single allowed CORS origin
- `verifyShipEngineSignature.test.js` — RSA signature verification
- `webhook-handler.test.js`, `webhook-handler-behavior.test.js` — retry classification, and a golden-master test that runs 20 webhook scenarios
- `list-handler.test.js` — pagination, newest-first sorting and `canDelete`
- `delete-rule.test.js`, `delete-handler.test.js` — the delete rule and the delete endpoint
- `monitor-staleness.test.js` — stale shipment detection and notifications
- `notifications.test.js`, `ntfy.test.js`, `ops-notification-wording.test.js` — push wording and sender
- `shipmentHelpers.test.mjs` — the frontend's estimate-drift logic, run under Node

> **Naming gotcha:** `node --test` runs every file named `*.test.js` anywhere in the repo, frontend included. Frontend tests must be named `*.test.jsx`, which Vitest runs and `node --test` skips. A frontend test named `.test.js` fails the backend job.

### Frontend development

The frontend uses Vite for fast rebuilds and HMR:

```bash
cd frontend
npm install          # first time only
npm test             # Vitest + React Testing Library
npm run lint
npm run build        # compiles to dist/
npm run preview      # serve the build locally
```

Frontend tests live next to the code (`App.test.jsx`, `App.list.test.jsx`, `DriftIndicator.test.jsx`, `utils/shipmentHelpers.test.jsx`). They match on accessible names and visible text, so changing button labels or headings means updating them.

`npm run dev` starts on `http://localhost:5173`, but the deployed API only allows requests from `https://wismo.mcgeestudios.com`, so the browser will block them from localhost. To see the dashboard running locally, point `VITE_API_BASE_URL` at a mock API that sends permissive CORS headers, or temporarily allow the localhost origin in a test deployment. Copy `.env.example` for the variable names; never deploy with a widened origin.

---

## Secrets

The TrackFunction and DeleteFunction read the ShipStation API key from AWS Secrets Manager. Before deploying, create the secret:

```bash
aws secretsmanager create-secret \
  --name "ParcelTracker/ShipStationApiKey" \
  --secret-string '{"ShipStationApiKey":"your-key-here"}'
```

The Lambdas are granted `AWSSecretsManagerGetSecretValuePolicy` scoped to this exact secret.

---

## Push Notifications

The system sends push notifications through [ntfy](https://ntfy.sh/). Wording differs by direction so inbound and outbound parcels are distinguishable on a lock screen.

### Immediate notifications (webhook)

The webhook handler sends a push on delivery, exception and out-for-delivery events.

- **`NtfyUrl`** — the ntfy channel URL, a CloudFormation parameter (`NoEcho`), injected from the `NTFY_URL` GitHub secret in CI.
- **`APP_TIMEZONE`** — decides the calendar day for the once-per-day out-for-delivery de-duplication (default `America/Los_Angeles`, set in `template.yaml`). Lambda runs in UTC, so this stops a late-evening event from being attributed to the next day.
- **Out-for-delivery detection** uses ShipEngine's normalised `status_detail_code === "OUT_FOR_DELIVERY"`. No carrier description text matching is used.

### Stale shipment notifications (scheduled)

`MonitorStalenessFunction` runs every 6 hours (`cron(0 */6 * * ? *)` in `template.yaml`) and looks for shipments with no events for 48 hours or more. It sends one push listing their tracking numbers.

- Only **active statuses** are checked: accepted, in transit, exception. Delivered and cancelled shipments are skipped.
- A **24-hour cooldown** avoids spam. `lastStaleNotificationAt` is only stamped after a _confirmed successful_ ntfy send, so a failed send is retried on the next run instead of silently going quiet.
- ntfy header values (`Title`, `Priority`, `Tags`) must stay ASCII/Latin-1, because HTTP headers cannot carry emoji. Put emoji in the message body. (A `Title` containing an emoji once broke every stale-shipment push for a week; a regression test in `test/monitor-staleness.test.js` guards against it.)

### Delete failures

If ShipEngine refuses to stop tracking when a shipment is deleted, `DeleteFunction` sends a push so the orphaned webhook can be cleaned up.

---

## Monitoring & Troubleshooting

### Alarms

An SNS topic (`parcel-tracker-alerts`) emails the address given as `AlertEmail`. The alarms are:

- one per function (webhook, track, list, delete, monitor-staleness) that fires on a Lambda error or a logged `ERROR`
- API Gateway returning any 5XX response
- the staleness monitor not having been invoked in 12 hours

### CloudWatch logs

Tail live Lambda logs from the command line:

```bash
sam logs -n WebhookFunction --stack-name parcel-tracker-stack --tail
sam logs -n TrackFunction --stack-name parcel-tracker-stack --tail
sam logs -n ListFunction --stack-name parcel-tracker-stack --tail
sam logs -n DeleteFunction --stack-name parcel-tracker-stack --tail
sam logs -n MonitorStalenessFunction --stack-name parcel-tracker-stack --tail
```

### Common issues

**Webhook signature verification fails:**

- Ensure `WEBHOOK_VERIFY_DISABLED` is not set in production.
- Check that ShipEngine is configured to post to the correct endpoint (`WebhookApiUrl`).

**API requests return 403:**

- Confirm the API key is valid: `aws apigateway get-api-key --api-key <ApiKeyId> --include-value --query value --output text`.
- Verify the key is sent in the `x-api-key` header.
- Check that the usage plan quota (1,000 requests a day) has not been used up.

**Frontend shows "Could not load shipments":**

- Make sure you are using the dashboard at `https://wismo.mcgeestudios.com`. The API allows only that origin, so the old CloudFront domain and `localhost` will fail with a CORS error.
- Check the Network tab for the `track` request and its status.
- Check the Lambda logs for ListFunction.
- Ensure the DynamoDB tables have data (webhook events were processed).

**Delete button is missing on a shipment:**

- Delete is offered only when the status is Not Yet In System, Accepted or In Transit. Once a shipment is out for delivery, delivered or in exception, the API reports `canDelete: false`.

**Stale shipment notifications not received:**

- Confirm `NTFY_URL` is set and the ntfy channel is reachable.
- Check that at least one shipment has a status of accepted, in transit or exception with no events for 48 hours or more.
- Check whether the 24-hour cooldown is active for that shipment.
- Look in the `MonitorStalenessFunction` logs for `Error sending ntfy notification`.

**Deploy fails after merging:**

- Check the Actions run for the first failing step. A backend test failure usually means a `*.test.js` file landed in `frontend/` (see the naming gotcha above).

---

## Cleanup

To tear down the stack (the DynamoDB tables are retained by design):

```bash
sam delete --stack-name parcel-tracker-stack
```

To also remove the tables, delete them manually in the AWS Console or with the CLI after the stack is gone.

---

## Credits

- Interface design follows the [unslop](https://github.com/heydamir/unslop) skill by Damir Sokolovsky (@heydamir), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Typefaces: [Geist and Geist Mono](https://vercel.com/font) by Vercel, bundled through [Fontsource](https://fontsource.org/), licensed under the SIL Open Font License 1.1.

---

## Background

This project grew out of a broader interest in connecting ShipStation's webhook infrastructure to a real tracking UI. It was built incrementally as a learning exercise in AWS SAM, serverless patterns and API integration, with real ShipStation payloads used during development.
