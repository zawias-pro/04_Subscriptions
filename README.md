# 04_Subscriptions

Online-only PWA for a subscription register, upcoming and past payments, a
payment register with every `zapłacono` event, manually entered exchange rates
and remote MCP control. The app is split into tabs for upcoming payments, past
payments from the last 30 days, the payment register, the register, rates and
API tokens. React and Vite frontend, PocketBase backend with per-user API rules
and SQLite data in `pb_data`, and a Node MCP server exposed at `/mcp`. Entries
of type `subskrypcja` (subscriptions) settle automatically when due by the
PocketBase cron job `auto_pay_subscriptions` every 5 minutes; the manual
`Zapłacone` action and the payment register apply to invoices and annual fees.
Every payment event can be edited or deleted by its owner.

Each user creates personal API tokens in the `API` tab. A token is shown once,
stored only as a SHA-256 hash and grants full access to that user's account.
Clients call the remote MCP endpoint `https://04-subscriptions.zepec.eu/mcp`
with `Authorization: Bearer <token>`; the same operations are available as MCP
tools for subscriptions, payments and exchange rates. PocketBase REST remains
protected by per-user rules and the short-lived session token obtained from the
personal token.

Preset currencies are PLN, EUR and USD, and every account can add custom
three-letter currency codes (for example CZK) with a manual rate. Every account
starts with EUR as the base currency and can switch it in the `Kursy walut` tab.
Rates are stored per user in `currency_rates` relative to the current base
currency; switching the base currency rebases the saved rates instead of
clearing them. A rate used by any subscription cannot be removed.

## Development

```sh
podman compose up --build
```

Frontend: http://127.0.0.1:5178
PocketBase API: http://127.0.0.1:8090/api
PocketBase admin dashboard: http://127.0.0.1:8090/_/

Both dev ports are bound to `127.0.0.1` and are not exposed on the LAN.

Create the local PocketBase superuser:

```sh
podman compose exec pocketbase /pb/pocketbase superuser create admin@example.com 'REPLACE_WITH_STRONG_PASSWORD' --dir=/pb/pb_data
```

Sign in at http://127.0.0.1:8090/_/ and create a user in the `users`
collection; public signup is closed by migration. Then sign in to the app with
that user's email and password.

Local verification without containers:

```sh
npm run lint && npm test && npm run build
```

`pb_data/` is ignored and owns the live local database. Schema changes belong
in `pb_migrations/`.

## Releases

Push a semantic version tag, for example `0.1.0`. The workflow runs lint, tests
and build, then publishes two `linux/amd64` images to GHCR:

- `ghcr.io/zawias-pro/04-subscriptions-frontend:<version>`
- `ghcr.io/zawias-pro/04-subscriptions-pocketbase:<version>`
- `ghcr.io/zawias-pro/04-subscriptions-mcp:<version>`

There are no floating tags. Production deployment pins the version and commit
in the Zepec Ansible repository and runs `installation/compose.yml`.

## Out of scope for the PoC

Push reminders, background jobs, an audit log of subscription edits, automatic
NBP rates, offline editing, data backups. The UI is served live from PocketBase;
the service worker caches only the application shell.
