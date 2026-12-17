import { useEffect, useState, type ReactNode } from "react";
import {
  LoaderCircle,
  CircleAlert,
  Pencil,
  ShieldAlert,
  TriangleAlert,
  Copy,
  FilePenLine,
  History,
  ScanText,
  ArrowUpRight,
} from "lucide-react";
import {
  keys,
  labels,
  category,
  rupees,
  pretty,
  type Patch,
  type Key,
  type Facts,
} from "../shared/terms";
import type { Decision } from "../shared/deals";

const titles = {
  brand: "Brand",
  contact: "Contact",
  amount: "Cash fee",
  gift: "Gift value",
  deliverables: "Deliverables",
  deadline: "Posting window",
  usage: "Usage rights",
  request: "Requested action",
};
export function Evidence({
  d,
  active,
  subject = false,
}: {
  d: Decision;
  active?: Key;
  subject?: boolean;
}) {
  const source = subject ? d.m.subject : d.m.body;
  const offset = subject ? 0 : d.m.subject.length + 1;
  const spans = keys.flatMap((k) => {
    const f = d.facts[k];
    if (!f || f.start < 0) return [];
    const start = Math.max(0, f.start - offset);
    const end = Math.min(source.length, f.end - offset);
    return start < end ? [{ k, start, end }] : [];
  });
  const cuts = [
    ...new Set([0, source.length, ...spans.flatMap((s) => [s.start, s.end])]),
  ].sort((a, b) => a - b);
  return (
    <>
      {cuts.slice(1).map((end, i) => {
        const start = cuts[i],
          value = source.slice(start, end);
        const options = spans.filter((s) => s.start <= start && s.end >= end);
        return options.length ? (
          <span
            key={end}
            className={
              options.some(({ k }) => k === active)
                ? "evidence source-tint"
                : "evidence"
            }
            data-source={options.map(({ k }) => k).join(" ")}
          >
            {value}
          </span>
        ) : (
          value
        );
      })}
    </>
  );
}
function Editor({ d, save }: { d: Decision; save: (patch: Patch) => void }) {
  const [values, set] = useState<Patch>(d.changes ?? {});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(values);
      }}
      className="editor"
    >
      <p>
        Corrections apply to this email and carry forward. Clear a field to
        remove it. Use a currency with each amount.
      </p>
      <label>
        Category
        <select
          value={values.category ?? d.category}
          onChange={(e) =>
            set({ ...values, category: category.parse(e.target.value) })
          }
        >
          {category.options.map((c) => (
            <option key={c} value={c}>
              {labels[c]}
            </option>
          ))}
        </select>
      </label>
      {keys.map((k) => (
        <label key={k}>
          {titles[k]}
          <input
            maxLength={500}
            value={k in values ? (values[k] ?? "") : (d.facts[k]?.value ?? "")}
            onChange={(e) => set({ ...values, [k]: e.target.value || null })}
          />
        </label>
      ))}
      <div className="flex gap-2">
        <button className="primary">Save changes</button>
        <button type="button" onClick={() => save({})}>
          Reset corrections
        </button>
      </div>
    </form>
  );
}
function Draft({ draft, id }: { draft: string; id: string }) {
  const [value, set] = useState(() => localStorage.getItem(id) ?? draft);
  const [status, message] = useState("");
  return (
    <details className="draft">
      <summary>
        <FilePenLine />
        Review draft reply
      </summary>
      <textarea
        aria-label="Draft reply"
        value={value}
        onChange={(e) => {
          set(e.target.value);
          localStorage.setItem(id, e.target.value);
          message("Saved on this device");
        }}
      />
      <div className="flex items-center gap-2 flex-wrap">
        <button
          className="outlineBtn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              message("Copied");
            } catch {
              message("Select and copy the draft manually.");
            }
          }}
        >
          <Copy />
          Copy draft
        </button>
        <button
          onClick={() => {
            set(draft);
            localStorage.removeItem(id);
            message("Draft reset");
          }}
        >
          Reset
        </button>
        <span role="status" className="muted">
          {status || "Nothing is sent."}
        </span>
      </div>
    </details>
  );
}
function term(k: Key, f: Facts, d: Decision) {
  const n = d.n;
  if (k === "amount" && n.inr !== null)
    return (
      (n.currency === "USD" ? "USD " + n.fee + " · " : "") +
      rupees(n.inr) +
      (n.assumed ? " assumed" : "") +
      (n.base ? " / " + rupees(n.base) + " base" : "")
    );
  if (k === "deadline" && n.deadline && !n.deadline.includes("delivery"))
    return (n.start ? pretty(n.start) + " – " : "") + pretty(n.deadline);
  return f[k]?.value;
}
function SummaryHeading({ children }: { children: ReactNode }) {
  return (
    <div className="sectionHead">
      <ScanText />
      <h3>Deal summary</h3>
      <div className="grow" />
      {children}
    </div>
  );
}

function SummaryProgress({ label }: { label: string }) {
  return (
    <span className="summary-progress" role="status">
      <LoaderCircle className="spinner" />
      {label}
    </span>
  );
}

