import { fields, backup, restore, csvText } from "./portable.js";
import { derive, seal, random, b64 } from "./crypto.js";
const $ = (id) => document.getElementById(id);
function download(name, text, type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
const button = (id, name) =>
  `<button class="tool" id="${id}">${name}<span>›</span></button>`;
const pw = (id, label) =>
  `<label for="${id}">${label}</label><input type="password" id="${id}" required autocomplete="off">`;
export function panel(
  {
    current,
    active,
    card,
    bar,
    exit,
    list,
    save,
    api,
    form,
    message,
    removeVault,
    rotated,
  },
  view,
) {
  const back = () => list();
  const show = (title, content, submit) => {
    card.innerHTML =
      bar(title) +
      '<div class="sheet">' +
      (submit ? '<form autocomplete="off">' : "") +
      content +
      message +
      (submit ? '<button class="primary">' + submit + "</button></form>" : "") +
      '<button class="center" id="back">Back to contacts</button></div>';
    $("back").onclick = back;
    $("lock").onclick = () => exit();
  };
  function action(fn) {
    const f = card.querySelector("form");
    form(async () => {
      f.inert = true;
      $("back").disabled = true;
      try {
        await fn(() => active() && f.isConnected);
      } finally {
        f.inert = false;
        if (f.isConnected) $("back").disabled = false;
      }
    });
  }
  if (view === "medical") {
    show(
      "Medical & info card",
      '<p>Optional · encrypted with your contacts. Only visible after unlocking.</p><div id="info"></div>',
      current.readonly ? null : "Save card",
    );
    for (const [id, label] of Object.entries(fields)) {
      const v = current.medical[id] || "";
      if (current.readonly && !v) continue;
      const l = document.createElement("label");
      l.htmlFor = id;
      l.textContent = label;
      const el = document.createElement(current.readonly ? "p" : "textarea");
      el.id = id;
      el.spellcheck = false;
      if (current.readonly) el.textContent = v;
      else {
        el.maxLength = 1500;
        el.rows = id === "blood" ? 1 : 2;
        el.value = v;
      }
      $("info").append(l, el);
    }
    if (current.readonly) {
      if (!$("info").children.length)
        $("info").textContent = "No medical details saved.";
      return;
    }
    action(async () => {
      const medical = {};
      for (const k of Object.keys(fields)) {
        const value = $(k).value.trim();
        if (value) medical[k] = value;
      }
      await save(
        current,
        current.contacts.slice(),
        "Medical card saved.",
        medical,
      );
    });
    return;
  }
  if (current.readonly) return;
  function menu() {
    show(
      "Vault tools",
      button("wallet", "Print wallet card") +
        button("export", "Export contacts CSV") +
        button("backup", "Encrypted backup") +
        button("restore", "Restore backup") +
        button("rotate", "Change passphrase") +
        (current.id
          ? '<details><summary>Account settings</summary><p id="identity"></p><button class="danger" id="remove">Delete my vault</button></details>'
          : ""),
    );
    if (current.id) {
      $("identity").textContent = "Vault ID: " + current.id;
      $("remove").onclick = removeVault;
    }
    $("wallet").onclick = wallet;
    $("export").onclick = () => {
      show(
        "Export contacts",
        '<p>CSV is unencrypted and remains in Downloads. Only use your own trusted device. Medical details are excluded.</p><button class="primary" id="download">Download CSV</button>',
      );
      $("download").onclick = () =>
        download(
          "ice-contacts.csv",
          csvText(current.contacts),
          "text/csv;charset=utf-8",
        );
    };
    $("backup").onclick = () => passwordScreen(true);
    $("rotate").onclick = () => passwordScreen(false);
    $("restore").onclick = restoreScreen;
  }
  function wallet() {
    show(
      "Wallet card",
      '<p>First five numbers, priority first. Change priorities with Edit. Print at actual size with browser headers and footers off. Anyone can read this card.</p><div id="printcard"><strong>ICE · Emergency contacts</strong></div><button class="primary" id="print">Print card</button>',
    );
    const el = $("printcard");
    for (const c of current.contacts.slice(0, 5)) {
      const row = document.createElement("div"),
        n = document.createElement("span"),
        phone = document.createElement("b");
      n.textContent = c.name;
      phone.textContent = c.number.replace(/[ ()-]/g, "");
      row.append(n, phone);
      el.append(row);
    }
    if (!current.contacts.length) {
      el.textContent = "Add a contact first.";
      $("print").disabled = true;
    }
    $("print").onclick = () => window.print();
  }
  function passwordScreen(isBackup) {
    show(
      isBackup ? "Encrypted backup" : "Change passphrase",
      isBackup
        ? "<p>Includes contacts and the medical card. Choose a backup password of at least 8 characters. You will need it to restore this file, even after changing your vault passphrase.</p>" +
            pw("newPass", "Backup password") +
            pw("again", "Confirm backup password")
        : "<p>Re-encrypts this vault without changing its ID. Use at least 8 characters. Older backups keep their own passwords.</p>" +
            pw("oldPass", "Current passphrase") +
            pw("newPass", "New passphrase") +
            pw("again", "Confirm new passphrase"),
      isBackup ? "Download encrypted backup" : "Change and lock",
    );
    action(async (live) => {
      const next = $("newPass").value;
      if (
        Array.from(next.normalize("NFC").trim()).length < 8 ||
        next !== $("again").value
      )
        throw Error(
          "Enter at least 8 characters and check that both entries match.",
        );
      if (isBackup) {
        const text = await backup(current, next);
        if (live()) {
          download("ice-backup.ice", text, "application/octet-stream");
          list("Encrypted backup prepared.");
        }
        return;
      }
      const old = $("oldPass").value;
      if (old.normalize("NFC") === next.normalize("NFC"))
        throw Error("Choose a different passphrase.");
      if ((await derive(old, current.salt)).proof !== current.proof)
        throw Error("Current passphrase is incorrect.");
      const salt = b64(random(16)),
        { key, proof } = await derive(next, salt);
      const box = await seal(key, {
        contacts: current.contacts,
        medical: current.medical,
      });
      if (!live()) return;
      await api(
        {
          action: "rotate",
          proof: current.proof,
          nextProof: proof,
          salt,
          box,
          version: current.version,
        },
        current.id,
      );
      rotated(salt);
    });
  }
  function restoreScreen() {
    show(
      "Restore backup",
      '<p>Restore only on a trusted device. You’ll see a summary before replacing your vault.</p><label for="archive">ICE backup file</label><input type="file" required id="archive" accept=".ice,.json">' +
        pw("backupPass", "Backup password"),
      "Review backup",
    );
    action(async (live) => {
      const file = $("archive").files[0],
        password = $("backupPass").value;
      if (!file || file.size > 1000000)
        throw Error("Select an ICE backup under 1 MB.");
      let data;
      try {
        data = await restore(await file.text(), password);
      } catch {
        throw Error("Check the backup password and file. Nothing was changed.");
      }
      if (!live()) return;
      show(
        "Confirm restore",
        `<p>Replace ${current.contacts.length} numbers and your medical card with ${data.contacts.length} numbers and ${Object.keys(data.medical).length} medical fields? Your ID and vault passphrase will not change.</p><label><input type="checkbox" required> Replace my current data</label>`,
        "Replace and save",
      );
      action(() =>
        save(current, data.contacts, "Backup restored.", data.medical),
      );
    });
  }
  menu();
}
