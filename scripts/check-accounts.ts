/** Runs the whole account flow on the real database engine, in a schema of its own that is removed at the end. `npm run check:accounts` */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { createAuth } from "@/lib/accounts/auth-config";
import * as dashboard from "@/lib/accounts/dashboard";
import * as store from "@/lib/accounts/store";
import { spaceOf } from "@/lib/accounts/space";
import { giveBack, take, usageOf } from "@/lib/accounts/usage";
import { PrismaClient } from "@/lib/generated/prisma/client";

const schema = `accounts_check_${process.pid}`;
const site = "http://localhost:3999";
process.env.BETTER_AUTH_URL = site;
process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID();
process.env.GOOGLE_CLIENT_ID = "check-client";
process.env.GOOGLE_CLIENT_SECRET = "check-secret";
const links: string[] = [];
const { log } = console;
console.log = (...said) => (String(said[0]).includes("[mail]") ? links.push(String(said[0])) : log(...said));

async function main() {
  const sql = new Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect();
  await sql.query(`CREATE SCHEMA "${schema}"`);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }, { schema }) });
  try {
    await sql.query(`SET search_path TO "${schema}"`);
    await sql.query(readFileSync("prisma/migrations/20261230120000_accounts/migration.sql", "utf8"));
    await sql.query(readFileSync("prisma/migrations/20261230210000_usage_and_limits/migration.sql", "utf8"));
    await flow(prisma);
    await limits(prisma);
    await google(prisma);
    log("All account checks passed.");
  } finally {
    await prisma.$disconnect();
    await sql.query(`DROP SCHEMA "${schema}" CASCADE`);
    await sql.end();
  }
}

