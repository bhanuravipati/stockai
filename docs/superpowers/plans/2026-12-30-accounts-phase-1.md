# Accounts, phase 1: sign-in, sign-up and the three organization roles

**Goal:** anyone can sign up; the super admin creates an organization and invites its admin; the admin invites operators.
**Spec:** `docs/superpowers/specs/2026-12-30-accounts-and-organizations-design.md` (approved 2026-12-30)
**Later, by the user's choice:** the look of the super admin and team panels, owners on reports, monthly limits, Google and email set-up.

## Decisions
- Better Auth 1.7.32 does identity only: passwords, sessions, Google, limits on tries. **Organizations are our own three tables**,
  because its organization plugin makes the creator a member, and the super admin must not be inside a customer's organization.
- The local database has no `_prisma_migrations` table, so `prisma migrate dev` may offer to reset it. Never run it here.
  The migration only adds tables and is applied with `prisma db execute`.
- `proxy.ts` checks the session in the database, not only the cookie. API routes are closed unless listed as open, so a new route
  is safe by default. The two upload routes are left out of it (it cuts bodies at 10 MB) and check for themselves.
- An invite link holds a random token; only its hash is saved. It works once, for 7 days, for one email.
- A super admin is made with `npm run make:super-admin -- EMAIL` on an account that already exists.

## Files
| File | Does |
|---|---|
| `lib/accounts/roles.ts` | Who may do what (pure) |
| `lib/accounts/access.ts` | Which pages and routes need an account; safe return address (pure) |
| `lib/accounts/auth-config.ts`, `auth.ts`, `auth-client.ts` | Better Auth |
| `lib/accounts/viewer.ts` | The signed-in person and their organization |
| `lib/accounts/store.ts` | Organizations, members, invites, requests |
| `lib/accounts/actions.ts` | Server actions; each checks the role itself |
| `proxy.ts`, `app/api/auth/[...all]`, `app/api/me` | The gate, sign-in routes, who am I |
| `app/(accounts)/*` | The pages |

## Checks
Pure rules in `npm test`. `npm run check:accounts` runs the real flow in a database schema of its own, which it then removes:
wrong role refused, link used twice, expired, for another person, two people at once, one organization per person, paused
organization, sign-up asking to be super admin. Then the pages in a browser on another port.
