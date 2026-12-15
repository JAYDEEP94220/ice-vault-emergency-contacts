import { unpack } from "./portable.js";
import { panel } from "./tools.js";
import { challenge } from "./challenge.js";
import { demo } from "./config.js";
import { derive, seal, unseal, b64, random } from "./crypto.js";
import { importer } from "./import.js";
import { limit } from "./csv.js";
const $ = (id) => document.getElementById(id);
const card = $("card"),
  dialog = document.querySelector("dialog");
$("help").onclick = () => dialog.showModal();
$("close").onclick = () => dialog.close();
const svg = (path, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const lock = svg(
  '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/>',
  30,
);
const eye = svg(
  '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
);
const shield = svg(
  '<path d="M12 2 21 6V11Q21 18 12 22 3 18 3 11V6Z M8 12l3 3 5-6"/>',
  17,
);
const phone = svg(
  '<path d="M3 4q0-2 2-2h3l2 6-3 2q2 5 7 7l2-3 6 2v3q0 2-2 2C10 21 3 14 3 4Z"/>',
  17,
);
let session,
  epoch = 0,
  timer,
  expires = 0,
  salt;
const message = '<div class="error" id="error" role="alert"></div>';
const note = `<div class="note">${shield} Encrypted on your device</div>`;
async function api(body, id = "") {
  const headers = id ? { "X-Vault-ID": id } : {};
  const r = await fetch(
    "./api/vault",
    body
      ? {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { headers, cache: "no-store" },
  );
  if (!r.ok)
    throw Error(
      {
        403: "Check your vault ID and passphrase.",
        413: "This vault is too large. Select fewer contacts.",
        409:
          body?.action === "create"
            ? "That ID is taken. Choose a different one."
            : "Vault changed elsewhere. Lock and reopen before editing.",
        422: "Verification expired. Please complete the check again.",
        429: "Too many attempts. Wait a minute and try again.",
      }[r.status] ||
        "Cannot reach your vault. Check your connection and retry.",
    );
  return r.json();
}
function reset() {
  clearTimeout(timer);
  expires = Date.now() + 120000;
  timer = setTimeout(
    () => exit("Locked after two minutes of inactivity."),
    120000,
  );
}
for (const event of ["pointerdown", "keydown", "scroll"])
  addEventListener(
    event,
    () => {
      if (session) {
        if (Date.now() >= expires) exit();
        else reset();
      }
    },
    true,
  );
addEventListener("pagehide", () => exit());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) exit();
});
function exit(reason = "") {
  epoch++;
  session = null;
  clearTimeout(timer);
  dialog.close();
  login(reason);
}
function form(action) {
  const f = card.querySelector("form");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector(".primary");
    if (btn.disabled) return;
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "Please wait…";
    try {
      await action();
    } catch (err) {
      if (f.isConnected)
        $("error").textContent =
          err.message || "Something went wrong. Try again.";
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  };
}
let widget;
function login(reason = "", create = false) {
  widget?.destroy();
  widget = null;
  const ownerSetup = !demo && !create && salt === null;
  const setup = create || ownerSetup;
  card.innerHTML = `<div class="icon">${lock}</div><h1>${create ? "Create a vault" : setup ? "Set up your vault" : "Unlock your vault"}</h1>
 <p>${setup ? "Use at least 8 characters. Longer, unique passphrases are safer. There is no reset." : "Access your emergency contacts securely."}</p>
 ${demo ? "<small>Demo only · Use <b>sample</b>, not a real passphrase.</small>" : ""}
 <form autocomplete="off">
 ${!demo && !ownerSetup ? `<label for="alias">Vault ID</label><input id="alias" autocapitalize="none" spellcheck="false" maxlength="32" placeholder="e.g. river-pine" ${create ? "required" : ""}><small>${create ? "4–32 letters, digits, hyphens or underscores. Start with a letter or digit. Avoid personal details. Remember your ID and passphrase." : "Original site owner? Leave this blank."}</small>` : ""}
 ${ownerSetup ? '<label for="code">One-time setup code</label><input id="code" type="password" required minlength="20">' : ""}
 <label for="pass">Vault passphrase</label><div class="field"><input autocomplete="off" id="pass" type="password" placeholder="Enter your passphrase" required ${setup ? 'minlength="8"' : ""}><button type="button" id="eye" aria-label="Show passphrase">${eye}</button></div>
 ${setup ? '<label for="repeat">Confirm passphrase</label><input id="repeat" type="password" required>' : ""}
 ${!setup && !demo ? '<label class="readonly"><input id="readonly" type="checkbox"> Read-only · borrowed device</label>' : ""}
 ${create ? '<div id="check"></div>' : ""}
 ${create ? "<small>Anyone with your ID and passphrase can access your contacts. Shared free hosting has usage limits. Keep a backup.</small>" : ""}${message}<button class="primary">${setup ? "Create" : "Unlock"} vault ${svg('<path d="M4 12h16m-6-6 6 6-6 6"/>')}</button></form>
 ${demo ? "" : `<button class="center" id="switch">${create ? "Back to sign in" : "Create a vault"}</button>`}<button class="center" id="assist">${demo ? "Try demo contacts" : "Need help accessing your vault?"}</button>${note}`;
  $("error").textContent = reason;
  if (create) widget = challenge($("check"));
  if (!demo)
    $("switch").onclick = () => {
      epoch++;
      login("", !create);
    };
  $("assist").onclick = () => (demo ? sample() : dialog.showModal());
  $("eye").onclick = () => {
    const show = $("pass").type === "password";
    $("pass").type = show ? "text" : "password";
    $("eye").ariaLabel = show ? "Hide passphrase" : "Show passphrase";
    $("eye").innerHTML = show
      ? svg('<path d="M2 2l20 20M3 9l-1 3q6 9 14 5M8 6q8-4 14 6l-2 3"/>')
      : eye;
  };
  form(async () => {
    const value = $("pass").value,
      tag = epoch;
    if (demo) {
      if (value === "sample") return sample();
      throw Error("Use sample to unlock the demo.");
    }
    if (setup && Array.from(value.trim().normalize("NFC")).length < 8)
      throw Error("Use at least 8 characters, excluding outer spaces.");
    if (setup && $("repeat").value !== value)
      throw Error("The passphrases do not match.");
    const readonly = !!$("readonly")?.checked;
    const token = create ? widget.get() : undefined;
    const code = $("code")?.value;
    const id = $("alias")?.value.trim().toLowerCase() || "";
    if ((create || id) && !/^[a-z0-9][a-z0-9_-]{3,31}$/.test(id))
      throw Error(
        "Use 4–32 letters, numbers, hyphens or underscores, starting with a letter or number.",
      );
    const s = setup ? b64(random(16)) : (await api(null, id)).salt;
    if (!s) throw Error("Check your vault ID and passphrase.");
    if (tag !== epoch) return;
    const { key, proof } = await derive(value, s);
    if (tag !== epoch) return;
    let result;
    try {
      result = await api(
        setup
          ? {
              action: "create",
              proof,
              salt: s,
              code,
              token,
              box: await seal(key, []),
            }
          : { action: "open", proof },
        id,
      );
    } catch (e) {
      if (tag === epoch) widget?.reset();
      throw e;
    }
    const { contacts, medical } = unpack(
      setup ? [] : await unseal(key, result.box),
    );
    if (tag !== epoch) return;
    if (!id) salt = s;
    widget?.destroy();
    widget = null;
    session = {
      id,
      key,
      proof: readonly ? null : proof,
      contacts,
      medical,
      readonly,
      salt: s,
      version: result.version,
    };
    reset();
    list();
  });
}
function sample() {
  session = {
    medical: {},
    readonly: true,
    contacts: [
      {
        name: "Alex Morgan",
        relation: "Family",
        number: "+1 202 555 0142",
        star: true,
      },
      { name: "Sam Lee", relation: "Friend", number: "+1 202 555 0168" },
    ],
  };
  reset();
  list();
}
const bar = (title) =>
  `<div class="bar"><h2>${title}</h2><button id="lock">Lock vault</button></div>`;
