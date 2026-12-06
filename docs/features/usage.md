# Usage counts

**Where:** `POST /api/usage`, and `pnpm --filter web usage` to read the counts · **Code:**
`apps/web/src/lib/usage/`, `apps/web/src/app/api/usage/route.ts` · **Status:** built; checked on a
local server. Not deployed, and no store is configured yet

**For:** the team, to see whether anyone uses Bearer, and anyone asking what the site records about
them.

## What it is

Bearer counts how many times each step of its funnel happens per day. That is all it counts. The
chain already shows every vault and hand-over; it can't show how many people opened the site,
started to create a vault and stopped, or opened a link.

## What a count is

One name from a fixed list of 13, and the UTC day:

| Name | Counted when |
|---|---|
| `visit` | The site is opened, once per tab |
| `wallet_connected` | A wallet signs in |
| `create_opened` | The create page is opened, once per tab |
| `vault_created` | A vault is created |
| `vault_transferred` | A vault is handed to an account |
| `link_sent` | A vault is moved into a new link |
| `link_opened` | A link is opened, once per tab |
| `link_passed_on` | A link's holder moves the vault into a new link |
| `seal_broken` | A vault is opened with its first withdrawal |
| `vault_listed`, `vault_bought` | A market listing, a sale |
| `loan_requested`, `loan_funded` | A loan request, a loan |

## What a count can't carry

- **No account, vault number, address or page.** The whole request body is the event's name. The
  route refuses anything that isn't exactly a name on the list, so there's no field to put more in.
- **No link key.** A page's address is never sent, so a key in it can't be either.
- **No cookie and no visitor id.** Two counts can't be tied to the same person.
- **Nothing from the request is kept.** The caller's address is used in memory to slow down junk,
  as on the NEAR AI routes, and isn't stored or logged.
- **No third party.** The browser talks only to Bearer's own server.
- **Not if you've asked not to be tracked.** A browser that sends Do Not Track or Global Privacy
  Control isn't counted.
- **Not in the simulated demo.**

`apps/web/src/lib/__tests__/usage.test.ts` pins each of these down.

## Where counts are kept

- **With a store:** one Redis hash per day (`bearer:usage:YYYY-MM-DD`), a field per event, reached
  over REST. Vercel's KV integration (Upstash) sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`;
  `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` work too.
- **Without one:** a count is only a line in the server's log, `{"bearer_usage":"visit","day":"…"}`,
  kept as long as the host keeps logs.

`pnpm --filter web usage [days]` prints a row per day from the store. It only reads.

## Limits

- **Counts are rough.** A blocked request, a closed tab or a store that's down loses a count. A
  script can add false ones, up to the rate limit.
- **They don't say who.** A visit by the team counts like any other. The chain says which accounts
  hold vaults ([demo data](demo-data.md) lists Bearer's own).
- **One visit per tab,** so a person with three tabs is three visits.
