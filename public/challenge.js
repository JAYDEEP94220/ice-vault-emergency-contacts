const sitekey = "0x4AAAAAAGxT5e4P2nHjg4TV";
let loader;
export function challenge(el) {
  if (["localhost", "127.0.0.1"].includes(location.hostname))
    return { get() {}, reset() {}, destroy() {} };
  let id,
    token = "";
  el.textContent = "Loading verification…";
  if (!loader)
    loader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  loader
    .then(() => {
      if (!el.isConnected) return;
      el.replaceChildren();
      id = window.turnstile.render(el, {
        sitekey,
        action: "signup",
        size: "flexible",
        callback: (t) => (token = t),
        "expired-callback": () => (token = ""),
        "error-callback": () => {
          token = "";
        },
      });
    })
    .catch(() => {
      loader = null;
      el.textContent = "Verification unavailable. Reload to try again.";
    });
  return {
    get() {
      if (!token)
        throw Error("Complete the verification before creating a vault.");
      return token;
    },
    reset() {
      token = "";
      if (id != null) window.turnstile.reset(id);
    },
    destroy() {
      if (id != null) window.turnstile.remove(id);
      token = "";
    },
  };
}
