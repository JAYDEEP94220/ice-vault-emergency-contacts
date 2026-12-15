import { DurableObject } from "cloudflare:workers";

const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (status) => reply({ error: true }, status);
const digest = async (value) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  ).join(".");
const encoded = (s, n) =>
  typeof s === "string" && s.length === n && /^[A-Za-z0-9+/]+=*$/.test(s);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/api/vault") return fail(404);
    if (req.method === "POST") {
      if (
        req.headers.get("Origin") !== url.origin ||
        req.headers.get("Content-Type") !== "application/json"
      )
        return fail(403);
      if (
        !(
          Number(req.headers.get("content-length")) > 0 &&
          Number(req.headers.get("content-length")) < 100000
        )
      )
        return fail(413);
      const key = req.headers.get("CF-Connecting-IP") || "local";
      if (!(await env.LIMIT.limit({ key })).success) return fail(429);
    } else if (req.method !== "GET") return fail(405);
    return env.VAULT.getByName("owner").fetch(req);
  },
};

export class Vault extends DurableObject {
  async fetch(req) {
    const store = this.ctx.storage;
    if (req.method === "GET") {
      const v = await store.get("record");
      return reply({ salt: v?.salt || null });
    }
    let input;
    try {
      input = await req.json();
    } catch {
      return fail(400);
    }
    if (!encoded(input?.proof, 44)) return fail(400);
    const verifier = await digest(input.proof);
    return this.ctx.blockConcurrencyWhile(async () => {
      const v = await store.get("record");
      if (!v) {
        if (
          input.action !== "create" ||
          !encoded(input.salt, 24) ||
          !this.env.SETUP_CODE ||
          this.env.SETUP_CODE.length < 20 ||
          input.code !== this.env.SETUP_CODE
        )
          return fail(403);
      } else {
        if (verifier !== v.verifier) return fail(403);
        if (input.action === "open")
          return reply({ box: v.box, version: v.version });
        if (input.action !== "save" || input.version !== v.version)
          return fail(409);
      }
      const box = input.box;
      if (
        !encoded(box?.iv, 16) ||
        typeof box.data !== "string" ||
        box.data.length < 24 ||
        !encoded(box.data, box.data.length)
      )
        return fail(400);
      const version = (v?.version || 0) + 1;
      await store.put("record", {
        version,
        verifier,
        salt: v?.salt || input.salt,
        box: { iv: box.iv, data: box.data },
      });
      return reply({ version });
    });
  }
}
