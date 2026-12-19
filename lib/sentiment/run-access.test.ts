import { test } from "node:test";
import assert from "node:assert/strict";
import { isRecent, runAllowed } from "./run-access";

const on = { SENTIMENT_RUN_ENABLED: "true" };
const post = (host: string | null, origin: string | null = host && `http://${host}`) =>
  runAllowed(on, { host, origin, method: "POST" });

test("off unless the switch is exactly true", () => {
  const request = { host: "localhost:3000", origin: null, method: "GET" as const };
  assert.equal(runAllowed({}, request), false);
  assert.equal(runAllowed({ SENTIMENT_RUN_ENABLED: "1" }, request), false);
  assert.equal(runAllowed(on, request), true);
});

test("localhost, 127.0.0.1 and [::1] are allowed", () => {
  assert.equal(post("localhost:3000"), true);
  assert.equal(post("127.0.0.1:3100"), true);
  assert.equal(post("[::1]:3000"), true);
});

test("a LAN or look-alike host is refused", () => {
  assert.equal(post("192.168.1.5:3000"), false);
  assert.equal(post("localhost.evil.com"), false);
  assert.equal(post("evil.com@localhost"), false);
  assert.equal(post(null), false);
});

test("a POST from another origin or with none is refused", () => {
  assert.equal(post("localhost:3000", "http://evil.com"), false);
  assert.equal(post("localhost:3000", "http://localhost:4000"), false);
  assert.equal(post("localhost:3000", null), false);
  assert.equal(post("localhost:3000", "null"), false);
});

test("only a researched report under 24 hours old counts as recent", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  assert.equal(isRecent({ researchIncluded: true, createdAt: hoursAgo(23) }, now), true);
  assert.equal(isRecent({ researchIncluded: true, createdAt: hoursAgo(24) }, now), false);
  assert.equal(isRecent({ researchIncluded: false, createdAt: hoursAgo(1) }, now), false);
  assert.equal(isRecent(null, now), false);
});

test("each tool has its own switch, off by default", () => {
  const request = { host: "localhost:3000", origin: null, method: "GET" as const };
  assert.equal(runAllowed(on, request, "EQUITY_RUN_ENABLED"), false);
  assert.equal(runAllowed({ EQUITY_RUN_ENABLED: "true" }, request, "EQUITY_RUN_ENABLED"), true);
  assert.equal(runAllowed({ EQUITY_RUN_ENABLED: "true" }, request), false);
});
