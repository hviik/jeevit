import {
  type Email,
  type Raw,
  datePattern,
  deliverPattern,
  moneyPattern,
} from "../shared/terms.ts";
function brandName(m: Email) {
  const agency = m.body.match(/campaigns for ([\w &]+)\./i);
  if (agency) return agency[1];
  const [local, host] = m.from.split("@");
  const hint = (host === "gmail.com" ? local : host.split(".")[0]).replace(
    /and|[.-]/g,
    "",
  );
  const text = m.subject + " " + m.body;
  for (const hit of text.matchAll(
    /(?=\b([A-Za-z0-9]+(?: (?:& )?[A-Za-z0-9]+)?))/g,
  )) {
    const word = hit[1];
    if (word.toLowerCase().replace(/[ &]/g, "") === hint) return word;
    if (word.split(" ")[0].toLowerCase() === hint) return word.split(" ")[0];
  }
  return null;
}
export function local(m: Email): Raw {
  const b = m.body,
    pick = (r: RegExp) => b.match(r)?.[0] ?? null;
  const matches = [...b.matchAll(deliverPattern)].filter(
    (hit) => !/(?:the|this|that) $/i.test(b.slice(0, hit.index)),
  );
  const first = matches[0],
    last = matches.at(-1);
  let deliverables =
    first && last ? b.slice(first.index, last.index + last[0].length) : null;
  if (deliverables && /integration/i.test(deliverables) && /YouTube/.test(b))
    deliverables =
      pick(/\d+-\d+ second integration[^.]+YouTube videos/i) ?? deliverables;
  const gift = pick(/worth (?:rs\.?|inr|usd|₹)\s*[\d,]+/i);
  const amount = gift ? null : pick(moneyPattern);
  const deadline = pick(datePattern);
  const category = /unsubscribe/i.test(b)
    ? "spam"
    : amount || gift
      ? "deal_offer"
      : "needs_more_info";
  return {
    category,
    priority:
      category === "deal_offer"
        ? deadline && !/delivery/i.test(deadline)
          ? 50
          : 30
        : 10,
    quotes: {
      brand: brandName(m),
      contact: b.match(/ - ([A-Z][a-z]+)(?:,|$)/)?.[1] ?? null,
      amount,
      gift,
      deliverables,
      deadline,
      usage: pick(/(?:perpetual|\d+ months)[^.]*?(?:usage|rights)[^.]*/i),
      request: pick(
        /(?:Please (?:send|find)|Let us know|Kya aap|Would you|In return|Hoping we|We'd love|we need |we'd like |would like |aapke saath |We'll pay |must go live )[^.!?]+[.!?]?/i,
      ),
    },
  };
}
