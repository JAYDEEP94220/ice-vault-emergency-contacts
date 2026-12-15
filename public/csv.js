export const limit = 1000;
export function parseCSV(source) {
  const text = source.replace(/^\uFEFF/, "").replace(/^(?:\s*\r?\n)+/, "");
  if (text.includes("\0") || text.includes("\uFFFD"))
    throw Error("Please save as UTF-8 CSV and retry.");
  const separators = [",", ";", "\t", "|"];
  let quoted = false,
    counts = separators.map(() => 0);
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    if (!quoted && /[\r\n]/.test(c)) break;
    if (!quoted && separators.includes(c)) counts[separators.indexOf(c)]++;
  }
  const sep = separators[counts.indexOf(Math.max(...counts))];
  const rows = [];
  let row = [],
    value = "",
    closed = false,
    cells = 0;
  quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else value += c;
    } else if (c === sep || c === "\r" || c === "\n") {
      row.push(value.trim());
      value = "";
      closed = false;
      if (++cells > 850000 || row.length > 500 || rows.length > 20000)
        throw Error("Split this file into smaller CSVs.");
      if (c !== sep) {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (c === "\r" && text[i + 1] === "\n") i++;
      }
    } else if (c === '"' && !value.trim()) {
      quoted = true;
      value = "";
    } else if (closed && !/\s/.test(c))
      throw Error("Invalid CSV quoting. Export again.");
    else value += c;
  }
  if (quoted) throw Error("Unclosed quoted field in CSV.");
  if (rows.length < 2 || rows[0].length < 2)
    throw Error(
      "Include a header row and at least one contact with name and phone columns.",
    );
  const header = rows.shift();
  if (rows.some((r) => r.length > header.length))
    throw Error(
      "Some rows have extra columns. Check the delimiter and quotation marks.",
    );
  return { header, rows };
}
export function detect(header) {
  const h = header.map((s) => s.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const index = (...names) =>
    names.map((n) => h.indexOf(n)).find((i) => i >= 0) ?? -1;
  const full = index(
    "name",
    "fullname",
    "displayname",
    "contactname",
    "formattedname",
  );
  const name =
    full >= 0
      ? full
      : index("firstname", "givenname", "first", "organizationname", "company");
  const last =
    full >= 0 ? -1 : index("lastname", "familyname", "surname", "last");
  const phones = h.flatMap((s, i) =>
    /^(?:(?:home|work|business|other|primary|main|personal|mobile|cell|office|contact|telephone|pager|car|company|assistant|radio|callback|isdn)?(?:phone|tel|mobile|cell|number|phonenumber|telephone)(?:number)?\d*(?:value)?|phone\d+value|mobile|cell)$/.test(
      s,
    )
      ? [i]
      : [],
  );
  return {
    name,
    last,
    phones,
    relation: index("relationship", "relation", "relation1value"),
  };
}
const key = (n) => n.replace(/\D/g, "");
export function prepare(rows, map, existing) {
  const seen = new Set(existing.map((c) => key(c.number)));
  const contacts = [];
  let duplicates = 0,
    invalid = 0;
  for (const row of rows) {
    const name = [row[map.name], row[map.last]]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ");
    const relation = row[map.relation] || "";
    const nums = map.phones
      .flatMap((i) => (row[i] || "").split(/\s*:::\s*/))
      .filter(Boolean);
    if (!nums.length || !name || name.length > 64 || relation.length > 40) {
      invalid++;
      continue;
    }
    for (const raw of nums) {
      const number = raw.replace(/[\s().\u2010-\u2015-]/g, "");
      if (!/^\+?\d{3,15}$/.test(number)) {
        invalid++;
        continue;
      }
      if (seen.has(key(number))) {
        duplicates++;
        continue;
      }
      seen.add(key(number));
      contacts.push({ name, number, relation, star: false });
    }
  }
  return { contacts, duplicates, invalid };
}
