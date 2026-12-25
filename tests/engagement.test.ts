import { expect, it } from "vitest";
import { fetchEngagement } from "@/lib/ytAnalytics";

it("sums engagement over video batches and makes no call for an empty list", async () => {
  const calls: URL[] = [];
  const fake = (async (u: string | URL | Request) => {
    calls.push(new URL(String(u)));
    return new Response(JSON.stringify({ columnHeaders: ["engagedViews", "views", "likes", "comments", "shares"].map((name) => ({ name })), rows: [[80, 100, 5, 2, 1]] }));
  }) as typeof fetch;
  const ids = Array.from({ length: 250 }, (_, i) => `v${i}`);
  expect(await fetchEngagement("t", "UC1", "2026-01-01", "2026-11-30", ids, fake)).toEqual({ engagedViews: 160, views: 200, likes: 10, comments: 4, shares: 2 });
  expect(calls.map((c) => c.searchParams.get("filters")!.split(",").length)).toEqual([200, 50]);
  expect((await fetchEngagement("t", "UC1", "2026-01-01", "2026-11-30", undefined, fake)).engagedViews).toBe(80);
  expect(calls[2].searchParams.has("filters")).toBe(false);
  expect((await fetchEngagement("t", "UC1", "2026-01-01", "2026-11-30", [], fake)).engagedViews).toBe(0);
  expect(calls.length).toBe(3);
});
