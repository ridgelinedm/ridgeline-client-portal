import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chunk, dataForSeoAccount, dfsFetch, pool, taskFailed, taskPending, DataForSeoError } from "./client";
import { mapsTask, parseMapsResult, zoomForSpacing, type MapsResult } from "./maps";
import { clientRank } from "../local/scan";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/maps-task-get.json", import.meta.url), "utf8"));

test("parseMapsResult drops paid items, orders by rank_group, normalizes fields", () => {
  const top = parseMapsResult(fixture.tasks[0].result as MapsResult[]);
  assert.deepEqual(top.map((t) => t.title), ["Ridgeline Digital Marketing", "Second Business", "Third Business"]);
  assert.deepEqual(top.map((t) => t.rank), [1, 2, 3]);
  assert.equal(top[1].rating, 4.6);
  assert.equal(top[1].votes, 88);
  assert.equal(top[2].cid, "333");
  assert.equal(top[2].rating, null);
  assert.deepEqual(parseMapsResult(null), []);
});

test("clientRank matches by place_id, then name", () => {
  const top = parseMapsResult(fixture.tasks[0].result as MapsResult[]);
  assert.equal(clientRank(top, { name: "x", place_id: "ChIJsecond" }), 2);
  assert.equal(clientRank(top, { name: "Ridgeline Digital Marketing, LLC" }), 1);
  assert.equal(clientRank(top, { name: "Nobody" }), null);
});

test("mapsTask builds the documented request", () => {
  const t = mapsTask({ keyword: "50% off + seo", lat: 34.8526, lng: -82.394, zoom: 14, language_code: "en", tag: "a:1:2" });
  assert.equal(t.location_coordinate, "34.8526000,-82.3940000,14z");
  assert.equal(t.keyword, "50%25 off %2B seo");
  assert.equal(t.depth, 20);
  assert.equal(t.tag, "a:1:2");
  assert.equal(zoomForSpacing(0.5), 15);
  assert.equal(zoomForSpacing(1), 14);
  assert.equal(zoomForSpacing(2), 13);
  assert.equal(zoomForSpacing(5), 12);
});

test("dfsFetch sends Basic auth and surfaces envelope errors", async () => {
  process.env.DATAFORSEO_LOGIN = "login";
  process.env.DATAFORSEO_PASSWORD = "password";
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify(fixture), { status: 200 });
  }) as unknown as typeof fetch;
  const res = await dfsFetch("serp/google/maps/task_get/advanced/x", undefined, ok);
  assert.equal(res.tasks?.[0].status_code, 20000);
  assert.equal(seen!.url, "https://api.dataforseo.com/v3/serp/google/maps/task_get/advanced/x");
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, "Basic bG9naW46cGFzc3dvcmQ=");
  assert.equal(seen!.init.method, "GET");

  const broke = (async () =>
    new Response(JSON.stringify({ status_code: 40210, status_message: "Insufficient funds." }), { status: 402 })) as unknown as typeof fetch;
  await assert.rejects(dfsFetch("serp/google/maps/task_post", [{}], broke), (e: unknown) => e instanceof DataForSeoError && e.statusCode === 40210);
});

test("task status helpers, chunk, pool", async () => {
  assert.ok(taskPending({ status_code: 40602 }));
  assert.ok(!taskFailed({ status_code: 40602 }));
  assert.ok(taskFailed({ status_code: 40401 }));
  assert.ok(!taskFailed({ status_code: 20000 }));
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(chunk(Array(250).fill(0)).length, 3);
  let inFlight = 0;
  let peak = 0;
  const out = await pool([1, 2, 3, 4, 5, 6], 2, async (n) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.equal(peak, 2);
});

test("dataForSeoAccount reads the balance and reports refused credentials", async () => {
  const saved = [process.env.DATAFORSEO_LOGIN, process.env.DATAFORSEO_PASSWORD];
  process.env.DATAFORSEO_LOGIN = "login";
  process.env.DATAFORSEO_PASSWORD = "secret";
  try {
    const json = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
    const ok = await dataForSeoAccount(
      json({ status_code: 20000, status_message: "Ok.", cost: 0, tasks_count: 1, tasks_error: 0,
        tasks: [{ id: "t", status_code: 20000, status_message: "Ok.", cost: 0, result: [{ login: "login", money: { total: 50, balance: 49.85 } }] }] }),
    );
    assert.deepEqual(ok, { ok: true, balance: 49.85 });
    const refused = await dataForSeoAccount(json({ status_code: 40100, status_message: "You are not authorized to access this resource." }, 401));
    assert.equal(refused.ok, false);
    assert.match(!refused.ok ? refused.error : "", /not authorized/);
  } finally {
    process.env.DATAFORSEO_LOGIN = saved[0];
    process.env.DATAFORSEO_PASSWORD = saved[1];
    if (saved[0] === undefined) delete process.env.DATAFORSEO_LOGIN;
    if (saved[1] === undefined) delete process.env.DATAFORSEO_PASSWORD;
  }
});