async function flow(prisma: PrismaClient) {
  const auth = createAuth(prisma);
  const post = (path: string, body: object, headers: object = {}) =>
    auth.handler(new Request(`${site}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: site, ...headers }, body: JSON.stringify(body) }));
  const refused = (work: Promise<unknown>, about: RegExp) => assert.rejects(work, (e: Error) => e instanceof store.Refused && about.test(e.message));
  const password = randomUUID();
  const person = async (email: string) => {
    const { user } = await auth.api.signUpEmail({ body: { name: email.split("@")[0], email, password } });
    return () => store.viewerOf(prisma, user.id);
  };

  // Signing up, and not as the super admin
  const made = await post("/sign-up/email", { name: "Sly", email: "Sly@x.in", password, superAdmin: true });
  const sly = await prisma.user.findUnique({ where: { email: "sly@x.in" }, include: { accounts: true } });
  assert.ok(!sly?.superAdmin, `sign-up made a super admin (${made.status})`);
  assert.equal((await post("/sign-up/email", { name: "S", email: "short@x.in", password: "short" })).status, 400);

  // Signing in, seeing who it is, and a page on another site that tries to use the cookie
  const ravi = await person("ravi@x.in");
  const saved = await prisma.account.findFirst({ where: { user: { email: "ravi@x.in" } } });
  assert.ok(saved?.password && !saved.password.includes(password), "the password is saved hashed");
  const entered = await post("/sign-in/email", { email: "RAVI@x.in", password });
  assert.equal(entered.status, 200);
  const cookie = entered.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  assert.match(entered.headers.getSetCookie().join(), /HttpOnly/i);
  assert.equal((await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.email, "ravi@x.in");
  assert.equal((await post("/sign-out", {}, { cookie, origin: "http://evil.com" })).status, 403);
  await post("/update-user", { name: "Ravi", superAdmin: true }, { cookie });
  assert.equal((await ravi())?.superAdmin, false);

  // Organizations: only the super admin makes them
  const boss = await person("boss@x.in");
  await refused(store.createOrganization(prisma, await boss(), "Acme", "asha@x.in"), /super admin/);
  await prisma.user.update({ where: { email: "boss@x.in" }, data: { superAdmin: true } });
  const acme = await store.createOrganization(prisma, await boss(), "Acme", " Asha@X.in ");
  const beta = await store.createOrganization(prisma, await boss(), "Beta", "bela@x.in");
  assert.equal(JSON.stringify(await prisma.invitation.findMany()).includes(acme.token), false, "the link is not saved");

  // The admin joins, once, and only as the person invited
  assert.deepEqual(await store.findInvitation(prisma, acme.token), { email: "asha@x.in", role: "admin", organizationName: "Acme", hasAccount: false });
  await refused(store.acceptInvitation(prisma, await ravi(), acme.token), /another email/);
  const asha = await person("asha@x.in");
  const both = await Promise.allSettled([store.acceptInvitation(prisma, await asha(), acme.token), store.acceptInvitation(prisma, await asha(), acme.token)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1, "two at once: one joins");
  assert.equal((await asha())?.member?.role, "admin");
  assert.equal(await store.findInvitation(prisma, acme.token), null);

  // The admin invites operators, and nothing more
  const first = await store.invite(prisma, await asha(), acme.id, "om@x.in");
  const second = await store.invite(prisma, await asha(), acme.id, "om@x.in");
  assert.equal(await store.findInvitation(prisma, first), null, "a new link replaces the old one");
  const om = await person("om@x.in");
  await store.acceptInvitation(prisma, await om(), second);
  assert.equal((await om())?.member?.role, "operator");
  await refused(store.invite(prisma, await om(), acme.id, "z@x.in"), /cannot change/);
  await refused(store.invite(prisma, await asha(), beta.id, "z@x.in"), /cannot change/);
  await refused(store.invite(prisma, await asha(), acme.id, "OM@x.in"), /already in/);
  await refused(store.team(prisma, await om(), acme.id), /cannot change/);
  await refused(store.setPaused(prisma, await asha(), acme.id, true), /super admin/);
  for (const read of [dashboard.controlRoom, dashboard.listOrganizations, dashboard.openRequests]) await refused(read(prisma, await asha()), /super admin/);
  await refused(dashboard.oneOrganization(prisma, await asha(), acme.id), /super admin/);
  await refused(dashboard.listPeople(prisma, await asha(), "", 1), /super admin/);
  for (const read of [dashboard.teamOverview, dashboard.teamActivity, dashboard.teamReports]) for (const who of [om, boss, ravi]) await refused(read(prisma, await who()), /admin can/);
  await refused(dashboard.deleteReport(prisma, await om(), "picks", "x"), /admin can/);

  // One organization a person; late, cancelled and paused links do nothing
  const omToBeta = await store.invite(prisma, { ...(await boss())! }, beta.id, "om@x.in");
  await refused(store.acceptInvitation(prisma, await om(), omToBeta), /already belong/);
  const late = await store.invite(prisma, await asha(), acme.id, "ravi@x.in");
  await prisma.invitation.updateMany({ where: { email: "ravi@x.in" }, data: { expiresAt: new Date(0) } });
  await refused(store.acceptInvitation(prisma, await ravi(), late), /no longer valid/);
  const dropped = await store.invite(prisma, await asha(), acme.id, "ravi@x.in");
  const [open] = (await store.team(prisma, await asha(), acme.id)).invitations;
  await refused(store.cancelInvitation(prisma, await om(), open.id), /cannot/);
  await store.cancelInvitation(prisma, await asha(), open.id);
  await refused(store.acceptInvitation(prisma, await ravi(), dropped), /no longer valid/);

  // Removing people: an admin removes operators, not admins
  const { members } = await store.team(prisma, await asha(), acme.id);
  const id = (role: string) => members.find((m) => m.role === role)!.id;
  await refused(store.removeMember(prisma, await asha(), id("admin")), /cannot remove/);
  await refused(store.removeMember(prisma, await om(), id("admin")), /cannot/);

  // A paused organization signs its people out, and takes nobody new
  const waiting = await store.invite(prisma, await asha(), acme.id, "ravi@x.in");
  await store.setPaused(prisma, await boss(), acme.id, true);
  assert.equal((await om())?.member, null);
  assert.equal(await prisma.session.count({ where: { user: { email: "om@x.in" } } }), 0);
  assert.ok(await prisma.session.count({ where: { user: { email: "ravi@x.in" } } }), "others stay signed in");
  await refused(store.acceptInvitation(prisma, await ravi(), waiting), /no longer valid/);
  await store.setPaused(prisma, await boss(), acme.id, false);
  await store.removeMember(prisma, await asha(), id("operator"));
  assert.equal((await om())?.member, null);
  assert.equal((await om())?.email, "om@x.in", "the account is kept");

  // Requests from companies
  for (let i = 0; i < 2; i++) await store.requestAccess(prisma, { name: "N", company: "C", email: "N@c.in", message: "" });
  const requests = await dashboard.openRequests(prisma, await boss());
  assert.equal(requests.length, 1);
  assert.equal((await dashboard.listOrganizations(prisma, await boss())).length, 2);
  await refused(store.acceptRequest(prisma, await asha(), requests[0].id), /super admin/);
  const twice = await Promise.allSettled([1, 2].map(async () => store.acceptRequest(prisma, await boss(), requests[0].id)));
  assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1, "a request makes one organization");
  assert.equal((await dashboard.openRequests(prisma, await boss())).length, 0);
  assert.ok((await dashboard.listOrganizations(prisma, await boss())).some((o) => o.name === "C" && o.people === 0));

  // A new password ends every session; many wrong tries are stopped
  await post("/request-password-reset", { email: "ravi@x.in", redirectTo: "/reset-password" });
  const token = links.findLast((l) => l.includes("reset-password"))?.match(/reset-password\/([^?\s]+)/)?.[1];
  assert.ok(token, "a link was made");
  assert.equal((await post("/reset-password", { token, newPassword: randomUUID() })).status, 200);
  assert.equal(await auth.api.getSession({ headers: new Headers({ cookie }) }), null);
  const tries: number[] = [];
  for (let i = 0; i < 6; i++) tries.push((await post("/sign-in/email", { email: "ravi@x.in", password: "wrong-wrong" })).status);
  assert.ok(tries.includes(401) && tries.at(-1) === 429, `tries: ${tries}`);
}

/** Monthly limits, usage, and pausing a person. */
async function limits(prisma: PrismaClient) {
  const refused = (work: Promise<unknown>, about: RegExp) => assert.rejects(work, (e: Error) => e instanceof store.Refused && about.test(e.message));
  const viewer = async (email: string) => (await store.viewerOf(prisma, (await prisma.user.findUniqueOrThrow({ where: { email } })).id))!;
  const [boss, asha, ravi] = [await viewer("boss@x.in"), await viewer("asha@x.in"), await viewer("ravi@x.in")];
  const [acme, own] = [spaceOf(asha), spaceOf(ravi)];

  // A person starts with two, and nine at once still get two
  const tries = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => take(prisma, own, "sentiment", `r${i}`, ["TCS"])));
  assert.equal(tries.filter((t) => t.status === "fulfilled").length, 2);
  await refused(take(prisma, own, "picks", "more", ["INFY"]), /used all/);
  const [had] = await prisma.usage.findMany({ where: { owner: own.owner } });
  await take(prisma, own, "sentiment", had.ref, ["TCS"]); // the same run again is not counted again
  await giveBack(prisma, had.ref, ["TCS"]);
  assert.deepEqual(await usageOf(prisma, own.owner), { used: 1, limit: 2 });

  // An organization has its own limit, all or nothing, and last month does not count
  await prisma.usage.create({ data: { owner: acme.owner, kind: "picks", ref: "old", symbol: "OLD", createdAt: new Date(Date.now() - 40 * 86_400_000) } });
  await refused(dashboard.setOrganizationLimit(prisma, asha, asha.member!.organizationId, 99), /super admin/);
  await dashboard.setOrganizationLimit(prisma, boss, asha.member!.organizationId, 3);
  await refused(take(prisma, acme, "picks", "run", ["A", "B", "C", "D"]), /3 companies left .* needs 4/);
  await take(prisma, acme, "picks", "run", ["A", "B"]);
  const seen = await dashboard.teamOverview(prisma, asha);
  assert.deepEqual([seen.used, seen.limit, seen.people[0]], [2, 3, { name: "asha", used: 2 }]);
  assert.equal(seen.days.at(-1)?.companies, 2);
  assert.equal((await dashboard.teamActivity(prisma, asha)).length, 3);
  await dashboard.setOrganizationLimit(prisma, boss, asha.member!.organizationId, null);
  assert.equal((await usageOf(prisma, acme.owner)).limit, 20);

  // The total holds everyone, the super admin too
  await refused(dashboard.setLimits(prisma, ravi, { organization: 9, person: 9, total: 9 }), /super admin/);
  await dashboard.setLimits(prisma, boss, { organization: 9, person: 5, total: 4 });
  await take(prisma, spaceOf(boss), "research", "boss", ["X"]);
  for (const space of [acme, own, spaceOf(boss)]) await refused(take(prisma, space, "research", "late", ["Y"]), /for everyone/);
  const room = await dashboard.controlRoom(prisma, boss);
  assert.deepEqual([room.used, room.total, room.organizations.find((o) => o.name === "Acme")?.used], [4, 4, 2]);
  assert.ok(!/"(TCS|A|B|X)"/.test(JSON.stringify([room, await dashboard.listPeople(prisma, boss, "", 1), await dashboard.oneOrganization(prisma, boss, asha.member!.organizationId)])), "the super admin sees counts, never which companies");

  // Pausing a person: signed out, not let in, and lifted again
  const auth = createAuth(prisma);
  const password = randomUUID();
  const { user } = await auth.api.signUpEmail({ body: { name: "Pat", email: "pat@x.in", password } });
  const enter = async () => {
    await prisma.rateLimit.deleteMany();
    return auth.handler(new Request(`${site}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", origin: site }, body: JSON.stringify({ email: "pat@x.in", password }) }));
  };
  assert.equal((await enter()).status, 200);
  await refused(dashboard.setPersonPaused(prisma, asha, user.id, true), /super admin/);
  await refused(dashboard.setPersonPaused(prisma, boss, boss.id, true), /cannot be paused/);
  await dashboard.setPersonPaused(prisma, boss, user.id, true);
  assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
  assert.equal(await store.viewerOf(prisma, user.id), null);
  const stopped = await enter();
  assert.equal(stopped.status, 403);
  assert.match((await stopped.json()).message, /paused/);
  assert.equal((await dashboard.listPeople(prisma, boss, "PAT@", 1)).people[0].pausedAt !== null, true);
  await dashboard.setPersonPaused(prisma, boss, user.id, false);
  assert.equal((await enter()).status, 200);
  await prisma.limits.deleteMany();
}

/** Google sign-in from the button to the session. Google itself is played by `fetch` below; nothing leaves this computer. */
async function google(prisma: PrismaClient) {
  const auth = createAuth(prisma);
  let says = {};
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    assert.equal(url, "https://oauth2.googleapis.com/token");
    assert.match(String(init?.body), /redirect_uri=http%3A%2F%2Flocalhost%3A3999%2Fapi%2Fauth%2Fcallback%2Fgoogle/);
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    return Response.json({ access_token: "a", token_type: "Bearer", expires_in: 3600, id_token: `${part({ alg: "none" })}.${part({ iss: "https://accounts.google.com", aud: "check-client", ...says })}.x` });
  };
  const jar = (r: Response, had = "") => [had, ...r.headers.getSetCookie().map((c) => c.split(";")[0])].filter(Boolean).join("; ");
  /** Presses the button, lets "Google" answer, and says where the person ends up. */
  async function press(path: string, profile: object, { cookie = "", answer = "code=c" } = {}) {
    says = profile;
    await prisma.rateLimit.deleteMany();
    const asked = await auth.handler(new Request(`${site}/api/auth${path}`, {
      method: "POST", headers: { "content-type": "application/json", origin: site, cookie },
      body: JSON.stringify({ provider: "google", callbackURL: "/portfolio", errorCallbackURL: "/sign-in?next=%2Fportfolio" }),
    }));
    const to = new URL((await asked.json()).url);
    assert.equal(to.origin, "https://accounts.google.com");
    assert.equal(to.searchParams.get("redirect_uri"), `${site}/api/auth/callback/google`);
    const back = await auth.handler(new Request(`${site}/api/auth/callback/google?${answer}&state=${to.searchParams.get("state")}`, { headers: { cookie: jar(asked, cookie) } }));
    return { to: back.headers.get("location") ?? "", cookie: jar(back) };
  }
  const who = async (cookie: string) => (await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.email;
  const profile = (email: string, more = {}) => ({ sub: `g-${email}`, email, email_verified: true, name: "Gita", ...more });
  try {
    // A new person, then the same person again
    const gita = await press("/sign-in/social", profile("gita@x.in", { superAdmin: true }));
    assert.equal(gita.to, "/portfolio");
    assert.equal(await who(gita.cookie), "gita@x.in");
    assert.equal(await who((await press("/sign-in/social", profile("gita@x.in"))).cookie), "gita@x.in");
    const [saved] = await prisma.user.findMany({ where: { email: "gita@x.in" } });
    assert.ok(saved.emailVerified && !saved.superAdmin);

    // An invited person may use Google with the invited email
    const boss = await prisma.user.findFirstOrThrow({ where: { superAdmin: true } });
    const { token } = await store.createOrganization(prisma, await store.viewerOf(prisma, boss.id), "Gamma", "gita@x.in");
    await store.acceptInvitation(prisma, await store.viewerOf(prisma, saved.id), token);
    assert.equal((await store.viewerOf(prisma, saved.id))?.member?.role, "admin");

    // A password account whose email was never confirmed is not joined by itself, and its owner is told
    const password = randomUUID();
    await auth.api.signUpEmail({ body: { name: "Pia", email: "pia@x.in", password } });
    const refusedPia = await press("/sign-in/social", profile("pia@x.in"));
    assert.equal(refusedPia.to, "/sign-in?next=%2Fportfolio&error=account_not_linked");
    assert.equal(await who(refusedPia.cookie), undefined);

    // Signed in with the password they can connect it, but only the Google account with the same email
    const entered = await auth.handler(new Request(`${site}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", origin: site }, body: JSON.stringify({ email: "pia@x.in", password }) }));
    const cookie = jar(entered);
    assert.match((await press("/link-social", profile("other@x.in"), { cookie })).to, /error=email_does_not_match/);
    assert.equal((await press("/link-social", profile("pia@x.in"), { cookie })).to, "/portfolio");
    assert.equal(await who((await press("/sign-in/social", profile("pia@x.in"))).cookie), "pia@x.in");

    // Leaving Google half way, and an answer nobody asked for
    assert.match((await press("/sign-in/social", {}, { answer: "error=access_denied" })).to, /^\/sign-in\?.*error=access_denied/);
    const forged = await auth.handler(new Request(`${site}/api/auth/callback/google?code=c&state=forged`));
    assert.match(forged.headers.get("location") ?? "", /^\/sign-in\?error=/);
    assert.equal(forged.headers.getSetCookie().some((c) => /session_token=[^;]/.test(c)), false);
  } finally {
    globalThis.fetch = realFetch;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
