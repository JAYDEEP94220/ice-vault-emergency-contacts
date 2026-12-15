import test from "node:test";
import assert from "node:assert/strict";
import {
  vcard,
  phoneRows,
  backup,
  restore,
  unpack,
  csvText,
} from "./public/portable.js";
import { prepare, parseCSV, detect } from "./public/csv.js";
const data = {
  contacts: [
    {
      name: 'Alex, "friend"',
      number: "+12025550142",
      relation: "Family",
      star: true,
    },
  ],
  medical: { blood: "O+", notes: "Private sample" },
};
test("vCard group labels, folded lines, quoted printable and tel URI", () => {
  const { rows } = vcard(
    "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Sam\\, T\r\n ay\r\nitem1.TEL;TYPE=CELL:+1 202 555 0123\r\nTEL;VALUE=uri:tel:+442071234567\r\nEND:VCARD\r\nBEGIN:VCARD\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=4A=C3=B6=72=67\nTEL:0043210\nEND:VCARD",
  );
  assert.equal(rows[0][0], "Sam, Tay");
  assert.equal(rows[1][0], "Jörg");
  assert.equal(prepare(rows, { name: 0, phones: [1] }, []).contacts.length, 3);
  assert.throws(() => vcard("BEGIN:VCARD\nFN:Bad"));
});
test("picker contacts use the same reviewed deduplication", () => {
  const { rows } = phoneRows([
    { name: ["Alex"], tel: ["+12025550142", "01234"] },
  ]);
  assert.equal(
    prepare(rows, { name: 0, phones: [1] }, data.contacts).contacts.length,
    1,
  );
});
test("CSV excludes medical fields and guards formula-like names", () => {
  const csv = csvText(data.contacts);
  assert.ok(!csv.includes("Private sample"));
  const { header, rows } = parseCSV(csv);
  assert.equal(
    prepare(rows, detect(header), []).contacts[0].name,
    data.contacts[0].name,
  );
  assert.match(csvText([{ ...data.contacts[0], name: "=1+1" }]), /'=1/);
});
test("legacy lists remain readable; backups authenticate and recover every field", async () => {
  assert.deepEqual(unpack(data.contacts), {
    contacts: data.contacts,
    medical: {},
  });
  const text = await backup(data, "fictional password");
  assert.ok(!text.includes("Private sample"));
  assert.deepEqual(await restore(text, "fictional password"), data);
  await assert.rejects(restore(text, "wrong password"));
  const bad = JSON.parse(text);
  bad.box.data = "AAAA" + bad.box.data.slice(4);
  await assert.rejects(restore(JSON.stringify(bad), "fictional password"));
});
