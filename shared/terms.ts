import { z } from "zod";
import inbox from "../data/inbox.json";
import profile from "../data/creator_profile.json";
export { profile };
export type Email = (typeof inbox)[number];
export const labels = {
  deal_offer: "Deal offer",
  needs_more_info: "Needs more information",
  not_a_fit: "Not a fit",
  scam_or_phishing: "Scam or phishing",
  spam: "Spam",
};
export const category = z.enum(
  Object.keys(labels) as [keyof typeof labels, ...(keyof typeof labels)[]],
);
export const keys = [
  "brand",
  "contact",
  "amount",
  "gift",
  "deliverables",
  "deadline",
  "usage",
  "request",
] as const;
export type Key = (typeof keys)[number];
const snippet = z.string().trim().min(1).max(500).nullable();
export const snippets = z.strictObject({
  brand: snippet,
  contact: snippet,
  amount: snippet,
  gift: snippet,
  deliverables: snippet,
  deadline: snippet,
  usage: snippet,
  request: snippet,
});
export const extraction = z.strictObject({
  category,
  priority: z.union([z.literal(10), z.literal(30), z.literal(50)]),
  quotes: snippets,
});
export type Raw = z.infer<typeof extraction>;
export const patch = snippets
  .partial()
  .extend({ category: category.optional() })
  .strict();
export type Patch = z.infer<typeof patch>;
export type Fact = {
  value: string;
  id: string;
  start: number;
  end: number;
  edited: boolean;
};
export type Facts = Partial<Record<Key, Fact>>;
export function verify(m: Email, raw: Raw, changes: Patch = {}) {
  const facts: Facts = {},
    unverified: Key[] = [];
  const source = m.subject + "\n" + m.body;
  for (const k of keys) {
    const edited = k in changes,
      value = edited ? changes[k] : raw.quotes[k];
    if (!value) continue;
    const start = source.indexOf(value);
    if (start < 0 && !edited) {
      unverified.push(k);
      continue;
    }
    facts[k] = { value, start, end: start + value.length, id: m.id, edited };
  }
  return { facts, unverified };
}
export const moneyPattern =
  /(?:₹|rs\.?|inr|usd|\$)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k\b|lakhs?\b|lacs?\b|crores?\b))?|\b\d+(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?)\b/i;
export function money(text = "") {
  const token =
    text.match(moneyPattern)?.[0] ?? text.match(/^\d[\d,]*(?:\.\d+)?$/)?.[0];
  if (!token) return null;
  const amount = Number(token.replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0]);
  const scale = /crore/i.test(token)
    ? 1e7
    : /la[ck]/i.test(token)
      ? 1e5
      : /k$/i.test(token)
        ? 1000
        : 1;
  const currency = /usd|\$/i.test(token) ? "USD" : "INR";
  const fee = Math.round(amount * scale * 100) / 100;
  if (!Number.isFinite(fee) || fee > 1e12) return null;
  return {
    fee,
    currency,
    inr: fee * (currency === "USD" ? 84 : 1),
    assumed: !/(?:₹|rs|inr|usd|\$)/i.test(token),
  };
}
export const datePattern =
  /within \d+ (?:weeks?|days?) of delivery|(?:(?:before|by|between) )?(?:\d{1,2}\s*(?:[-–]|and)\s*)?\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)(?: \d{4})?|\d{4}-\d\d-\d\d/i;
export function schedule(value = "", year: string) {
  const relative = value.match(/within (\d+) (weeks?|days?) of delivery/i);
  if (relative)
    return {
      deadline:
        "delivery+" +
        Number(relative[1]) * (relative[2].startsWith("week") ? 7 : 1) +
        "d",
      start: null,
    };
  const iso = value.match(/\d{4}-\d\d-\d\d/)?.[0];
  if (iso && Number.isFinite(Date.parse(iso)))
    return { deadline: iso, start: null };
  const d = value.match(
    /(?:(\d{1,2})\s*(?:[-–]|and)\s*)?(\d{1,2})\s+([a-z]+)(?: (\d{4}))?/i,
  );
  function day(n: string, offset = 0) {
    const stamp = Date.parse(
      n + " " + d?.[3] + " " + (d?.[4] || year) + " UTC",
    );
    return Number.isFinite(stamp)
      ? new Date(stamp + offset * 86400000).toISOString().slice(0, 10)
      : null;
  }
  return {
    deadline: d ? day(d[2], /before/i.test(value) ? -1 : 0) : null,
    start: d?.[1] ? day(d[1]) : null,
  };
}
export const deliverPattern =
  /(?:(?:\d+|one|ek|a)\s+)?(?:instagram\s+|youtube\s+)?(?:reels?|stories|story|shoutouts?|dedicated (?:youtube )?videos?|integrations?)\b/gi;
export function normalize(f: Facts, year: string) {
  const cash = money(f.amount?.value),
    gift = money(f.gift?.value);
  const d = f.deliverables?.value || "",
    u = f.usage?.value || "";
  const counts = {
    reels: 0,
    stories: 0,
    integrations: 0,
    videos: 0,
    shoutouts: 0,
  };
  for (const [s] of d.matchAll(deliverPattern)) {
    const k = /reel/i.test(s)
      ? "reels"
      : /stor/i.test(s)
        ? "stories"
        : /integration/i.test(s)
          ? "integrations"
          : /video/i.test(s)
            ? "videos"
            : "shoutouts";
    counts[k] += parseInt(s) || 1;
  }
  const r = profile.base_rates_inr;
  const base =
    counts.reels * r.instagram_reel +
    counts.stories * r.instagram_story +
    counts.integrations * r.youtube_integration +
    counts.videos * r.youtube_dedicated_video;
  const months = u.match(/(\d+)\s*months?/i);
  return {
    brand: f.brand?.value ?? null,
    contact: f.contact?.value ?? null,
    fee: cash?.fee ?? null,
    currency: cash?.currency ?? gift?.currency ?? null,
    inr: cash?.inr ?? null,
    assumed: cash?.assumed ?? false,
    gift: gift?.fee ?? null,
    payment: cash ? "cash" : gift ? "gifting" : null,
    ...counts,
    base,
    platform:
      [
        /instagram/i.test(d) || counts.reels || counts.stories
          ? "instagram"
          : "",
        /youtube/i.test(d) || counts.integrations || counts.videos
          ? "youtube"
          : "",
      ]
        .filter(Boolean)
        .join(", ") || null,
    ...schedule(f.deadline?.value, year),
    usage: /perpetu|forever/i.test(u)
      ? "perpetual"
      : months
        ? Number(months[1])
        : null,
  };
}
export function rupees(n: number) {
  return "₹" + n.toLocaleString("en-IN");
}
export function pretty(date: string) {
  return /^\d{4}-/.test(date)
    ? new Date(date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : date;
}
