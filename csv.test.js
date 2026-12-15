import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSV, detect, prepare } from "./public/csv.js";
import { derive, seal, unseal, b64, random } from "./public/crypto.js";
function run(text, existing = []) {
  const { header, rows } = parseCSV(text);
  return prepare(rows, detect(header), existing);
}
test("Google CSV: BOM, quoted commas, multiline notes, multiple numbers and deduplication", () => {
  const r = run(
    '\uFEFFFirst Name,Last Name,Phone 1 - Value,Phone 2 - Value,Notes\r\n"A, B",Jay,+1 (202) 555-0100 ::: 0023456,12345,"one\ntwo"\r\nA,B,12345,,',
    [{ number: "+12025550100" }],
  );
  assert.equal(r.duplicates, 2);
  assert.deepEqual(
    r.contacts.map((c) => c.number),
    ["0023456", "12345"],
  );
  assert.equal(r.contacts[0].name, "A, B Jay");
});
test("Outlook CSV, missing phone, escaped quotes, manual mapping", () => {
  const r = run(
    'First Name;Last Name;Mobile Phone;Home Phone;Business Phone\n"Alex ""Jay""";Morgan;+1234;;12345\nTest;User;;;',
  );
  assert.equal(r.invalid, 1);
  assert.equal(r.contacts.length, 2);
  assert.equal(r.contacts[0].name, 'Alex "Jay" Morgan');
  const { rows } = parseCSV("nom\ttéléphone\nनमस्ते\t0123456");
  assert.equal(
    prepare(rows, { name: 0, phones: [1] }, []).contacts[0].number,
    "0123456",
  );
});
test("reject malformed and invalid entries", () => {
  assert.throws(() => parseCSV('Name,Phone\n"abc,123'));
  assert.throws(() => parseCSV("Name,Phone\na,12,3"));
  assert.equal(run("Name,Phone\nA,123abc\nB,1.23E+11\nC,12").invalid, 3);
});
test("large encrypted CSV import round trip", async () => {
  const { key } = await derive(
    "local test only for large records",
    b64(random(16)),
  );
  const contacts = Array.from({ length: 1000 }, (_, i) => ({
    name: "Example " + i,
    relation: "Friend",
    number: String(100000000 + i),
    star: false,
  }));
  const box = await seal(key, contacts);
  assert.ok(box.data.length > 100000);
  assert.deepEqual(await unseal(key, box), contacts);
});
