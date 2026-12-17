import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion, MotionConfig } from "motion/react";
import {
  Inbox,
  Search,
  Sun,
  Moon,
  ChevronUp,
  ChevronDown,
  Keyboard,
  CalendarDays,
  ArrowDownWideNarrow,
  Mail,
} from "lucide-react";
import emails from "../data/inbox.json";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
type Email = (typeof emails)[number];
function sender(m: Email) {
  const [user, domain] = m.from.split("@");
  return (domain === "gmail.com" ? user : domain.split(".")[0])
    .split(/[-.]/)
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(" ");
}
function Avatar({ m }: { m: Email }) {
  const name = sender(m);
  return (
    <span
      aria-hidden
      className="avatar"
      style={
        {
          "--hue": (name.charCodeAt(1) * 61 + name.length * 19) % 360,
        } as React.CSSProperties
      }
    >
      {name[0]}
      {name.split(" ")[1]?.[0] || name[1]}
    </span>
  );
}
import { useMemo } from "react";
import {
  CalendarCheck,
  ChartColumn,
  Check,
  RotateCcw,
  RefreshCw,
  Command as Cmd,
  CircleCheck,
  CircleAlert,
  LoaderCircle,
  Play,
  X,
} from "lucide-react";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { deals, type Input } from "../shared/deals";
import { profile, labels, pretty, category, type Patch } from "../shared/terms";
import { DealSummarySkeleton, Detail, Evidence, SummaryError } from "./Detail";
import { useEvidence } from "./useEvidence";
import { CopyEmail } from "./CopyEmail";
import { browserInbox } from "./browserInbox";
import { Today, Evaluation, type Report } from "./Views";
import type { Store } from "../server/store";
const tabs = ["Inbox", "Today", "Evaluation"];
const icons = [Inbox, CalendarCheck, ChartColumn];
const resetKey = "jeevit:awaiting-triage";
type TriageNotice = { text: string; error?: boolean; emailId?: string };
function triageResult({
  done,
  total,
  cached,
  error,
}: Store["progress"]): TriageNotice {
  if (error || done !== total)
    return { text: "Triage failed. Try again.", error: true };
  if (total > 0 && cached === total)
    return { text: "Triage has already been run." };
  const fresh = done - cached;
  return {
    text:
      cached > 0
        ? `${fresh} new ${fresh === 1 ? "email" : "emails"} processed.`
        : "Triage complete.",
  };
}
async function api<T>(route: string, body?: object): Promise<T> {
  if (import.meta.env.VITE_BROWSER_INBOX) return browserInbox(route, body) as T;
  const res = await fetch(
    "/api/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok) throw Error("Request failed");
  return res.json();
}
function App() {
  const [dark, theme] = useState(localStorage.theme === "dark"),
    [selected, select] = useState("E-11"),
    [search, query] = useState(""),
    [asc, sort] = useState(false);
  const [tab, view] = useState(0),
    [modal, setModal] = useState(""),
    [live, changeDate] = useState(localStorage.live === "true"),
    [filter, choose] = useState("");
  const [inputs, setInputs] = useState<Input[]>([]),
    [model, setModel] = useState(""),
    [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false),
    [awaiting, setAwaiting] = useState(
      () => localStorage.getItem(resetKey) === "1",
    ),
    [resetting, setResetting] = useState(false),
    [resetError, setResetError] = useState(""),
    [running, setRunning] = useState(""),
    [notice, setNotice] = useState<(TriageNotice & { id: number }) | null>(
      null,
    ),
    [loadFailed, setLoadFailed] = useState(false),
    [message, tell] = useState(""),
    [editing, edit] = useState(false);
  const refreshId = useRef(0);
  function notify(result: TriageNotice) {
    setNotice({ ...result, id: performance.now() });
  }
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3320);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const input = useRef<HTMLInputElement>(null),
    article = useRef<HTMLElement>(null),
    prior = useRef<HTMLElement | null>(null);
  const today = live
    ? new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
    : profile.today;
  const groups = useMemo(() => deals(inputs, today), [inputs, today]);
  const decisions = groups.flat();
  const list = emails
    .filter((m) => {
      const d = decisions.find((x) => x.m.id === m.id);
      return (
        (!filter || d?.category === filter) &&
        [sender(m), m.from, m.subject, m.body, m.id, d?.name]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase())
      );
    })
    .sort(
      (a, b) => (asc ? 1 : -1) * a.received_at.localeCompare(b.received_at),
    );
  const m = list.find((e) => e.id === selected) || list[0],
    i = list.indexOf(m);
  const group = groups.find((g) => g.some((d) => d.m.id === m?.id)),
    d = group?.find((d) => d.m.id === m.id);
  const rerunning = running === "triage/" + m?.id;
  const rerunNotice =
    notice?.emailId && notice.emailId === m?.id ? notice : null;
  const feedback = notice && (
    <div
      key={notice.id}
      className={"triage-notice" + (notice.error ? " failed" : "")}
    >
      {notice.error ? <CircleAlert /> : <CircleCheck />}
      {notice.text}
    </div>
  );
  const activeSource = useEvidence(article, !tab && !editing ? d : undefined);
  const move = (n: number) => list[i + n] && select(list[i + n].id);
  function open(id: string) {
    view(0);
    choose("");
    query("");
    select(id);
    show("");
    setTimeout(
      () => document.querySelector<HTMLElement>(".row.chosen")?.focus(),
      40,
    );
  }
  async function refresh() {
    const id = ++refreshId.current;
    setLoadFailed(false);
    let data: { inputs: Input[]; model: string };
    try {
      data = await api("inbox");
      if (id !== refreshId.current) return;
      // After a reset, reveal only saved results, never the automatic local preview.
      const pending = awaiting && data.inputs.some((item) => !item.version);
      setInputs(
        pending ? data.inputs.filter((item) => item.version) : data.inputs,
      );
      setModel(data.model);
      if (pending) return data.inputs;
      if (awaiting) {
        setAwaiting(false);
        localStorage.removeItem(resetKey);
      }
    } catch {
      if (id === refreshId.current) setLoadFailed(true);
      return;
    }
    // Evaluation is independent of the summary and should never keep triage busy.
    api<Report>("eval").then(
      (result) => {
        if (id === refreshId.current) setReport(result);
      },
      () => {
        if (id === refreshId.current) tell("Could not load evaluation.");
      },
    );
    return data.inputs;
  }
  async function resetTriage() {
    if (busy) return;
    setBusy(true);
    setResetting(true);
    setResetError("");
    try {
      const result = await api<{ reset: boolean }>("triage/reset", {});
      if (!result.reset) throw Error("Reset failed");
      ++refreshId.current;
      setInputs([]);
      setReport(null);
      setAwaiting(true);
      setLoadFailed(false);
      choose("");
      query("");
      edit(false);
      tell("");
      show("");
      notify({ text: "Triage cleared." });
      localStorage.setItem(resetKey, "1");
    } catch {
      setResetError(
        "Couldn’t reset triage. Wait for any active run to finish and try again.",
      );
    } finally {
      setResetting(false);
      setBusy(false);
    }
  }
  async function run(route = "triage", resume = false) {
    if (busy) return;
    const emailId = route.split("/")[1];
    setBusy(true);
    if (!resume) {
      setNotice(null);
      setRunning(route);
    }
    try {
      let p = await api<Store["progress"]>(
        resume ? "progress" : route,
        resume ? undefined : {},
      );
      if (resume && !p.running) return;
      if (resume) setRunning("triage");
      // Cached runs can finish the entire queue before the POST returns.
      if (p.running && p.done === p.total) p = await api("progress");
      while (p.running) {
        tell("Analyzing " + p.done + " / " + p.total + " emails…");
        await new Promise((resolve) => setTimeout(resolve, 450));
        p = await api("progress");
      }
      if (route === "triage") {
        notify(triageResult(p));
        setRunning("");
      }
      tell(
        p.error ||
          (import.meta.env.VITE_BROWSER_INBOX
            ? ""
            : p.done +
              " processed · " +
              p.cached +
              " cached · " +
              p.review +
              " for review · " +
              p.calls +
              " API calls"),
      );
      const updated = await refresh();
      if (emailId) {
        const result = updated?.find((item) => item.m.id === emailId);
        if (
          p.error ||
          p.done !== 1 ||
          !result?.version ||
          result.version === d?.version
        )
          notify({ emailId, text: "Refresh failed. Try again.", error: true });
        else if (result.review)
          notify({ emailId, text: "Analysis needs review.", error: true });
        else notify({ emailId, text: "Analysis refreshed." });
      }
    } catch {
      if (emailId)
        notify({ emailId, text: "Refresh failed. Try again.", error: true });
      if (route === "triage")
        notify({ text: "Couldn’t check triage. Try again.", error: true });
      tell("Could not check triage. Reload to check progress.");
    } finally {
      setRunning("");
      setBusy(false);
    }
  }
  async function save(changes: Patch) {
    if (!m || busy) return;
    const old = inputs;
    setBusy(true);
    edit(false);
    setInputs(inputs.map((x) => (x.m.id === m.id ? { ...x, changes } : x)));
    try {
      await api("override/" + m.id, changes);
      tell("Corrections saved");
    } catch {
      setInputs(old);
      tell("Could not save. Previous values restored.");
    } finally {
      setBusy(false);
    }
  }
  const actions: [string, string, () => void][] = [
    ...tabs.map((name, i): [string, string, () => void] => [
      "Open " + name,
      String(i + 1),
      () => view(i),
    ]),
    [
      "Search inbox",
      "/",
      () => {
        view(0);
        setTimeout(() => input.current?.focus(), 60);
      },
    ],
    ["Next email", "J / ↓", () => move(1)],
    ["Previous email", "K / ↑", () => move(-1)],
    ["Toggle theme", "T", () => theme(!dark)],
    ["Run triage", "R", () => run()],
    [
      "Switch to " + (live ? "profile" : "live") + " date",
      "L",
      () => changeDate(!live),
    ],
    ["Keyboard shortcuts", "?", () => show("help")],
    ["Commands", "Ctrl K", () => show("palette")],
  ];
  if (!tab && m)
    actions.push(["Rerun email", "Shift R", () => run("triage/" + m.id)]);
  if (!tab && d) {
    if (!d.unsafe && !d.review)
      actions.push(["Edit fields", "E", () => edit(!editing)]);
    if (d.draft && d === group?.at(-1))
      actions.push([
        "Review draft",
        "D",
        () => {
          const el = document.querySelector<HTMLDetailsElement>(".draft");
          if (el) {
            el.open = true;
            el.querySelector("textarea")?.focus();
          }
        },
      ]);
  }
  useEffect(() => {
    refresh();
    run("", true);
  }, []);
  useEffect(() => {
    localStorage.live = String(live);
  }, [live]);
  useEffect(() => {
    localStorage.theme = dark ? "dark" : "light";
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    if (editing) document.querySelector<HTMLElement>(".editor select")?.focus();
  }, [editing]);
  useEffect(() => {
    edit(false);
    document.querySelector(".row.chosen")?.scrollIntoView({ block: "nearest" });
  }, [m, tab]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show("palette");
        return;
      }
      if (e.key === "Escape") {
        if (e.target === input.current) query("");
        else edit(false);
        (e.target as HTMLElement)?.blur();
        return;
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName)
      )
        return;
      const k =
        e.key === "ArrowDown"
          ? "J / ↓"
          : e.key === "ArrowUp"
            ? "K / ↑"
            : e.key.toLowerCase() === "j"
              ? "J / ↓"
              : e.key.toLowerCase() === "k"
                ? "K / ↑"
                : e.key === "R"
                  ? "Shift R"
                  : e.key.toUpperCase();
      if (tab && k.includes(" / ")) return;
      const a = actions.find((x) => x[1] === k);
      if (a) {
        e.preventDefault();
        a[2]();
        if (
          k.includes(" / ") &&
          (e.target as HTMLElement).classList.contains("row")
        )
          requestAnimationFrame(() =>
            document.querySelector<HTMLElement>(".row.chosen")?.focus(),
          );
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function show(next: string) {
    if (next && !modal && document.activeElement instanceof HTMLElement)
      prior.current = document.activeElement;
    setModal(next);
  }
  return (
    <MotionConfig reducedMotion="user">
      <header>
        <div className="logo">
          <svg viewBox="0 0 32 32" width="33" fill="currentColor" aria-hidden>
            <path d="M2 6h28L16 18zM2 10l12 10-6 6H2zM30 10v16H12z" />
          </svg>
          Jeevit
        </div>

        <nav>
          {tabs.map((s, i) => {
            const Icon = icons[i];
            return (
              <button
                key={s}
                aria-current={tab === i ? "page" : undefined}
                className={tab === i ? "active" : ""}
                onClick={() => view(i)}
              >
                <Icon />
                {s}
              </button>
            );
          })}
        </nav>
        <div className="grow" />
        <button
          title="Switch between profile date and current date"
          className="date"
          onClick={() => changeDate(!live)}
        >
          <CalendarDays />
          {live ? "Live · " : ""}
          {pretty(today)}
        </button>
        <button
          className="commands outlineBtn"
          onClick={() => show("palette")}
          aria-label="Commands"
        >
          <Cmd />
          <kbd>Ctrl K</kbd>
        </button>
        <button aria-label="Switch theme" onClick={() => theme(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </button>
        <span className="user" title={profile.name}>
          RM
        </span>
      </header>
      {tab && awaiting ? (
        <main className="page">
          <h1>{tabs[tab]}</h1>
          <p className="muted mt-3">
            Run triage on the full inbox to see results here.
          </p>
          <button className="outlineBtn mt-4" onClick={() => view(0)}>
            Back to inbox
          </button>
        </main>
      ) : tab === 1 ? (
        <Today groups={groups} open={open} />
      ) : tab === 2 ? (
        <Evaluation
          report={report}
          open={open}
          run={async () => {
            try {
              setReport(await api("eval", {}));
              tell("Evaluation saved");
            } catch {
              tell("Could not save evaluation. Try again.");
            }
          }}
        />
      ) : (
        <main>
          <section className="mailbox" aria-label="Email list">
            <div className="bar">
              <h1>Inbox</h1>
              <span className="count">{list.length}</span>
              <div className="grow" />
              <div className="triage-action">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => run()}
                  aria-busy={running === "triage"}
                >
                  {running === "triage" ? (
                    <>
                      <LoaderCircle className="spinner" /> Running…
                    </>
                  ) : (
                    <>
                      <Play /> Run triage
                    </>
                  )}
                </button>
                <div role="status" aria-atomic="true">
                  {!notice?.emailId && feedback}
                </div>
              </div>
              <button
                className="reset-trigger"
                aria-label="Reset triage"
                title="Reset triage"
                disabled={busy}
                onClick={() => {
                  setResetError("");
                  setNotice(null);
                  show("reset");
                }}
              >
                <RotateCcw />
                <span>Reset</span>
              </button>
            </div>
            <div className="tools" onFocus={() => setNotice(null)}>
              <label className="search">
                <Search />
                <input
                  ref={input}
                  value={search}
                  onChange={(e) => query(e.target.value)}
                  placeholder="Search inbox"
                  aria-label="Search inbox"
                />
                <kbd>/</kbd>
              </label>
              <select
                aria-label="Filter by category"
                className="outlineBtn"
                value={filter}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All categories</option>
                {category.options.map((c) => (
                  <option value={c} key={c}>
                    {labels[c]}
                  </option>
                ))}
              </select>
              <button
                className="outlineBtn sort"
                aria-label={asc ? "Oldest first" : "Newest first"}
                onClick={() => sort(!asc)}
              >
                <ArrowDownWideNarrow />
                <span>{asc ? "Oldest" : "Newest"}</span>
              </button>
            </div>
            <div className="scroll">
              {list.map((e) => {
                const x = decisions.find((a) => a.m.id === e.id);
                return (
                  <button
                    key={e.id}
                    aria-current={e === m}
                    className={"row " + (e === m ? "chosen" : "")}
                    onClick={() => select(e.id)}
                  >
                    {e === m && (
                      <motion.i
                        layoutId="indicator"
                        transition={{ duration: 0.16 }}
                      />
                    )}
                    <Avatar m={e} />
                    <strong className="truncate">{sender(e)}</strong>
                    <span className="truncate">{e.subject}</span>
                    {x ? (
                      <span
                        role="img"
                        aria-label={labels[x.category]}
                        title={labels[x.category]}
                        className={"signal " + x.category}
                      />
                    ) : (
                      <span />
                    )}
                    <time>
                      {pretty(e.received_at.slice(0, 10)).slice(0, -5)}
                    </time>
                  </button>
                );
              })}
              {!m && (
                <p className="p-6">
                  No matching messages. Try a different sender or subject.
                </p>
              )}
            </div>
          </section>
          {m && (
            <article
              key={m.id}
              ref={article}
              className={d?.version ? "processed-evidence" : undefined}
            >
              <div className="controls">
                <Mail />
                {m.id}
                {d && (
                  <span className={"badge " + d.category}>
                    {d.review ? "Needs review" : labels[d.category]}
                  </span>
                )}
                <div className="grow" />
                <CopyEmail
                  label="Copy email"
                  text="Copy email"
                  value={`From: ${m.from}\nSubject: ${m.subject}\nDate: ${m.received_at}\n\n${m.body}`}
                />
                <div className="rerun-action">
                  <button
                    aria-label="Rerun email"
                    title="Refresh email analysis (Shift+R)"
                    aria-busy={rerunning}
                    disabled={busy}
                    onClick={() => run("triage/" + m.id)}
                  >
                    {rerunning ? (
                      <RefreshCw className="spinner" />
                    ) : rerunNotice && !rerunNotice.error ? (
                      <Check className="rerun-done" />
                    ) : (
                      <RefreshCw />
                    )}
                  </button>
                  <div role="status" aria-atomic="true">
                    {rerunNotice && feedback}
                  </div>
                </div>
                {i + 1} of {list.length}
                <button
                  disabled={!i}
                  aria-label="Previous email"
                  onClick={() => move(-1)}
                >
                  <ChevronUp />
                </button>
                <button
                  aria-label="Next email"
                  disabled={i === list.length - 1}
                  onClick={() => move(1)}
                >
                  <ChevronDown />
                </button>
              </div>
              <div className="paper">
                <h2>
                  {d ? (
                    <Evidence subject d={d} active={activeSource} />
                  ) : (
                    m.subject
                  )}
                </h2>
                <div className="by">
                  <Avatar m={m} />
                  <div>
                    <strong>{sender(m)}</strong>
                    <div className="muted sender-address">
                      <span>{m.from}</span>
                      <CopyEmail
                        label="Copy sender email address"
                        value={m.from}
                      />
                    </div>
                  </div>
                  <div className="grow" />
                  <time>
                    {pretty(m.received_at.slice(0, 10)).slice(0, -5)},{" "}
                    {m.received_at.slice(11)}
                  </time>
                </div>
                <p className="body">
                  {d ? <Evidence d={d} active={activeSource} /> : m.body}
                </p>
                {loadFailed && <SummaryError retry={refresh} stale={!!d} />}
                {d && group ? (
                  <Detail
                    updating={running === "triage" || rerunning}
                    {...{
                      d,
                      group,
                      open,
                      save,
                      editing,
                      edit,
                    }}
                  />
                ) : awaiting &&
                  !rerunning &&
                  running !== "triage" &&
                  !loadFailed ? (
                  <section className="analysis">
                    <div className="sectionHead">
                      <Play />
                      <h3>Ready for triage</h3>
                    </div>
                    <p className="muted">
                      Select <strong>Run triage</strong> to analyze all{" "}
                      {emails.length} emails.
                    </p>
                  </section>
                ) : (
                  !loadFailed && <DealSummarySkeleton />
                )}
              </div>
            </article>
          )}
        </main>
      )}
      <footer>
        {!import.meta.env.VITE_BROWSER_INBOX && (
          <>
            <span className="dot" />
            {awaiting
              ? "Awaiting triage"
              : inputs.some((x) => !x.version)
                ? model === "Local rules"
                  ? "Local preview"
                  : "Preview · " + model
                : model || "Local inbox"}
          </>
        )}
        <span role="status">
          {tab && notice && !notice.emailId ? notice.text : message}
        </span>
        <div className="grow" />
        <span className="hints">
          <kbd>J</kbd>
          <kbd>K</kbd> Navigate <kbd>/</kbd> Search
        </span>
        <button onClick={() => show("help")}>
          <Keyboard />
          Shortcuts <kbd>?</kbd>
        </button>
      </footer>
      <Dialog.Root
        open={!!modal}
        onOpenChange={(v) => !v && !resetting && show("")}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content
            className="dialog"
            aria-describedby={
              modal === "reset" ? "reset-description" : undefined
            }
            onCloseAutoFocus={(e) => {
              if (prior.current?.isConnected) {
                e.preventDefault();
                prior.current.focus();
              }
            }}
          >
            <Dialog.Title>
              {modal === "reset"
                ? "Reset triage?"
                : modal === "help"
                  ? "Keyboard shortcuts"
                  : "Commands"}
              <Dialog.Close aria-label="Close" disabled={resetting}>
                <X />
              </Dialog.Close>
            </Dialog.Title>
            {modal === "reset" ? (
              <>
                <Dialog.Description id="reset-description" className="muted">
                  This permanently clears all triage results, corrections and
                  saved evaluations
                  {import.meta.env.VITE_BROWSER_INBOX
                    ? " in this browser"
                    : " in the local SQLite database"}
                  . Emails and drafts stay intact. The next run will analyze all{" "}
                  {emails.length} emails.
                </Dialog.Description>
                {resetError && (
                  <p className="danger mt-3" role="alert">
                    {resetError}
                  </p>
                )}
                <div className="flex justify-end gap-3 mt-6">
                  <Dialog.Close className="outlineBtn" disabled={resetting}>
                    Cancel
                  </Dialog.Close>
                  <button
                    className="confirm-reset"
                    disabled={busy}
                    onClick={resetTriage}
                  >
                    {resetting ? "Resetting…" : "Reset triage"}
                  </button>
                </div>
              </>
            ) : modal === "help" ? (
              actions.map(([s, k]) => (
                <div key={s} className="shortcut">
                  {s}
                  <kbd>{k}</kbd>
                </div>
              ))
            ) : (
              <Command label="Commands">
                <Command.Input placeholder="Find a command or email…" />
                <Command.List>
                  <Command.Empty>No matches</Command.Empty>
                  {actions.map(([s, k, act]) => (
                    <Command.Item
                      key={s}
                      value={s}
                      onSelect={() => {
                        show("");
                        act();
                      }}
                    >
                      {s}
                      <kbd>{k}</kbd>
                    </Command.Item>
                  ))}
                  {emails.map((m) => (
                    <Command.Item key={m.id} onSelect={() => open(m.id)}>
                      {m.id} · {m.subject}
                    </Command.Item>
                  ))}
                </Command.List>
              </Command>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
