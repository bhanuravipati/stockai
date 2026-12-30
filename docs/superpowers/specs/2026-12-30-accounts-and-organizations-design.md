# Accounts, organizations and roles

Status: draft, waiting for approval. Nothing is built.

## Why
The product has no accounts: anyone who opens it sees every saved report, and saved lists live in one browser. It is to serve
two kinds of customer: people on their own (retail investors and anyone else), and companies whose staff work together.

## Who there is
| Kind | How the account starts | Works in |
|---|---|---|
| **Individual** | Signs up alone, open to anyone | Their own private space |
| **Operator** | Invited by their organization's admin | The organization's space |
| **Admin** | Invited by the super admin | The organization's space |
| **Super admin** | Made once with a command on the server, never from a page | The control pages |

- One sign-in page for all. After signing in, each lands where they belong.
- One account per email. An individual invited to an organization keeps their account and private space, and switches
  between the two in the account menu. A person belongs to at most one organization.
- An individual's private reports are never visible to the organization they join.

## What each may do
| | Super admin | Admin | Operator | Individual |
|---|---|---|---|---|
| Create, pause or limit an organization | yes | | | |
| Invite or remove | admins | operators | | |
| Pause an individual | yes | | | |
| See usage | everyone's | their organization's | their own | their own |
| Read saved reports | no | the organization's | the organization's | their own |
| Run AI research | no | within the limit | within the limit | within the limit |
| Delete reports | no | any of the organization's | their own | their own |

Not signed in: the home page, lessons, company search and company pages stay open, so people can try the product before
signing up. Reports, portfolio, saved screens and every AI run need an account.

## Flows
1. **Individual:** Sign up (Google, or name, email and password) > email confirmed > home page with their name in the header.
2. **Organization:** "For companies: request access" form > super admin sees the request > creates the organization > the admin
   opens the invite link, sets a password > Team page.
3. **Operator:** the admin invites by email > link > sets a password > home page, in the organization's space.
4. **Forgotten password:** a link by email. Until email is set up, only the super admin can make one.
5. **Pausing** an organization or person signs them out everywhere. Their data is kept.

Invite links work once, for 7 days, and only for the email they were made for.

## Limits, so that free stays affordable
AI research costs about $0.19 a company on Haiku. With open sign-up, one person could make many accounts, so:
- No AI run before the email is confirmed (Google confirms it by itself).
- Starting limits a month, all changed by the super admin: 20 companies for an organization, 2 for an individual.
- One total for the whole product a month. When it is reached, AI runs pause and everything else goes on.
- Every run is recorded with who and which space, from the first day, so paid plans can come later.

## Screens
In the product's own look: dark theme, `SiteHeader`, `Card`, `Table`, the home page's blue-violet glow and grid.
- `/sign-in`, `/sign-up` (individual; a line below leads companies to the request form), `/request-access`
- `/invite/[token]`, `/forgot-password`, `/reset-password`
- `/account`: name, password, usage, delete my account
- `/team` (admin): people, invites, usage this month
- `/admin` (super admin): organizations, individuals, access requests, usage and the product's monthly total
- Account menu in the header: name, space (personal or organization), account, team or admin pages, sign out

## Approaches
1. **Better Auth in our own database (recommended).** Free, MIT. Has organizations, roles, invitations, Google sign-in and
   limits on sign-in tries. We build the screens.
2. **A hosted service such as Clerk.** Ready screens, but customers' details sit with another company, and cost grows with users.
3. **Writing our own.** Most work and most risk; the Next.js guide advises a library.

## How it is built
- Every page and API route checks the session and space **on the server**, through one shared module. `proxy.ts` only redirects.
  Hiding a button is never the check. A test fails when an API route has not said who may use it.
- `PickRun`, `PickReport`, `HealthReport`, `EquityReport` and `SentimentReport` get an owner: a person or an organization.
  Uploaded documents and the Python run folders are read only through the owner's run. Market data stays shared.
- Today's reports move to a first organization for the owner of the product. Nothing is deleted.
- Portfolio, screens, chats and lesson progress move from the browser to the account at first sign-in, after asking.

## Order
1. Accounts, sign-in, sign-up, roles, and the server checks
2. Super admin and Team pages, requests and invitations
3. Owners on reports and documents; moving what exists
4. Limits, usage and the monthly total
5. Browser-saved lists into the account

## Not now
Payment, more than one organization per person, sign-in with a company's own system, a phone app.

## Before the public can use it
- Hosting: AI runs work only on the owner's computer (`runAllowed`), and must move to a server with a queue.
- Email sending (free to start) or Google sign-in; open sign-up needs at least one of them.
- Advice on SEBI's rules, above all for retail investors and the name "Ready to Buy".
- Whether Yahoo's terms allow its data in a product offered to others.
- A privacy notice, consent at sign-up, and deleting an account, for India's data protection law.