const status = demo
  ? "Demo · Changes disappear when locked."
  : "Locks when hidden or idle for 2 minutes.";
function list(notice = "") {
  const current = session;
  const openPanel = (view) =>
    panel(
      {
        current,
        active: () => session === current,
        card,
        bar,
        exit,
        list,
        save,
        api,
        form,
        message,
        removeVault,
        rotated: (s) => {
          if (!current.id) salt = s;
          if (session === current)
            exit("Passphrase changed. Unlock with the new one.");
        },
      },
      view,
    );
  card.innerHTML =
    bar("Emergency contacts") +
    `<input id="search" type="search" aria-label="Search contacts" placeholder="Search contacts" autocomplete="off">
  <div class="bar actions"><button id="medical">Medical card</button>${current.readonly ? "<small>Read-only · calls only</small>" : '<button id="tools">Vault tools</button>'}</div>
  <small id="notice" role="status"></small><div id="rows"></div>
  ${current.readonly ? "" : '<div class="bar actions"><button class="primary" id="add">+ Add contact</button><button id="import">Import</button></div>'}
  <div class="note">${status}</div>`;
  $("notice").textContent =
    notice || current.contacts.length + " / " + limit + " contacts";
  $("lock").onclick = () => exit();
  $("medical").onclick = () => openPanel("medical");
  if (!current.readonly) {
    $("tools").onclick = () => openPanel("tools");
    $("add").onclick = () => edit(-1);
    $("import").onclick = () =>
      importer({ card, bar, list, exit, save, current });
  }
  $("search").oninput = () => {
    const q = $("search").value.toLowerCase().trim();
    const rows = $("rows");
    rows.replaceChildren();
    let shown = 0;
    const render = (start = 0) => {
      for (let i = start; i < session.contacts.length; i++) {
        const c = session.contacts[i];
        if (![c.name, c.number, c.relation].join(" ").toLowerCase().includes(q))
          continue;
        if (shown === 35) {
          const more = document.createElement("button");
          more.className = "center";
          more.textContent = "Show more contacts";
          more.onclick = () => {
            more.remove();
            shown = 0;
            render(i);
          };
          rows.append(more);
          return;
        }
        shown++;
        const row = document.createElement("div");
        row.className = "row";
        row.innerHTML = `<div><b></b><small></small><a>${phone}</a></div><button>Edit</button>`;
        row.querySelector("b").textContent = c.name;
        row.querySelector("small").textContent =
          (c.star ? "Priority · " : "") + c.relation;
        const a = row.querySelector("a");
        a.href = "tel:" + c.number.replace(/[^+0-9]/g, "");
        a.append(c.number);
        const editButton = row.querySelector("button");
        if (current.readonly) editButton.remove();
        else {
          editButton.onclick = () => edit(i);
          const links = document.createElement("nav");
          links.className = "quick";
          links.innerHTML = "<button>Copy</button><a>SMS</a><a>WhatsApp</a>";
          const [copy, sms, wa] = links.children,
            num = c.number.replace(/[^+0-9]/g, "");
          copy.onclick = async () => {
            try {
              await navigator.clipboard.writeText(num);
              copy.textContent = "Copied";
              setTimeout(() => (copy.textContent = "Copy"), 1800);
            } catch {
              if (row.isConnected)
                $("notice").textContent =
                  "Clipboard unavailable. Select the number to copy.";
            }
          };
          sms.href = "sms:" + num;
          if (num.startsWith("+") && num.length >= 8) {
            wa.href = "https://wa.me/" + num.slice(1);
            wa.rel = "noreferrer noopener";
            wa.target = "_blank";
          } else {
            wa.href = "#";
            wa.onclick = (e) => {
              e.preventDefault();
              $("notice").textContent =
                "Edit this number to include + and the country code for WhatsApp.";
            };
          }
          row.firstElementChild.append(links);
        }
        rows.append(row);
      }
    };
    render();
    if (!rows.children.length)
      rows.innerHTML =
        "<p>" +
        (q ? "No matching contacts." : "Add your first emergency number.") +
        "</p>";
  };
  $("search").oninput();
}
function edit(i) {
  const c = session.contacts[i] || {};
  card.innerHTML =
    bar(i < 0 ? "Add contact" : "Edit contact") +
    `<form autocomplete="off">
 <label for="name">Name</label><input id="name" required maxlength="64">
 <label for="num">Phone with country code</label><input type="tel" id="num" required maxlength="26" placeholder="+91 98765 43210">
 <label for="rel">Relationship (optional)</label><input id="rel" maxlength="40">
 <label><input type="checkbox" id="star"> Show first in emergencies</label>
 ${message}<button class="primary">Save contact</button>
 <div class="bar"><button type="button" id="cancel">Cancel</button>${i >= 0 ? '<button type="button" class="danger" id="del">Delete</button>' : ""}</div></form>`;
  $("name").value = c.name || "";
  $("num").value = c.number || "";
  $("rel").value = c.relation || "";
  $("star").checked = !!c.star;
  $("lock").onclick = () => exit();
  $("cancel").onclick = list;
  let remove = false;
  if (i >= 0)
    $("del").onclick = () => {
      if ($("del").disabled) return;
      if ($("del").textContent === "Delete") {
        $("del").textContent = "Confirm deletion";
        return;
      }
      remove = true;
      card.querySelector("form").noValidate = true;
      card.querySelector("form").requestSubmit();
    };
  form(async () => {
    const current = session,
      contacts = current.contacts.slice();
    const item = {
      name: $("name").value.trim(),
      number: $("num").value.trim(),
      relation: $("rel").value.trim(),
      star: $("star").checked,
    };
    const deleting = remove;
    remove = false;
    card.querySelector("form").noValidate = false;
    if (deleting) contacts.splice(i, 1);
    else {
      if (
        !item.name ||
        !/^\+?\d{3,15}$/.test(item.number.replace(/[ ()-]/g, ""))
      )
        throw Error("Enter a name and a valid phone number.");
      contacts[i < 0 ? contacts.length : i] = item;
    }
    const f = card.querySelector("form");
    f.inert = true;
    try {
      await save(current, contacts);
    } finally {
      f.inert = false;
    }
  });
}
function removeVault() {
  const current = session;
  card.innerHTML =
    bar("Delete vault") +
    '<p>All contacts will be removed. This cannot be undone. Your ID will become available again.</p><form><label for="confirm">Type your vault ID to confirm</label><input id="confirm" required autocomplete="off">' +
    message +
    '<button class="primary">Permanently delete vault</button><button type="button" class="center" id="cancel">Cancel</button></form>';
  $("lock").onclick = () => exit();
  $("cancel").onclick = () => list();
  form(async () => {
    if ($("confirm").value !== current.id)
      throw Error("Vault ID does not match.");
    $("cancel").disabled = true;
    try {
      await api(
        { action: "remove", proof: current.proof, version: current.version },
        current.id,
      );
      if (session === current) exit("Vault deleted.");
    } finally {
      if (session === current) $("cancel").disabled = false;
    }
  });
}
async function save(current, contacts, notice = "", medical = current.medical) {
  if (current !== session || current.readonly)
    throw Error("Unlock in full mode first.");
  if (contacts.length > limit)
    throw Error("Limit: " + limit + " phone numbers.");
  contacts.sort(
    (a, b) =>
      Number(!!b.star) - Number(!!a.star) || a.name.localeCompare(b.name),
  );
  if (!demo) {
    const box = await seal(current.key, { contacts, medical });
    if (session !== current) return;
    current.version = (
      await api(
        { action: "save", proof: current.proof, version: current.version, box },
        current.id,
      )
    ).version;
  }
  if (session === current) {
    current.contacts = contacts;
    current.medical = medical;
    list(notice);
  }
}
async function init() {
  try {
    if (!demo) salt = (await api()).salt;
    login();
  } catch {
    card.innerHTML =
      '<h2>Vault unavailable</h2><p>Check your internet connection.</p><button class="primary" id="retry">Retry</button>';
    $("retry").onclick = init;
  }
}
init();
