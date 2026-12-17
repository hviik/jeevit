import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import inbox from "../data/inbox.json";
import { profile, type Email, type Patch, type Raw } from "../shared/terms.ts";
import { deals, type Input } from "../shared/deals.ts";
import { local } from "./local.ts";
import { infer, prompt, defaultModel } from "./groq.ts";
import { evaluate } from "./evaluate.ts";
if (existsSync(".env")) process.loadEnvFile(".env");
const hash = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
type Result = { raw: Raw; review?: string };
export class Store {
  db: DatabaseSync;
  model: string;
  private idle() {
    return {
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
  }
  progress = this.idle();
  constructor(
    path = "inbox.sqlite",
    private key = process.env.GROQ_API_KEY,
    model = process.env.GROQ_MODEL || defaultModel,
    private request = fetch,
  ) {
    this.model = key ? model : "Local rules";
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS emails(id TEXT PRIMARY KEY,content TEXT);
 CREATE TABLE IF NOT EXISTS decisions(version INTEGER PRIMARY KEY, id TEXT, fingerprint TEXT, model TEXT, result TEXT, stats TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS cache ON decisions(fingerprint,version);
 CREATE TABLE IF NOT EXISTS overrides(content TEXT PRIMARY KEY, changes TEXT);
 CREATE TABLE IF NOT EXISTS evaluations(id INTEGER PRIMARY KEY, model TEXT, report TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);`);
    for (const m of inbox)
      this.db
        .prepare("INSERT OR REPLACE INTO emails VALUES(?,?)")
        .run(m.id, JSON.stringify(m));
  }
  fingerprint(m: Email) {
    return hash([m, prompt, this.model, "rules-3"]);
  }
  cached(m: Email) {
    const row = this.db
      .prepare(
        "SELECT version,result FROM decisions WHERE fingerprint=? ORDER BY version DESC LIMIT 1",
      )
      .get(this.fingerprint(m));
    if (row)
      return {
        ...(JSON.parse(String(row.result)) as Result),
        version: Number(row.version),
      };
  }
  override(m: Email, changes: Patch) {
    this.db
      .prepare("INSERT OR REPLACE INTO overrides VALUES(?,?)")
      .run(hash(m), JSON.stringify(changes));
  }
  reset() {
    if (this.progress.running) throw Error("Triage is running");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec(`
        DELETE FROM decisions;
        DELETE FROM overrides;
        DELETE FROM evaluations;
        COMMIT;
      `);
      this.progress = this.idle();
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  inputs(edits = true): Input[] {
    return inbox.map((m) => {
      const result = this.cached(m);
      const row =
        edits &&
        this.db
          .prepare("SELECT changes FROM overrides WHERE content=?")
          .get(hash(m));
      return {
        m,
        model: result ? this.model : "Local preview",
        ...result,
        raw: result?.raw ?? local(m),
        changes: row ? (JSON.parse(String(row.changes)) as Patch) : {},
      };
    });
  }
  evaluation(save = false) {
    const inputs = this.inputs(false);
    const report = {
      ...evaluate(deals(inputs, profile.today)),
      models: [...new Set(inputs.map((i) => i.model))],
      versions: inputs.map((i) => i.version ?? null),
    };
    if (save)
      this.db
        .prepare("INSERT INTO evaluations(model,report) VALUES(?,?)")
        .run(this.model, JSON.stringify(report));
    return report;
  }
  async run(id?: string, force = false) {
    if (this.progress.running) throw Error("A run is already in progress");
    const queue = inbox.filter((m) => !id || id === m.id);
    const p: Store["progress"] = (this.progress = {
      ...this.idle(),
      running: true,
      total: queue.length,
    });
    const start = performance.now();
    const worker = async () => {
      while (queue.length) {
        const m = queue.shift()!;
        const cached = !force && this.cached(m);
        if (cached && !cached.review) p.cached++;
        else {
          const begin = performance.now();
          const { raw, review, stats } = this.key
            ? await infer(m, this.key, this.model, this.request)
            : {
                raw: local(m),
                review: undefined,
                stats: { input: 0, output: 0, calls: 0 },
              };
          p.calls += stats.calls;
          p.input += stats.input;
          p.output += stats.output;
          if (review) p.review++;
          const result: Result = {
            raw: raw ?? {
              ...local(m),
              category: "needs_more_info",
              priority: 10,
            },
            review,
          };
          this.db
            .prepare(
              "INSERT INTO decisions(id,fingerprint,model,result,stats) VALUES(?,?,?,?,?)",
            )
            .run(
              m.id,
              this.fingerprint(m),
              this.model,
              JSON.stringify(result),
              JSON.stringify({ ...stats, ms: performance.now() - begin }),
            );
        }
        p.done++;
      }
    };
    // Keep reset locked until both workers have stopped writing, even on failure.
    const workers = await Promise.allSettled([worker(), worker()]);
    if (workers.some((result) => result.status === "rejected"))
      p.error = "Triage failed. Check the database and retry.";
    p.running = false;
    p.ms = Number((performance.now() - start).toFixed(2));
    return p;
  }
}
