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
    const id = req.headers.get("X-Vault-ID") || "";
    if (id && !/^[a-z0-9][a-z0-9_-]{3,31}$/.test(id)) return fail(400);
    const key = req.headers.get("CF-Connecting-IP") || "local";
    if (req.method === "POST") {
      if (
        req.headers.get("Origin") !== url.origin ||
        req.headers.get("Content-Type") !== "application/json"
      )
        return fail(403);
      if (
        !(
          Number(req.headers.get("content-length")) > 0 &&
          Number(req.headers.get("content-length")) < 950000
        )
      )
        return fail(413);
    } else if (req.method !== "GET") return fail(405);
    if (
      (id || req.method === "POST") &&
      !(await env.LIMIT.limit({ key })).success
    )
      return fail(429);
    const name = id ? "member:" + (await digest(id)) : "owner";
    return env.VAULT.getByName(name).fetch(req);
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
    const member = !!req.headers.get("X-Vault-ID");
    if (member && input.action === "create") {
      if (Number(req.headers.get("content-length")) > 4096) return fail(413);
      if (
        !(
          await this.env.SIGNUPS.limit({
            key: req.headers.get("CF-Connecting-IP") || "local",
          })
        ).success
      )
        return fail(429);
      const hostname = new URL(req.url).hostname;
      if (hostname !== "localhost" && hostname !== "127.0.0.1") {
        if (
          !this.env.TURNSTILE_SECRET ||
          typeof input.token !== "string" ||
          !input.token ||
          input.token.length > 2048
        )
          return fail(422);
        const check = await fetch(
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
          {
            method: "POST",
            body: new URLSearchParams({
              secret: this.env.TURNSTILE_SECRET,
              response: input.token,
            }),
          },
        )
          .then((r) => r.json())
          .catch(() => null);
        if (
          !check?.success ||
          check.hostname !== hostname ||
          check.action !== "signup"
        )
          return fail(422);
      }
    }
    const verifier = await digest(input.proof);
    const rotate = input.action === "rotate";
    if (rotate && (!encoded(input.nextProof, 44) || !encoded(input.salt, 24)))
      return fail(400);
    const next = rotate ? await digest(input.nextProof) : verifier;
    return this.ctx.blockConcurrencyWhile(async () => {
      const v = await store.get("record");
      if (!v) {
        if (
          input.action !== "create" ||
          !encoded(input.salt, 24) ||
          (!member &&
            (!this.env.SETUP_CODE ||
              this.env.SETUP_CODE.length < 20 ||
              input.code !== this.env.SETUP_CODE))
        )
          return fail(403);
      } else {
        if (input.action === "create") return fail(409);
        if (verifier !== v.verifier) return fail(403);
        if (input.action === "open")
          return reply({ box: v.box, version: v.version });
        if (
          member &&
          input.action === "remove" &&
          input.version === v.version
        ) {
          await store.delete("record");
          return reply({ removed: true });
        }
        if ((!rotate && input.action !== "save") || input.version !== v.version)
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
        verifier: next,
        salt: rotate ? input.salt : v?.salt || input.salt,
        box: { iv: box.iv, data: box.data },
      });
      return reply({ version });
    });
  }
}
