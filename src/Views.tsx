import { ArrowUpRight, ShieldAlert } from "lucide-react";
import { category, labels } from "../shared/terms";
import { todayGroups, type Decision } from "../shared/deals";
import type { Store } from "../server/store";
export type Report = ReturnType<Store["evaluation"]>;
export function Today({
  groups,
  open,
}: {
  groups: Decision[][];
  open: (id: string) => void;
}) {
  return (
    <main className="page">
      <h1>Today</h1>
      <p className="muted">{groups.length} conversations · Latest terms only</p>
      {Object.entries(todayGroups(groups)).map(([name, items]) => (
        <details key={name} open={name !== "Can wait"}>
          <summary>
            {name} <span className="count">{items.length}</span>
          </summary>
          {items.map((d) => (
            <button className="deal" key={d.m.id} onClick={() => open(d.m.id)}>
              <span className="count">
                {d.unsafe ? <ShieldAlert /> : d.score}
              </span>
              <span>
                <strong>{d.summary}</strong>
                <span className="muted block">
                  {d.review || Object.values(d.risks)[0] || d.m.subject}
                </span>
              </span>
              <span className={"action " + d.category}>{d.action}</span>
              <ArrowUpRight />
            </button>
          ))}
        </details>
      ))}
    </main>
  );
}
export function Evaluation({
  report: r,
  open,
  run,
}: {
  report: Report | null;
  open: (id: string) => void;
  run: () => void;
}) {
  if (!r)
    return (
      <main className="page">
        <p role="status">Loading evaluation…</p>
      </main>
    );
  return (
    <main className="page">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h1>Evaluation</h1>
        <button className="primary" onClick={run}>
          Save evaluation run
        </button>
      </div>
      <p className="muted">
        {r.models.join(" + ")} · 12 Nov 2026 · Before corrections
      </p>
      <section className="metrics">
        {[
          ["Category accuracy", r.correct, r.total],
          ["Normalized fields", r.matched, r.fields],
          ["Risk recall", r.detected, r.risks],
        ].map(([title, n, total]) => (
          <div key={title}>
            <span>{title}</span>
            <h2>
              {Math.round((Number(n) / Number(total)) * 100)}%{" "}
              <small>
                {n} / {total}
              </small>
            </h2>
          </div>
        ))}
      </section>
      <h3>Confusion matrix</h3>
      <p className="muted">
        Rows show expected categories. Columns show predictions.
      </p>
      <div className="overflow-auto">
        <table>
          <thead>
            <tr>
              <th>Expected</th>
              {category.options.map((c) => (
                <th key={c}>{labels[c]}</th>
              ))}
              <th>Review</th>
            </tr>
          </thead>
          <tbody>
            {r.matrix.map((row, i) => (
              <tr key={i}>
                <th>{labels[category.options[i]]}</th>
                {row.map((n, j) => (
                  <td
                    key={j}
                    className={i === j ? "chosen" : n ? "danger" : ""}
                  >
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Differences · {r.misses.length}</h3>
      {r.misses.length === 0 && (
        <p className="muted">
          All annotated checks matched on this small inbox. Unlisted fields and
          extra flags are unscored.
        </p>
      )}
      {r.misses.map((x, i) => (
        <button className="mismatch" key={i} onClick={() => open(x.id)}>
          {x.id} · {x.field} · Expected {String(x.expected)}, got{" "}
          {String(x.actual)} <ArrowUpRight />
        </button>
      ))}
    </main>
  );
}
