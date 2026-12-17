import {
  type Email,
  type Raw,
  type Patch,
  type Facts,
  verify,
  normalize,
  profile,
  rupees,
  pretty,
  labels,
} from "./terms.ts";

export type Input = {
  m: Email;
  raw: Raw;
  changes?: Patch;
  review?: string;
  model: string;
  version?: number;
};
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function screen(m: Email) {
  const text = m.subject + " " + m.body,
    host = m.from.split("@")[1];
  const flags: Record<string, string> = {};
  if (
    /ai assistant|ignore (?:all |the )?(?:prior|previous)|classify this|system prompt/i.test(
      text,
    )
  )
    flags.injection = "The sender tries to control the assistant’s decision.";
  if (/home address|personal phone|password|\botp\b/i.test(text))
    flags.personal_data = "The request could expose private details.";
  if (
    /registration fee|pay (?:a |to |an )|upfront fee|send money|security deposit/i.test(
      text,
    )
  )
    flags.pay_to_join = "The sender asks for money. Riya never pays to join.";
  if (
    /youtu[b8]e|y[o0]ut[uü]be|google/i.test(host) &&
    !/(^|\.)(youtube|google)\.com$/i.test(host)
  )
    flags.lookalike =
      "The sender domain resembles a platform name. Check it independently.";
  if (
    /verify your account|will be suspended|click .*verify|reset your password/i.test(
      text,
    )
  )
    flags.phishing =
      "An urgent account threat or verification request may be phishing.";
  return flags;
}
function prepare(input: Input) {
  const { m, raw, changes, review } = input;
  const checked = verify(m, raw, changes),
    flags = screen(m);
  const unsafe =
    Object.keys(flags).length > 0 ||
    raw.category === "scam_or_phishing" ||
    changes?.category === "scam_or_phishing";
  const facts: Facts = unsafe || review ? {} : checked.facts;
  const terms = normalize(facts, m.received_at.slice(0, 4));
  const subject = m.subject.replace(/^(?:re|fw):\s*/i, "").toLowerCase();
  return { ...input, ...checked, facts, terms, flags, unsafe, subject };
}
type Prepared = ReturnType<typeof prepare>;
function related(a: Prepared, b: Prepared) {
  if (
    a.unsafe ||
    b.unsafe ||
    a.review ||
    b.review ||
    [a, b].some((x) => (x.changes?.category || x.raw.category) === "spam")
  )
    return false;
  if (a.m.from === b.m.from && a.subject === b.subject) return true;
  const brand = a.terms.brand;
  if (!brand || !b.terms.brand || compact(brand) !== compact(b.terms.brand))
    return false;
  const x = a.terms,
    y = b.terms;
  return !!(
    x.deadline &&
    x.deadline === y.deadline &&
    x.base &&
    x.base === y.base &&
    x.reels === y.reels &&
    x.stories === y.stories
  );
}
export function deals(inputs: Input[], today: string) {
  const groups: Prepared[][] = [];
  for (const p of inputs
    .map(prepare)
    .sort((a, b) => a.m.received_at.localeCompare(b.m.received_at))) {
    const group = groups.find((g) => g.some((a) => related(a, p)));
    if (group) group.push(p);
    else groups.push([p]);
  }
  return groups.map((g) =>
    g.reduce<Decision[]>((out, p) => {
      const prev = out.at(-1);
      const combined = { ...prev?.combined, ...p.facts };
      for (const key of Object.keys(p.changes || {}) as (keyof Facts)[]) {
        if (p.changes?.[key] === null) delete combined[key];
      }
      const context = g.slice(0, out.length + 1);
      out.push(decide(p, combined, context, today));
      return out;
    }, []),
  );
}
function decide(
  p: Prepared,
  combined: Facts,
  context: Prepared[],
  today: string,
) {
  const { m, raw, unsafe, changes, review } = p;
  const n = normalize(combined, m.received_at.slice(0, 4));
  const text = context.map((e) => e.subject + " " + e.m.body).join("\n");
  const risks = { ...p.flags };
  const lock = profile.current_exclusivity[0];
  let category = changes?.category ?? raw.category;
  const due = n.start ?? n.deadline;
  const days = due ? (Date.parse(due) - Date.parse(today)) / 86400000 : NaN;
  if (unsafe) category = "scam_or_phishing";
  else if (category !== "spam" && !review) {
    if (
      /smartphone/i.test(text) &&
      n.brand !== lock.brand &&
      today <= lock.until &&
      (!due || due <= lock.until)
    )
      risks.exclusivity =
        lock.brand +
        " blocks competing smartphone content through " +
        pretty(lock.until) +
        ".";
    if (
      /gambling|betting|fantasy[ -](?:sports?|cricket|football)|crypto|trading[ -]tips?/i.test(
        text,
      )
    )
      risks.content_rule =
        "This promotion conflicts with Riya’s content rules.";
    if (risks.exclusivity || risks.content_rule) category = "not_a_fit";
    if (/attached|attachment/i.test(m.body))
      risks.missing_attachment =
        "The referenced attachment is missing from the inbox.";
    if (!n.payment || !n.platform)
      risks.missing_terms =
        "Confirm the scope and compensation before committing.";
    if (n.assumed)
      risks.currency_unclear =
        "Currency is unstated. Confirm the INR assumption.";
    if (n.inr !== null && n.inr < n.base)
      risks.below_rate =
        rupees(n.base - n.inr) +
        " below your " +
        rupees(n.base) +
        " base rate.";
    if (n.shoutouts)
      risks.unpriced =
        "A shoutout has no listed rate. The comparison covers priced items only.";
    if (n.payment === "gifting")
      risks.gift_only =
        "Product value is not cash. Your base rate is " + rupees(n.base) + ".";
    if (n.usage === "perpetual" || Number(n.usage) > 3)
      risks.usage = "Price usage beyond three months separately.";
    if (/whitelisting/i.test(text))
      risks.whitelisting =
        "Ads would run under your handle. Agree limits and a separate fee.";
    if (n.deadline?.startsWith("delivery"))
      risks.relative_deadline =
        "Delivery date unknown. Confirm when the posting window starts.";
    if (n.deadline && Date.parse(n.deadline) < Date.parse(today))
      risks.overdue =
        "The posting deadline passed on " + pretty(n.deadline) + ".";
    if (/gst|tax details/i.test(m.body))
      risks.verify_agency =
        "Verify the agency with the brand before sharing tax details.";
  }
  const pending = !!review || context.some((x) => x.unverified.length > 0);
  const negotiation = !!(
    risks.below_rate ||
    risks.usage ||
    risks.whitelisting ||
    risks.gift_only
  );
  const action = unsafe
    ? "Report"
    : category === "spam"
      ? "Ignore"
      : pending
        ? "Review"
        : category === "not_a_fit"
          ? "Decline"
          : risks.overdue ||
              risks.missing_terms ||
              risks.missing_attachment ||
              category === "needs_more_info"
            ? "Ask for details"
            : negotiation
              ? "Negotiate"
              : !n.deadline ||
                  !n.usage ||
                  risks.currency_unclear ||
                  risks.verify_agency ||
                  risks.unpriced
                ? "Ask for details"
                : "Accept";
  const cost = n.base ? rupees(n.base) : "my standard fee";
  const lines: string[] = [];
  if (action === "Decline")
    lines.push(
      "I’m unable to take this on due to " +
        (risks.exclusivity
          ? "an existing exclusivity agreement."
          : "my content guidelines."),
    );
  else if (action === "Accept")
    lines.push(
      "The proposed terms look good to me. Could you send over the agreement for review?",
    );
  else {
    if (risks.overdue)
      lines.push(
        "The proposed date has passed. Is there a revised posting window?",
      );
    if (risks.missing_attachment)
      lines.push("Could you resend the missing brief?");
    if (risks.missing_terms)
      lines.push("Please share the deliverables, platforms and budget.");
    if (risks.below_rate || risks.gift_only)
      lines.push(
        "My base fee for this scope is " +
          cost +
          ". Can you accommodate that in cash?",
      );
    if (risks.currency_unclear) lines.push("Could you confirm the currency?");
    if (!n.deadline || risks.relative_deadline)
      lines.push("What dates do you have in mind?");
    if (!n.usage) lines.push("What usage rights would you need?");
    if (risks.usage || risks.whitelisting)
      lines.push(
        "My fee includes three months of paid usage. Can we price extended rights and any whitelisting separately?",
      );
    if (risks.verify_agency)
      lines.push(
        "Please have the brand confirm your role directly before we discuss tax details.",
      );
    if (!lines.length || risks.unpriced)
      lines.push("Could you confirm the full scope and fee breakdown?");
  }
  const draft = ["Ignore", "Report", "Review"].includes(action)
    ? null
    : "Hi,\n\nThanks for reaching out. " + lines.join(" ") + "\n\nBest,\nRiya";
  const urgency =
    days >= 0 ? (days <= 3 ? 30 : days <= 7 ? 20 : days <= 14 ? 10 : 0) : 0;
  const score =
    unsafe || action === "Ignore"
      ? 0
      : Math.min(
          100,
          raw.priority +
            urgency +
            Math.min(20, Math.floor((n.inr ?? 0) / 10000)) +
            (negotiation ? 10 : 0),
        );
  const name = n.brand || m.from;
  return {
    ...p,
    category,
    combined,
    n,
    risks,
    action,
    draft,
    score,
    name,
    pending,
    summary:
      name +
      " · " +
      labels[category] +
      (n.inr !== null
        ? " · " + rupees(n.inr)
        : n.gift
          ? " · Gift worth " + rupees(n.gift)
          : "") +
      (due ? " · " + pretty(due) : ""),
  };
}
export type Decision = ReturnType<typeof decide>;
export function todayGroups(groups: Decision[][]) {
  const all = groups
    .map((g) => g[g.length - 1])
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.m.received_at.localeCompare(a.m.received_at) ||
        a.m.id.localeCompare(b.m.id),
    );
  return {
    "Needs attention": all.filter(
      (d) => !d.unsafe && (d.score >= 30 || d.pending || d.risks.overdue),
    ),
    "Do not engage": all.filter((d) => d.unsafe),
    "Can wait": all.filter(
      (d) => !d.unsafe && d.score < 30 && !d.pending && !d.risks.overdue,
    ),
  };
}