export function DealSummarySkeleton() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 150);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <section className="analysis">
      <SummaryHeading>
        <SummaryProgress label="Analyzing" />
      </SummaryHeading>
      <div className="summary-placeholder" aria-busy="true">
        {[
          [44, 54],
          [36, 38],
          [60, 78],
          [49, 48],
        ].map(([label, value]) => (
          <div className="fact" key={label} aria-hidden="true">
            <span style={{ width: label + "%" }} />
            <span style={{ width: value + "%" }} />
          </div>
        ))}
        <span style={{ width: "88%" }} />
        <span style={{ width: "56%" }} />
      </div>
    </section>
  );
}

export function SummaryError({
  stale,
  retry,
}: {
  stale: boolean;
  retry: () => void;
}) {
  return (
    <div className="summary-error" role="alert">
      <CircleAlert />
      {stale
        ? "Couldn’t refresh the deal summary."
        : "Couldn’t load the deal summary."}
      <button onClick={retry}>Retry</button>
    </div>
  );
}

export function Detail({
  d,
  updating,
  group,
  open,
  save,
  editing,
  edit,
}: {
  d: Decision;
  updating: boolean;
  group: Decision[];
  open: (id: string) => void;
  save: (patch: Patch) => void;
  editing: boolean;
  edit: (v: boolean) => void;
}) {
  const latest = group.at(-1)!,
    f = d.combined;
  const correction = Object.keys(d.changes || {}).length;
  const rows: ReactNode[] = keys.map((k) => {
    const fact = f[k];
    const unverified = d.unverified.includes(k) || (!!fact && fact.start < 0);
    if (!fact && !unverified) return null;
    const current = fact?.id === d.m.id && !unverified;
    return (
      <div
        key={k}
        id={"fact-" + k}
        className="fact"
        tabIndex={current ? 0 : undefined}
        data-evidence-key={current ? k : undefined}
      >
        <span>{titles[k]}</span>
        <strong>
          {term(k, f, d)}
          {fact?.edited ? " · edited" : ""}
          {unverified && <small className="unverified">Unverified</small>}
          {fact && fact.id !== d.m.id && (
            <small className="fact-origin">Source email {fact.id}</small>
          )}
        </strong>
      </div>
    );
  });
  return (
    <>
      {latest !== d && (
        <button className="latest" onClick={() => open(latest.m.id)}>
          Newer terms available · {latest.m.id}
          <ArrowUpRight />
        </button>
      )}
      <section className="analysis summary-ready">
        <SummaryHeading>
          {updating && <SummaryProgress label="Updating" />}
          {!!correction && <small>Corrected</small>}
          {!!correction && d.unsafe && (
            <button onClick={() => save({})}>Reset corrections</button>
          )}
          {!d.unsafe && !d.review && (
            <button onClick={() => edit(!editing)}>
              <Pencil />
              {editing ? "Cancel" : "Edit"}
            </button>
          )}
        </SummaryHeading>
        {editing ? (
          <Editor d={d} save={save} />
        ) : (
          <>
            {d.review && (
              <p role="alert">
                Needs review · {d.review}. Rerun this message to try again.
              </p>
            )}
            {rows}
            {d.n.platform && (
              <div className="fact">
                <span>Platform</span>
                <strong>
                  {d.n.platform
                    .split(", ")
                    .map((p) => (p === "instagram" ? "Instagram" : "YouTube"))
                    .join(" + ")}
                  {!d.combined.deliverables?.value
                    .toLowerCase()
                    .match(/instagram|youtube/) && " · inferred"}
                </strong>
              </div>
            )}
            {d.n.payment && (
              <div className="fact">
                <span>Payment</span>
                <strong>{d.n.payment === "cash" ? "Cash" : "Gifting"}</strong>
              </div>
            )}
            {Object.entries(d.risks).map(([risk, reason]) => (
              <div key={risk} className={"risk " + (d.unsafe ? "danger" : "")}>
                {d.unsafe ? <ShieldAlert /> : <TriangleAlert />}
                {reason}
              </div>
            ))}
            {latest === d && (
              <div className="next">
                <span>Next step</span>
                <strong>{d.action}</strong>
                {!d.draft && <span className="muted">No draft</span>}
              </div>
            )}
          </>
        )}
      </section>
      {group.length > 1 && (
        <details className="history">
          <summary>
            <History />
            Deal history · {group.length} emails
          </summary>
          {group.map((x) => (
            <button key={x.m.id} onClick={() => open(x.m.id)}>
              {x.m.id} · {x.m.received_at.slice(0, 10)} ·{" "}
              {x.n.inr !== null ? rupees(x.n.inr) : "—"} · {x.m.from}
            </button>
          ))}
        </details>
      )}
      {latest === d && d.draft && (
        <Draft
          key={d.draft}
          draft={d.draft}
          id={"draft:" + d.m.id + ":" + d.draft}
        />
      )}
      <p className="mt-5 muted text-xs">
        {d.model} · {d.version ? "Version " + d.version : "Unsaved"}
        {d.unsafe ? " · Reply disabled" : ""}
      </p>
    </>
  );
}
