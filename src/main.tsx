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
  RefreshCw,
  Command as Cmd,
  Play,
  X,
} from "lucide-react";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { deals, type Input } from "../shared/deals";
import {
  profile,
  labels,
  pretty,
  category,
  type Key,
  type Patch,
} from "../shared/terms";
import { Detail, Evidence } from "./Detail";
import { CopyEmail } from "./CopyEmail";
import { Today, Evaluation, type Report } from "./Views";
import type { Store } from "../server/store";
const tabs = ["Inbox", "Today", "Evaluation"];
const icons = [Inbox, CalendarCheck, ChartColumn];
async function api<T>(route: string, body?: object): Promise<T> {
  const res = await fetch(
    "/api/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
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
    [message, tell] = useState(""),
    [editing, edit] = useState(false),
    [sourcesVisible, setSourcesVisible] = useState(false),
    [sourceRequest, setSourceRequest] = useState<{
      id: string;
      key: Key;
    } | null>(null),
    [activeSource, setActiveSource] = useState<{ id: string; key: Key } | null>(
      null,
    );
  const input = useRef<HTMLInputElement>(null),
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
  function showSource(id: string, key: Key) {
    if (id !== m?.id) {
      choose("");
      query("");
      select(id);
    }
    setSourceRequest({ id, key });
  }
  useEffect(() => {
    if (!sourceRequest || m?.id !== sourceRequest.id) return;
    const passage = document.querySelector<HTMLElement>(
      `article [data-source~="${sourceRequest.key}"]`,
    );
    if (!passage) return;
    const reducedMotion = matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    setActiveSource(null);
    passage.scrollIntoView({
      block: "center",
      behavior: reducedMotion ? "instant" : "smooth",
    });
    const frame = requestAnimationFrame(() => setActiveSource(sourceRequest));
    const timer = window.setTimeout(() => setActiveSource(null), 1250);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      setActiveSource(null);
    };
  }, [sourceRequest, m?.id]);
  async function refresh() {
    try {
      const data = await api<{ inputs: Input[]; model: string }>("inbox");
      setInputs(data.inputs);
      setModel(data.model);
      setReport(await api<Report>("eval"));
    } catch {
      tell("Could not load analysis. Check the server and retry.");
    }
  }
  async function run(route = "triage", resume = false) {
    if (busy) return;
    setBusy(true);
    try {
      let p = await api<Store["progress"]>(
        resume ? "progress" : route,
        resume ? undefined : {},
      );
      if (resume && !p.running) return;
      while (p.running) {
        tell("Analyzing " + p.done + " / " + p.total + " emails…");
        await new Promise((resolve) => setTimeout(resolve, 450));
        p = await api("progress");
      }
      tell(
        p.error ||
          p.done +
            " processed · " +
            p.cached +
            " cached · " +
            p.review +
            " for review · " +
            p.calls +
            " API calls",
      );
      await refresh();
    } catch {
      tell("Could not check triage. Reload to check progress.");
    } finally {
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
  if (!tab && d) {
    actions.push(["Rerun email", "Shift R", () => run("triage/" + d.m.id)]);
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
      {tab === 1 ? (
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
              <button className="primary" disabled={busy} onClick={() => run()}>
                <Play />
                {busy ? "Working…" : "Run triage"}
              </button>
            </div>
            <div className="tools">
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
              className={sourcesVisible ? "sources-visible" : undefined}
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
                <button
                  aria-pressed={sourcesVisible}
                  onClick={() => setSourcesVisible(!sourcesVisible)}
                >
                  Show sources
                </button>
                <CopyEmail
                  label="Copy email"
                  text="Copy email"
                  value={`From: ${m.from}\nSubject: ${m.subject}\nDate: ${m.received_at}\n\n${m.body}`}
                />
                <button
                  aria-label="Rerun email"
                  disabled={busy}
                  onClick={() => run("triage/" + m.id)}
                >
                  <RefreshCw />
                </button>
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
                    <Evidence
                      subject
                      d={d}
                      active={
                        activeSource?.id === m.id ? activeSource.key : undefined
                      }
                    />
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
                  {d ? (
                    <Evidence
                      d={d}
                      active={
                        activeSource?.id === m.id ? activeSource.key : undefined
                      }
                    />
                  ) : (
                    m.body
                  )}
                </p>
                {d && group ? (
                  <Detail
                    {...{
                      d,
                      group,
                      showSource,
                      open,
                      save,
                      editing,
                      edit,
                    }}
                  />
                ) : (
                  <div className="skeleton" role="status">
                    {message || "Loading deal summary…"}
                  </div>
                )}
              </div>
            </article>
          )}
        </main>
      )}
      <footer>
        <span className="dot" />
        {inputs.some((x) => !x.version)
          ? model === "Local rules"
            ? "Local preview"
            : "Preview · " + model
          : model || "Local inbox"}
        <span role="status">{message}</span>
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
      <Dialog.Root open={!!modal} onOpenChange={(v) => !v && show("")}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content
            className="dialog"
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              if (prior.current?.isConnected) {
                e.preventDefault();
                prior.current.focus();
              }
            }}
          >
            <Dialog.Title>
              {modal === "help" ? "Keyboard shortcuts" : "Commands"}
              <Dialog.Close aria-label="Close">
                <X />
              </Dialog.Close>
            </Dialog.Title>
            {modal === "help" ? (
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
