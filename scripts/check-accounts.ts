/** Runs the whole account flow on the real database engine, in a schema of its own that is removed at the end. `npm run check:accounts` */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { createAuth } from "@/lib/accounts/auth-config";
import * as store from "@/lib/accounts/store";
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
    await flow(prisma);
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
  await refused(store.overview(prisma, await asha()), /super admin/);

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
  const { requests, organizations } = await store.overview(prisma, await boss());
  assert.equal(requests.length, 1);
  assert.equal(organizations.length, 2);
  await store.closeRequest(prisma, await boss(), requests[0].id);
  assert.equal((await store.overview(prisma, await boss())).requests.length, 0);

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
