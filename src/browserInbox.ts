import inbox from "../data/inbox.json";
import { deals, type Input } from "../shared/deals";
import { patch, profile, type Patch, type Raw } from "../shared/terms";
import { evaluate } from "../server/evaluate";
import { local } from "../server/local";
import type { Store } from "../server/store";

const model = "Local rules";
const storageKey = "jeevit:inbox:v1";
type InboxState = {
  decisions: Record<string, { raw: Raw; version: number }>;
  changes: Record<string, Patch>;
  version: number;
};

const idle: Store["progress"] = {
  running: false,
  done: 0,
  total: 0,
  cached: 0,
  calls: 0,
  input: 0,
  output: 0,
  ms: 0,
  review: 0,
  error: "",
};

function inputs(state: InboxState, edits = true): Input[] {
  return inbox.map((m) => {
    const decision = state.decisions[m.id];
    return {
      m,
      model: decision ? model : "Local preview",
      raw: decision?.raw ?? local(m),
      version: decision?.version,
      changes: edits ? state.changes[m.id] : undefined,
    };
  });
}

export function browserInbox(
  route: string,
  body?: object,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage,
): unknown {
  if (route === "progress" && !body) return idle;
  if (route === "triage/reset" && body) {
    storage.removeItem(storageKey + ":evaluation");
    storage.removeItem(storageKey);
    return { reset: true };
  }
  const saved = storage.getItem(storageKey);
  const state: InboxState = saved
    ? JSON.parse(saved)
    : { decisions: {}, changes: {}, version: 0 };
  if (route === "inbox" && !body) return { inputs: inputs(state), model };
  if (route === "eval") {
    const records = inputs(state, false);
    const report = {
      ...evaluate(deals(records, profile.today)),
      models: [...new Set(records.map((item) => item.model))],
      versions: records.map((item) => item.version ?? null),
    };
    if (body)
      storage.setItem(storageKey + ":evaluation", JSON.stringify(report));
    return report;
  }

  const [action, id] = route.split("/");
  const message = inbox.find((m) => m.id === id);
  if (body && action === "override" && message) {
    state.changes[message.id] = patch.parse(body);
    storage.setItem(storageKey, JSON.stringify(state));
    return { saved: true };
  }

  if (body && (route === "triage" || (action === "triage" && message))) {
    const start = performance.now();
    const queue = message ? [message] : inbox;
    let cached = 0;
    for (const m of queue) {
      if (!message && state.decisions[m.id]) cached++;
      else state.decisions[m.id] = { raw: local(m), version: ++state.version };
    }
    storage.setItem(storageKey, JSON.stringify(state));
    return {
      ...idle,
      done: queue.length,
      total: queue.length,
      cached,
      ms: performance.now() - start,
    };
  }

  throw Error("Unknown inbox action");
}
