import { parseCSV, detect, prepare, limit } from "./csv.js";
import { phoneRows, vcard } from "./portable.js";
const $ = (id) => document.getElementById(id);
export function importer({ card, bar, list, exit, save, current }) {
  card.innerHTML =
    bar("Import contacts") +
    `
 <div class="importer">
 <p>Review contacts before saving. Only selected numbers are encrypted and added.</p>
 <button id="device" class="primary">Choose from phone</button>
 <small id="deviceHelp">Share only the names and numbers you select.</small>
 <details>${$("export-guide").innerHTML}</details>
 <label for="csv">CSV or vCard (.vcf) · up to 5 MB</label>
 <input id="csv" type="file" accept=".vcf,.vcard,.csv,.tsv,text/vcard,text/x-vcard,text/csv,text/tab-separated-values">
 <div id="mapping"></div><div id="review"></div>
 <div class="error" id="error" role="alert"></div>
 <button class="primary" id="commit" disabled>Import selected</button>
 <button class="center" id="back">Cancel</button></div>`;
  $("lock").onclick = () => exit();
  $("back").onclick = () => list();
  const file = $("csv"),
    commit = $("commit"),
    mapping = $("mapping"),
    review = $("review"),
    err = $("error");
  let selected = new Set(),
    generation = 0;
  const room = limit - current.contacts.length;
  const device = $("device");
  if (!navigator.contacts?.select || window.top !== window) {
    device.hidden = true;
    $("deviceHelp").textContent =
      "This browser has no phone picker. Use a .vcf or CSV file, or try Chrome on Android.";
  }
  device.onclick = () => load(true);
  file.onchange = () => load(false);
  async function load(fromPhone) {
    const g = ++generation;
    selected.clear();
    commit.disabled = true;
    commit.textContent = "Import selected";
    review.replaceChildren();
    mapping.replaceChildren();
    err.textContent = "";
    const data = file.files[0];
    if (!data && !fromPhone) return;
    try {
      if (!fromPhone && data.size > 5000000)
        throw Error("File exceeds 5 MB. Export a smaller group.");
      let parsed;
      if (fromPhone) {
        file.value = "";
        const people = await navigator.contacts.select(["name", "tel"], {
          multiple: true,
        });
        if (!people.length) return;
        parsed = phoneRows(people);
      } else {
        const text = await data.text();
        parsed =
          /\.(vcf|vcard)$/i.test(data.name) || /^\s*BEGIN:VCARD/i.test(text)
            ? vcard(text)
            : parseCSV(text);
      }
      if (!file.isConnected || g !== generation) return;
      const { header, rows } = parsed,
        guess = detect(header);
      function column(label, value, extra) {
        const el = document.createElement("label");
        el.textContent = label;
        const select = document.createElement("select");
        select.add(new Option("None", "-1"));
        if (extra)
          select.add(
            new Option(
              "All detected phones (" + guess.phones.length + ")",
              "-2",
            ),
          );
        header.forEach((h, i) =>
          select.add(new Option(h || "Column " + (i + 1), i)),
        );
        select.value = String(value);
        el.append(select);
        mapping.append(el);
        select.onchange = update;
        return select;
      }
      const first = column("Name / first name", guess.name),
        last = column("Last name", guess.last),
        tel = column(
          "Phone",
          guess.phones.length ? -2 : -1,
          guess.phones.length,
        ),
        relation = column("Relationship", guess.relation);
      function update() {
        err.textContent = "";
        selected = new Set();
        review.replaceChildren();
        commit.disabled = true;
        const phones = +tel.value === -2 ? guess.phones : [+tel.value];
        if ((+first.value < 0 && +last.value < 0) || +tel.value === -1) {
          err.textContent = "Choose a name and phone column to preview.";
          return;
        }
        const { contacts, duplicates, invalid } = prepare(
          rows,
          {
            name: +first.value,
            last: +last.value,
            phones,
            relation: +relation.value,
          },
          current.contacts,
        );
        const summary = document.createElement("p");
        summary.textContent =
          contacts.length +
          " new numbers · " +
          duplicates +
          " duplicates · " +
          invalid +
          " invalid or missing. " +
          room +
          " spaces left.";
        review.append(summary);
        if (!room || !contacts.length) return;
        const toggle = document.createElement("button"),
          box = document.createElement("div");
        box.className = "choices";
        const pager = document.createElement("div");
        pager.className = "bar";
        const prev = document.createElement("button"),
          next = document.createElement("button"),
          pageLabel = document.createElement("small");
        prev.textContent = "Previous";
        next.textContent = "Next";
        pager.append(prev, pageLabel, next);
        let page = 0;
        prev.onclick = () => {
          page--;
          draw();
        };
        next.onclick = () => {
          page++;
          draw();
        };
        const bulk = () => {
          selected = new Set(contacts.slice(0, room));
        };
        if (contacts.length <= room) bulk();
        toggle.onclick = () => {
          if (selected.size) selected.clear();
          else bulk();
          draw();
        };
        review.append(toggle, box, pager);
        function count() {
          toggle.textContent = selected.size
            ? "Clear selection"
            : contacts.length > room
              ? "Select first " + room
              : "Select all";
          commit.textContent = "Import selected (" + selected.size + ")";
          commit.disabled = !selected.size;
        }
        function draw() {
          count();
          box.replaceChildren();
          box.scrollTop = 0;
          prev.disabled = page === 0;
          next.disabled = (page + 1) * 50 >= contacts.length;
          pageLabel.textContent =
            "Page " + (page + 1) + " of " + Math.ceil(contacts.length / 50);
          for (const item of contacts.slice(page * 50, page * 50 + 50)) {
            const label = document.createElement("label"),
              check = document.createElement("input");
            check.type = "checkbox";
            check.checked = selected.has(item);
            check.onchange = () => {
              err.textContent = "";
              if (check.checked && selected.size >= room) {
                check.checked = false;
                err.textContent = "Vault full. Deselect another contact first.";
                return;
              }
              if (check.checked) selected.add(item);
              else selected.delete(item);
              count();
            };
            label.append(
              check,
              document.createTextNode(" " + item.name + " · " + item.number),
            );
            box.append(label);
          }
        }
        draw();
      }
      update();
    } catch (e) {
      if (file.isConnected && g === generation)
        err.textContent = fromPhone
          ? "No contacts shared. Try again or choose a file."
          : e.message;
    }
  }
  commit.onclick = async () => {
    if (!selected.size || commit.disabled) return;
    const area = card.querySelector(".importer");
    area.inert = true;
    commit.textContent = "Encrypting…";
    try {
      await save(
        current,
        [...current.contacts, ...selected],
        selected.size + " contacts imported.",
      );
    } catch (e) {
      err.textContent = e.message;
      area.inert = false;
      commit.textContent = "Retry import";
    }
  };
}
