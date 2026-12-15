import test from "node:test";
import assert from "node:assert/strict";
import { derive, seal, unseal, b64, random } from "./public/crypto.js";

test("Vault can be reopened in a fresh context without retained keys", async () => {
  const salt = b64(random(16));
  const phrase = "fictional test phrase never use this";
  const a = await derive(phrase, salt),
    b = await derive(phrase, salt);
  const contacts = [{ name: "Test Person", number: "+1 202 555 0100" }];
  assert.equal(a.proof, b.proof);
  const box = await seal(a.key, contacts);
  assert.deepEqual(await unseal(b.key, box), contacts);
  assert.notEqual((await seal(a.key, contacts)).iv, box.iv);
  assert.equal(a.key.extractable, false);
  const wrong = await derive("other", salt);
  assert.notEqual(a.proof, wrong.proof);
  await assert.rejects(unseal(wrong.key, box));
  await assert.rejects(unseal(a.key, { ...box, iv: b64(random(12)) }));
});
