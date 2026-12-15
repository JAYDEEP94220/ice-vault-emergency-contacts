import { demo } from "./config.js";
import { derive, seal, unseal, b64, random } from "./crypto.js";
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
async function api(body) {
  const r = await fetch(
    "./api/vault",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (!r.ok)
    throw Error(
      {
        403: "Incorrect passphrase or setup code.",
        409: "Vault changed elsewhere. Lock and reopen before editing.",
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
function login(reason = "") {
  const setup = !demo && salt === null;
  card.innerHTML = `<div class="icon">${lock}</div><h1>${setup ? "Set up your vault" : "Unlock your vault"}</h1>
 <p>${setup ? "Choose a unique passphrase of at least six random words. There is no reset." : "Access your emergency contacts securely."}</p>
 ${demo ? "<small>Demo only · Use <b>sample</b>, not a real passphrase.</small>" : ""}
 <form autocomplete="off">
 ${setup ? '<label for="code">One-time setup code</label><input id="code" type="password" required minlength="20">' : ""}
 <label for="pass">Vault passphrase</label><div class="field"><input autocomplete="off" id="pass" type="password" placeholder="Enter your passphrase" required ${setup ? 'minlength="24"' : ""}><button type="button" id="eye" aria-label="Show passphrase">${eye}</button></div>
 ${setup ? '<label for="repeat">Confirm passphrase</label><input id="repeat" type="password" required>' : ""}
 ${message}<button class="primary">${setup ? "Create" : "Unlock"} vault ${svg('<path d="M4 12h16m-6-6 6 6-6 6"/>')}</button></form>
 <button class="center" id="assist">${demo ? "Try demo contacts" : "Need help accessing your vault?"}</button>${note}`;
  $("error").textContent = reason;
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
    if (
      setup &&
      ($("repeat").value !== value || value.trim().split(/\s+/).length < 6)
    )
      throw Error("Use six or more words and make sure both entries match.");
    const code = $("code")?.value;
    const s = setup ? b64(random(16)) : salt;
    const { key, proof } = await derive(value, s);
    if (tag !== epoch) return;
    const result = await api(
      setup
        ? { action: "create", proof, salt: s, code, box: await seal(key, []) }
        : { action: "open", proof },
    );
    const contacts = setup ? [] : await unseal(key, result.box);
    if (tag !== epoch) return;
    salt = s;
    session = { key, proof, contacts, version: result.version };
    reset();
    list();
  });
}
function sample() {
  session = {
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
function list() {
  card.innerHTML =
    bar("Emergency contacts") +
    `<input id="search" type="search" aria-label="Search contacts" placeholder="Search contacts" autocomplete="off"><div id="rows"></div><button class="primary" id="add">+ Add contact</button><div class="note">${status}</div>`;
  $("lock").onclick = () => exit();
  $("add").onclick = () => edit(-1);
  $("search").oninput = () => {
    const q = $("search").value.toLowerCase().trim();
    const rows = $("rows");
    rows.replaceChildren();
    session.contacts.forEach((c, i) => {
      if (![c.name, c.number, c.relation].join(" ").toLowerCase().includes(q))
        return;
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = `<div><b></b><small></small><a>${phone}</a></div><button>Edit</button>`;
      row.querySelector("b").textContent = c.name;
      row.querySelector("small").textContent =
        (c.star ? "Priority · " : "") + c.relation;
      const a = row.querySelector("a");
      a.href = "tel:" + c.number.replace(/[^+0-9]/g, "");
      a.append(c.number);
      row.querySelector("button").onclick = () => edit(i);
      rows.append(row);
    });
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
    if (contacts.length > 100) throw Error("Limit: 100 contacts.");
    contacts.sort(
      (a, b) =>
        Number(!!b.star) - Number(!!a.star) || a.name.localeCompare(b.name),
    );
    const f = card.querySelector("form");
    f.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      if (!demo) {
        const box = await seal(current.key, contacts);
        if (session !== current) return;
        current.version = (
          await api({
            action: "save",
            proof: current.proof,
            version: current.version,
            box,
          })
        ).version;
      }
      if (session === current) {
        current.contacts = contacts;
        list();
      }
    } finally {
      f.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  });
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
