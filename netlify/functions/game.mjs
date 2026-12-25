import { getStore } from "@netlify/blobs";

// One blob per player, so phones never overwrite each other.
const room = v => /^[a-z0-9]{1,20}$/.test(v || "") ? v : "home";
const clean = v => typeof v === "string" ? v.trim().slice(0, 20) : "";
const reply = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });

export default async req => {
  const store = getStore({ name: "quiz", consistency: "strong" });
  if (req.method === "GET") {
    const prefix = room(new URL(req.url).searchParams.get("room")) + "/";
    const { blobs } = await store.list({ prefix });
    const all = await Promise.all(blobs.slice(0, 30).map(b => store.get(b.key, { type: "json" })));
    return reply(all.filter(Boolean).map(p => ({ name: p.name, ...p.pub })));
  }
  const text = await req.text();
  if (text.length > 12000) return reply({ error: "Too large" }, 413);
  let b;
  try { b = JSON.parse(text); } catch { return reply({ error: "Bad request" }, 400); }
  const name = clean(b?.name);
  if (!name) return reply({ error: "Name needed" }, 400);
  const key = room(b.room) + "/" + encodeURIComponent(name.toLowerCase());
  if (b.action === "join") {
    const old = await store.get(key, { type: "json" });
    return reply({ exists: !!old, state: b.claim ? old?.state ?? null : null });
  }
  if (b.action === "remove") { await store.delete(key); return reply({ ok: true }); }
  if (b.action === "save") {
    const num = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v)) || 0));
    const pub = {
      done: num(b.pub?.done, 8),
      pts: (Array.isArray(b.pub?.pts) ? b.pub.pts : []).slice(0, 8).map(v => num(v, 12)),
      tie: b.pub?.tie == null ? null : num(b.pub.tie, 1e6)
    };
    await store.setJSON(key, { name, pub, state: b.state });
    return reply({ ok: true });
  }
  return reply({ error: "Unknown action" }, 400);
};
export const config = { path: "/api/game", method: ["GET", "POST"] };
