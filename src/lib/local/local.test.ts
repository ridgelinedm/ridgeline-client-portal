import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceMiles, gridPoints, spacingMiles } from "./geo";
import { rankBand, scanMetrics } from "./metrics";
import { isSameBusiness, normalizeName } from "./match";
import { competitorMetrics } from "./competitors";
import { sampleConfig, sampleScans } from "./sample";

test("gridPoints: size, centre, edges, and spacing", () => {
  const c = { lat: 34.8526, lng: -82.394 };
  const pts = gridPoints(c, 7, 3);
  assert.equal(pts.length, 49);
  const mid = pts.find((p) => p.row === 3 && p.col === 3)!;
  assert.deepEqual([mid.lat, mid.lng], [c.lat, c.lng]);
  const north = pts.find((p) => p.row === 0 && p.col === 3)!;
  const east = pts.find((p) => p.row === 3 && p.col === 6)!;
  assert.ok(north.lat > c.lat, "row 0 is north");
  assert.ok(east.lng > c.lng, "last col is east");
  assert.ok(Math.abs(distanceMiles(c, north) - 3) < 0.02);
  assert.ok(Math.abs(distanceMiles(c, east) - 3) < 0.02);
  assert.equal(spacingMiles(7, 3), 1);
  assert.throws(() => gridPoints(c, 6, 3));
  assert.throws(() => gridPoints(c, 5, 0));
});

test("scanMetrics: ARP, ATRP, SoLV, found", () => {
  const m = scanMetrics([1, 2, 3, 5, null, 25]);
  assert.equal(m.points, 6);
  assert.equal(m.found, 4);
  assert.equal(m.arp, 2.75);
  assert.equal(m.atrp, Math.round(((1 + 2 + 3 + 5 + 21 + 21) / 6) * 100) / 100);
  assert.equal(m.solv, 0.5);
  assert.equal(m.foundPct, Math.round((4 / 6) * 100) / 100);
  assert.deepEqual(scanMetrics([]).arp, null);
  assert.equal(scanMetrics([null, null]).arp, null);
  assert.equal(scanMetrics([null, null]).atrp, 21);
  assert.equal(rankBand(3), "top3");
  assert.equal(rankBand(10), "top10");
  assert.equal(rankBand(11), "top20");
  assert.equal(rankBand(null), "none");
});

test("matching: ids first, then normalized names", () => {
  assert.equal(normalizeName("The Smith & Sons Plumbing, LLC"), "smith and sons plumbing");
  assert.equal(normalizeName("Café Ridgeline Inc."), "cafe ridgeline");
  assert.ok(isSameBusiness({ name: "X", place_id: "abc" }, { title: "Y", place_id: "abc" }));
  assert.ok(!isSameBusiness({ name: "Same", place_id: "abc" }, { title: "Same", place_id: "def" }));
  assert.ok(isSameBusiness({ name: "Ridgeline Digital Marketing LLC" }, { title: "Ridgeline Digital Marketing" }));
  assert.ok(isSameBusiness({ name: "A", cid: "123" }, { title: "B", cid: "123" }));
});

test("competitorMetrics: tracked first, client excluded", () => {
  const pts = [
    { top_results: [{ rank: 1, title: "Me" }, { rank: 2, title: "Rival" }, { rank: 3, title: "Other" }] },
    { top_results: [{ rank: 1, title: "Rival" }, { rank: 2, title: "Me" }] },
  ];
  const rows = competitorMetrics(pts, { name: "Me" }, [{ name: "Rival" }, { name: "Ghost" }]);
  assert.equal(rows[0].name, "Rival");
  assert.equal(rows[0].arp, 1.5);
  assert.equal(rows[0].solv, 1);
  assert.equal(rows[1].name, "Ghost");
  assert.equal(rows[1].found, 0);
  assert.equal(rows[1].atrp, 21);
  assert.ok(!rows.some((r) => r.name === "Me"));
  assert.ok(rows.some((r) => r.name === "Other" && !r.tracked));
});

test("sample scans are deterministic and complete", () => {
  const cfg = sampleConfig("ws", "Ridgeline Digital Marketing");
  const a = sampleScans(cfg);
  const b = sampleScans(cfg);
  assert.equal(a.scans.length, cfg.keywords.length * 8);
  assert.deepEqual(a.scans.map((s) => s.atrp), b.scans.map((s) => s.atrp));
  for (const s of a.scans) assert.equal(a.points[s.id].length, 49);
});
