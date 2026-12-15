import { derive, seal, unseal, b64, random } from "./crypto.js";
export const fields = {
  blood: "Blood group",
  allergies: "Allergies",
  medications: "Medications",
  address: "Home address",
  insurance: "Insurance / policy number",
  notes: "Other emergency notes",
};
export function unpack(raw) {
  const { contacts, medical = {} } = Array.isArray(raw)
    ? { contacts: raw }
    : raw;
  if (
    !Array.isArray(contacts) ||
    contacts.length > 1000 ||
    !medical ||
    typeof medical !== "object"
  )
    throw Error("Invalid vault.");
  const safe = contacts.map(({ name, number, relation = "", star = false }) => {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 64 ||
      typeof number !== "string" ||
      number.length > 26 ||
      !/^\+?\d{3,15}$/.test(number.replace(/[ ()-]/g, "")) ||
      typeof relation !== "string" ||
      relation.length > 40
    )
      throw Error("Invalid contact.");
    return { name, number, relation, star: !!star };
  });
  const info = {};
  for (const k of Object.keys(fields)) {
    const value = medical[k] ?? "";
    if (typeof value !== "string" || value.length > 1500)
      throw Error("Invalid medical card.");
    if (value) info[k] = value;
  }
  return { contacts: safe, medical: info };
}
export function csvText(contacts) {
  const quote = (s) => '"' + String(s).replaceAll('"', '""') + '"';
  const safe = (s) => quote(/^[\s\uFEFF]*[=+@-]/.test(s) ? "'" + s : s);
  return (
    "\uFEFFName,Phone,Relationship,Priority\r\n" +
    contacts
      .map((c) =>
        [
          safe(c.name),
          quote(c.number.replace(/[ ()-]/g, "")),
          safe(c.relation),
          c.star ? "Yes" : "No",
        ].join(","),
      )
      .join("\r\n")
  );
}
export async function backup(data, password) {
  const salt = b64(random(16)),
    { key } = await derive(password, salt);
  return JSON.stringify({
    format: "ice-backup-1",
    salt,
    box: await seal(key, unpack(data)),
  });
}
export async function restore(text, password) {
  const { format, salt, box } = JSON.parse(text);
  if (
    format !== "ice-backup-1" ||
    typeof salt !== "string" ||
    salt.length !== 24 ||
    box?.iv?.length !== 16
  )
    throw Error("Invalid backup.");
  const { key } = await derive(password, salt);
  return unpack(await unseal(key, box));
}
export function phoneRows(people) {
  return {
    header: ["Name", "Phone"],
    rows: people.map((p) => [p.name?.[0] || "", (p.tel || []).join(" ::: ")]),
  };
}
function decode(v, meta) {
  if (/quoted-printable/i.test(meta)) {
    const enc = meta.match(/charset=([^;:]+)/i)?.[1] || "utf-8";
    const bytes = [];
    for (let i = 0; i < v.length; i++) {
      if (v[i] === "=" && /^[0-9a-f]{2}$/i.test(v.slice(i + 1, i + 3))) {
        bytes.push(parseInt(v.slice(i + 1, i + 3), 16));
        i += 2;
      } else bytes.push(v.charCodeAt(i));
    }
    v = new TextDecoder(enc).decode(new Uint8Array(bytes));
  }
  return v
    .replace(/\\([nN,;\\])/g, (_, x) => (/[nN]/.test(x) ? " " : x))
    .trim();
}
export function vcard(text) {
  const people = [];
  let card;
  const lines = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/=\n(?==[0-9A-Fa-f]{2})/g, "")
    .replace(/\n[ \t]/g, "")
    .split("\n");
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (/^BEGIN:VCARD\s*$/i.test(line)) {
      card = { tel: [] };
      continue;
    }
    if (!card) continue;
    if (/^END:VCARD\s*$/i.test(line)) {
      people.push({
        name: [card.fn || card.n || card.org || ""],
        tel: card.tel,
      });
      card = null;
      if (people.length > 20000) throw Error("Please split this address book.");
      continue;
    }
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const meta = line.slice(0, colon),
      field = meta.split(";")[0].split(".").pop().toUpperCase();
    if (!["FN", "N", "ORG", "TEL"].includes(field)) continue;
    let raw = line.slice(colon + 1);
    if (/quoted-printable/i.test(meta))
      while (raw.endsWith("=") && i + 1 < lines.length)
        raw = raw.slice(0, -1) + lines[++i];
    const value = decode(raw, meta);
    if (field === "FN") card.fn = value;
    if (field === "ORG") card.org = value.split(";")[0];
    if (field === "N") {
      const [last, first, middle] = value.split(";");
      card.n = [first, middle, last].filter(Boolean).join(" ");
    }
    if (field === "TEL")
      card.tel.push(value.replace(/^tel:/i, "").replace(/^%2b/i, "+"));
  }
  if (!people.length || card)
    throw Error("No complete vCards. Export a UTF-8 .vcf file and retry.");
  return phoneRows(people);
}
