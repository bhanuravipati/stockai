import assert from "node:assert/strict";
import test from "node:test";
import { DAILY_KEYS, recordOf } from "./daily-record";
import { getPeerColumn } from "./peer-columns";

test("every figure kept is one the app can name and explain", () => {
  for (const key of DAILY_KEYS) assert.ok(getPeerColumn(key)?.about, key);
});

const day = (d: string, values: object, settled = true) => ({ day: new Date(`${d}T00:00:00Z`), settled, values });

test("a company's record has only the figures it ever had, oldest day first, as people read them", () => {
  const record = recordOf([day("2027-01-04", { peRatio: 21, roe: 0.2 }, false), day("2027-01-01", { peRatio: 20, roe: null })]);
  assert.deepEqual(record.days, ["2027-01-01", "2027-01-04"]);
  assert.equal(record.open, true); // the last day is still trading
  assert.deepEqual(record.figures, { peRatio: [20, 21], roe: [null, 20] });
});

test("no days, no figures", () => {
  assert.deepEqual(recordOf([]), { days: [], open: false, figures: {} });
});
