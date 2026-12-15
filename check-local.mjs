// Only for a fresh disposable local Wrangler instance, never production.
import assert from "node:assert/strict";
import { derive, seal, unseal, b64, random } from "./public/crypto.js";
const origin = "http://localhost:8798";
async function api(id, body, status = 200) {
  const r = await fetch(origin + "/api/vault", {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(id ? { "X-Vault-ID": id } : {}),
    },
    body: JSON.stringify(body),
  });
  assert.equal(r.status, status, id + " " + body?.action + " " + r.status);
  return r.json();
}
for (const id of ["", "river-qa"]) {
  const salt = b64(random(16)),
    { key, proof } = await derive(
      "sample only for local testing purposes",
      salt,
    );
  const create = {
    action: "create",
    proof,
    salt,
    code: id ? undefined : "test-only-local-secret-not-used",
    box: await seal(key, []),
  };
  if (!(await api(id)).salt) await api(id, create);
  else continue;
  if (id) await api(id, create, 409);
  assert.equal((await api(id)).salt, salt);
  const data = Array.from({ length: 1000 }, (_, i) => ({
    name: "Example " + i,
    number: String(1000000 + i),
    relation: "Local test",
    star: false,
  }));
  const save = {
    action: "save",
    proof,
    version: 1,
    box: await seal(key, data),
  };
  await api(id, save);
  await api(id, save, 409);
  const open = { action: "open", proof };
  assert.deepEqual(await unseal(key, (await api(id, open)).box), data);
  if (id) {
    await api("", open, 403);
    await api(id === "river-qa" ? "hill-qa" : "river-qa", open, 403);
    const newSalt = b64(random(16));
    const next = await derive("different local test password", newSalt);
    const payload = { contacts: data, medical: { blood: "B+" } };
    const change = {
      action: "rotate",
      proof,
      nextProof: next.proof,
      salt: newSalt,
      box: await seal(next.key, payload),
      version: 2,
    };
    await api(id, { ...change, version: 1 }, 409);
    await api(id, change);
    await api(id, open, 403);
    assert.equal((await api(id)).salt, newSalt);
    assert.deepEqual(
      await unseal(
        next.key,
        (await api(id, { action: "open", proof: next.proof })).box,
      ),
      payload,
    );
    await api(id, { action: "remove", proof: next.proof, version: 3 });
    assert.equal((await api(id)).salt, null);
  }
  console.log("OK", id || "owner");
}
