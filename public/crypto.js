const utf = new TextEncoder();
export const b64 = (bytes) => {
  const data = new Uint8Array(bytes);
  let raw = "";
  for (let i = 0; i < data.length; i += 8192)
    raw += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(raw);
};
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export async function derive(phrase, salt) {
  const master = await crypto.subtle.importKey(
    "raw",
    utf.encode(phrase.normalize("NFC")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: bytes(salt), iterations: 600000, hash: "SHA-256" },
    master,
    256,
  );
  const seed = await crypto.subtle.importKey("raw", bits, "HKDF", false, [
    "deriveBits",
  ]);
  const split = (info) =>
    crypto.subtle.deriveBits(
      {
        name: "HKDF",
        salt: bytes(salt),
        hash: "SHA-256",
        info: utf.encode(info),
      },
      seed,
      256,
    );
  const key = await crypto.subtle.importKey(
    "raw",
    await split("ICE encryption v1"),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  return { key, proof: b64(await split("ICE access v1")) };
}
export async function seal(key, contacts) {
  const iv = random(12);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    utf.encode(JSON.stringify(contacts)),
  );
  return { iv: b64(iv), data: b64(data) };
}
export async function unseal(key, box) {
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(box.iv) },
    key,
    bytes(box.data),
  );
  return JSON.parse(new TextDecoder().decode(raw));
}
