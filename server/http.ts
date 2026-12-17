import { createServer } from "node:http";
import { Store } from "./store.ts";
import { deals, todayGroups } from "../shared/deals.ts";
import { profile, patch } from "../shared/terms.ts";
import inbox from "../data/inbox.json";
const store = new Store();
createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  function send(data: unknown, status = 200) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  }
  try {
    const { pathname, searchParams } = new URL(req.url!, "http://localhost");
    const message = inbox.find((m) => m.id === pathname.split("/")[3]);
    if (req.method === "GET") {
      if (pathname === "/api/inbox")
        return send({ inputs: store.inputs(), model: store.model });
      if (pathname === "/api/progress") return send(store.progress);
      if (pathname === "/api/today")
        return send(
          todayGroups(
            deals(
              store.inputs(),
              searchParams.has("live")
                ? new Date().toLocaleDateString("sv-SE", {
                    timeZone: "Asia/Kolkata",
                  })
                : profile.today,
            ),
          ),
        );
      if (pathname === "/api/eval") return send(store.evaluation());
    }
    if (req.method === "POST") {
      if (
        req.headers["content-type"]?.split(";")[0] !== "application/json" ||
        (req.headers.origin &&
          !["http://127.0.0.1:5173", "http://localhost:5173"].includes(
            req.headers.origin,
          ))
      )
        return send({ error: "Invalid origin or content type" }, 403);
      if (pathname === "/api/triage/reset") {
        if (store.progress.running)
          return send({ error: "Triage is running" }, 409);
        store.reset();
        return send({ reset: true });
      }
      if (
        pathname === "/api/triage" ||
        (pathname === "/api/triage/" + message?.id && message)
      ) {
        if (store.progress.running)
          return send({ error: "Already running" }, 409);
        void store.run(message?.id, !!message || searchParams.has("force"));
        return send(store.progress, 202);
      }
      if (message && pathname === "/api/override/" + message.id) {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 12000) return send({ error: "Too large" }, 413);
        }
        store.override(message, patch.parse(JSON.parse(body)));
        return send({ saved: true });
      }
      if (pathname === "/api/eval") return send(store.evaluation(true));
    }
    send({ error: "Unknown route" }, 404);
  } catch {
    send({ error: "Request failed" }, 400);
  }
}).listen(8787, "127.0.0.1", () => console.log("API on http://127.0.0.1:8787"));
