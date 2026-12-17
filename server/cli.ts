import { writeFileSync, mkdirSync } from "node:fs";
import { Store } from "./store.ts";
import { deals, todayGroups } from "../shared/deals.ts";
import { profile } from "../shared/terms.ts";
const store = new Store();
const today = process.argv.includes("--live")
  ? new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
  : profile.today;
const stats = await store.run(undefined, process.argv.includes("--force"));
if (stats.error) throw Error(stats.error);
mkdirSync("output", { recursive: true });
const metric = JSON.stringify(stats);
if (process.argv[2] === "eval") {
  const result = store.evaluation(true);
  writeFileSync(
    "output/evaluation.json",
    JSON.stringify({ result, stats }, null, 2),
  );
  console.log(result, metric);
} else {
  const groups = deals(store.inputs(), today);
  writeFileSync("output/deals.json", JSON.stringify(groups, null, 2));
  const escape = (s: string) =>
    s
      .replace(/[&<>\[\]\\*_\x60#|!]/g, (c) => "&#" + c.charCodeAt(0) + ";")
      .replace(/[\r\n]+/g, " ");
  const md = ["# Today · " + today, escape(store.model)];
  for (const [title, items] of Object.entries(todayGroups(groups))) {
    md.push("## " + title);
    for (const d of items)
      md.push(
        "- **" +
          d.action +
          "** · " +
          escape(d.summary) +
          " — " +
          escape(Object.values(d.risks)[0] || d.review || d.m.subject),
      );
  }
  console.log(md.join("\n\n"), metric);
  for (const group of groups) {
    const d = group.at(-1)!;
    md.push(
      "## " + escape(d.summary),
      ...group.map((x) =>
        escape(
          [
            x.m.id,
            x.m.from,
            x.summary,
            x.combined.deliverables?.value,
            x.combined.usage?.value,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      ),
      ...Object.values(d.risks),
      d.action,
      d.draft || d.review || "No reply.",
    );
  }
  writeFileSync("output/today.md", md.join("\n\n"));
}
