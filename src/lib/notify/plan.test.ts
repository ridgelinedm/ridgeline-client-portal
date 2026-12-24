import { test } from "node:test";
import assert from "node:assert/strict";
import { digestLines, digestWindowStart, pctChange, reportMonthDue } from "./plan";

const months = [
  { month: "2026-12", clicks: 5, impressions: 50, partial: true },
  { month: "2026-11", clicks: 120, impressions: 4000, partial: false },
  { month: "2026-10", clicks: 100, impressions: 3000, partial: false },
];

test("report: previous complete month in the first 15 days", () => {
  assert.equal(reportMonthDue("2026-12-04", months, new Set())?.month, "2026-11");
  assert.equal(reportMonthDue("2026-12-16", months, new Set()), null);
  assert.equal(reportMonthDue("2026-12-04", months, new Set(["2026-11"])), null);
});

test("report: waits while the month is partial, and handles January", () => {
  const part = [{ month: "2026-11", clicks: 1, impressions: 1, partial: true }];
  assert.equal(reportMonthDue("2026-12-02", part, new Set()), null);
  const dec = [{ month: "2026-12", clicks: 1, impressions: 1, partial: false }];
  assert.equal(reportMonthDue("2027-01-05", dec, new Set())?.month, "2026-12");
});

test("pctChange", () => {
  assert.equal(pctChange(120, 100), 20);
  assert.equal(pctChange(5, 0), null);
  assert.equal(pctChange(5, undefined), null);
});

test("digest window: last end, capped at 72h, 24h on first run", () => {
  const now = new Date("2026-12-24T11:00:00Z");
  assert.equal(digestWindowStart(now, null).toISOString(), "2026-12-23T11:00:00.000Z");
  assert.equal(digestWindowStart(now, "2026-12-23T11:02:00Z").toISOString(), "2026-12-23T11:02:00.000Z");
  assert.equal(digestWindowStart(now, "2026-12-01T00:00:00Z").toISOString(), "2026-12-21T11:00:00.000Z");
});

test("digest lines: one per item, side and existence filtered", () => {
  const rows = [
    { item_id: "a", item_name: "Plan.pdf", action: "upload", is_agency: true, created_at: "2026-12-23T12:00:00Z" },
    { item_id: "a", item_name: "Plan.pdf", action: "new_version", is_agency: true, created_at: "2026-12-23T13:00:00Z" },
    { item_id: "b", item_name: "Old.pdf", action: "new_version", is_agency: true, created_at: "2026-12-23T12:00:00Z" },
    { item_id: "c", item_name: "Site", action: "link_add", is_agency: true, created_at: "2026-12-23T12:00:00Z" },
    { item_id: "d", item_name: "Gone.pdf", action: "upload", is_agency: true, created_at: "2026-12-23T12:00:00Z" },
    { item_id: "e", item_name: "Theirs.pdf", action: "upload", is_agency: false, created_at: "2026-12-23T12:00:00Z" },
    { item_id: "a", item_name: "Plan.pdf", action: "download", is_agency: false, created_at: "2026-12-23T14:00:00Z" },
  ];
  const existing = new Set(["a", "b", "c", "e"]);
  const agency = digestLines(rows, true, existing);
  assert.deepEqual(agency.map((l) => [l.item_id, l.isNewVersion, l.isLink]), [["a", false, false], ["b", true, false], ["c", false, true]]);
  assert.deepEqual(digestLines(rows, false, existing).map((l) => l.item_id), ["e"]);
});
