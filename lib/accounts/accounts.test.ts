import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CHECKS_ITSELF, needs, safeNext } from "./access";
import { googleProblem } from "./google";
import { homeOf, manages, roleName, type Role, type Viewer } from "./roles";

const person: Viewer = { id: "1", name: "A", email: "a@a.in", superAdmin: false, member: null };
const inOrg = (role: Role): Viewer => ({ ...person, member: { organizationId: "acme", organizationName: "Acme", role } });
const top: Viewer = { ...person, superAdmin: true };

test("the super admin manages admins, an admin manages operators of their own organization, nobody else manages anyone", () => {
  assert.equal(manages(top, "acme"), "admin");
  assert.equal(manages(inOrg("admin"), "acme"), "operator");
  assert.equal(manages(inOrg("admin"), "other"), null);
  assert.equal(manages(inOrg("operator"), "acme"), null);
  assert.equal(manages(person, "acme"), null);
  assert.equal(manages(null, "acme"), null);
});

test("each kind of person has a name and a first page", () => {
  assert.deepEqual([top, inOrg("admin"), inOrg("operator"), person].map((v) => [roleName(v), homeOf(v)]), [
    ["Super admin", "/admin"], ["Admin", "/team"], ["Operator", "/screens"], ["Individual", "/screens"],
  ]);
});

test("a visitor has the landing page, our research and the sign-in pages", () => {
  for (const open of ["/", "/our-research", "/sign-in", "/sign-up", "/invite/abc", "/researching",
    "/api/search", "/api/cron/refresh", "/api/auth/sign-in/email", "/api/companies/TCS", "/api/companies/M%26M/ratios", "/api/companies/compare", "/api/screener/compile"]) assert.equal(needs(open), "nothing", open);
});

test("reports, lists and everything that spends money need one", () => {
  for (const closed of ["/portfolio", "/portfolio/TCS", "/company/TCS", "/learn/a/b", "/compare", "/industry/x", "/ready-to-buy/run/1/TCS", "/ready%2Dto-buy", "/%E0%A4%A", "/screens", "/team", "/company/TCS/research", "/company/TCS/sentiment",
    "/api/picks/run", "/api/picks/run/1/ask", "/api/portfolio", "/api/screener-agent/chat", "/api/companies/screen", "/api/companies/TCS/regenerate-insights",
    "/api/companies/TCS/research", "/api/companies/TCS/sentiment/run", "/api/something-new"]) assert.equal(needs(closed), "account", closed);
  for (const top of ["/admin", "/admin/x", "/api/admin/seed-companies"]) assert.equal(needs(top), "super", top);
});

test("the routes that check for themselves are the only ones the proxy leaves out, and each method does check", () => {
  const root = path.join(process.cwd(), "app/api");
  const routes = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => path.basename(f) === "route.ts");
  const own = routes.filter((f) => CHECKS_ITSELF.some((r) => r.test("/api/" + path.dirname(f).replaceAll("\\", "/"))));
  assert.equal(own.length, CHECKS_ITSELF.length);
  for (const file of own) {
    const code = readFileSync(path.join(root, file), "utf8");
    assert.equal(code.match(/await spaceFrom\(request\)/g)?.length, code.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g)?.length, file);
  }
});

test("signing in returns only to this site", () => {
  assert.equal(safeNext("/portfolio?a=1"), "/portfolio?a=1");
  for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/.//evil.com", "javascript:alert(1)", "", undefined, ["/a"]]) assert.equal(safeNext(bad), null, String(bad));
});

test("what Google sends back is told in our own words, never its text", () => {
  assert.equal(googleProblem(undefined), null);
  assert.match(googleProblem("account_not_linked")!, /password/);
  assert.doesNotMatch(googleProblem("<b>call this number</b>")!, /number/);
  assert.doesNotMatch(googleProblem("toString")!, /function/);
});
