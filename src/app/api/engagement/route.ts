import { NextResponse } from "next/server";
import { and, eq, gte, isNotNull, lt } from "drizzle-orm";
import { getDb } from "@/db/client";
import { accounts, videos } from "@/db/schema";
import { jsonError, withUser } from "@/lib/api";
import { decrypt } from "@/lib/crypto";
import { analyticsConfig, fetchEngagement, refreshAccessToken } from "@/lib/ytAnalytics";

export const dynamic = "force-dynamic";

const validDay = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

/** YouTube engagement parts per connected channel, live from YouTube Analytics. Read-only. */
export function GET(req: Request) {
  return withUser(async () => {
    const url = new URL(req.url);
    const start = url.searchParams.get("start");
    const end = url.searchParams.get("end");
    if (!validDay(start) || !validDay(end) || start > end) return jsonError("start and end must look like 2026-01-01.", 400);
    const cfg = analyticsConfig(url.origin);
    if (!cfg) return jsonError("Google OAuth is not configured.", 503);
    const db = await getDb();
    const channels = await db.select().from(accounts).where(eq(accounts.platform, "youtube"));
    const out = await Promise.all(channels.map(async (a) => {
      if (!a.refreshTokenEnc) return { channel: a.title, error: "YouTube Analytics is not connected." };
      try {
        const access = await refreshAccessToken(cfg, decrypt(a.refreshTokenEnc));
        const published = await db.select({ id: videos.externalId }).from(videos).where(and(
          eq(videos.accountId, a.id), isNotNull(videos.publishedAt),
          gte(videos.publishedAt, new Date(`${start}T00:00:00Z`)),
          lt(videos.publishedAt, new Date(Date.parse(end) + 86400_000)),
        ));
        const [allVideos, newVideos] = await Promise.all([
          fetchEngagement(access, a.externalId, start, end),
          fetchEngagement(access, a.externalId, start, end, published.map((v) => v.id)),
        ]);
        return { channel: a.title, handle: a.handle, publishedCount: published.length, allVideos, newVideos };
      } catch (e) {
        return { channel: a.title, error: e instanceof Error ? e.message : "failed" };
      }
    }));
    return NextResponse.json({ start, end, channels: out });
  });
}
