const $ = id => document.getElementById(id);
const status = text => { $("status").textContent = text; };

const ABOUT = {
  gemini: "Has a free tier. Get a key from Google AI Studio. Transcripts are sent to Google.",
  claude: "Paid per use, with a key from the Claude Console. A Claude subscription doesn't include this. Transcripts are sent to Anthropic.",
  ollama: "Free and private: transcripts stay on this computer if you pick a model you've downloaded. Slower, and quality depends on the model.",
  custom: "Any service or local app that uses the OpenAI format. Example addresses: https://api.openai.com/v1 or http://localhost:1234/v1 for LM Studio."
};
const MESSAGES = {
  bad_key: "That key wasn't accepted. Copy it again.",
  forbidden: "The service refused this request. Check what your key is allowed to do.",
  no_credit: "The key works, but the account is out of credit.",
  ollama_blocked: "Ollama is running but blocking the extension. Follow the steps below.",
  offline: "Couldn't reach it. Check that it's running and the address is right.",
  too_slow: "It took too long to answer.",
  busy: "The service is busy. Try again in a minute."
};

let saved = { ...DEFAULTS };
const provider = () => $("provider").value;

async function tellTabs() {
  for (const tab of await chrome.tabs.query({})) {
    chrome.tabs.sendMessage(tab.id, { type: "setupChanged" }).catch(() => {});
  }
}

function fillModels(models) {
  $("models").replaceChildren(...models.map(m => Object.assign(document.createElement("option"), { value: m })));
}

async function showProvider() {
  const id = provider(), p = PROVIDERS[id];
  $("about").textContent = ABOUT[id];
  $("urlRow").hidden = !p.url;
  $("url").value = p.url ? saved[p.url] : "";
  $("url").placeholder = "https://api.openai.com/v1";
  $("keyRow").hidden = !p.key;
  $("optional").hidden = Boolean(p.needsKey);
  $("model").value = saved[p.model];
  $("model").placeholder = p.needsKey ? "" : "Test first, then choose from the list";
  $("key").value = "";
  $("ollamaHelp").hidden = true;
  fillModels([]);
  const key = p.key && (await chrome.storage.local.get(p.key))[p.key];
  if (provider() !== id) return;
  $("key").placeholder = key ? "Saved. Paste a new one to replace it." : "Paste your key";
  $("removeKey").hidden = !key;
  const inUse = saved.provider === id;
  if (p.key) status(key ? `A key is saved.${inUse ? "" : " Click Save and test to use it."}` : "No key saved yet.");
  else status(inUse ? "In use." : "Click Save and test to use it.");
}

// Only https, or http on this computer, so a key never travels unencrypted.
function readAddress() {
  try {
    const u = new URL($("url").value.trim());
    const address = u.href.replace(/\/+$/, "");
    return u.protocol === "https:" || (u.protocol === "http:" && isLocal(address)) ? address : null;
  } catch { return null; }
}

async function connect() {
  const id = provider(), p = PROVIDERS[id];
  const url = p.url ? readAddress() : "";
  if (url === null) return status("Use an address that starts with https://, or http://localhost for an app on this computer.");
  const typed = $("key").value.trim();
  const site = p.url ? new URL(url) : id === "claude" ? new URL("https://api.anthropic.com") : null;

  // Chrome shows its permission question only straight after a click, so ask first.
  if (site) {
    const allowed = await chrome.permissions.request({ origins: [`${site.protocol}//${site.hostname}/*`] });
    if (!allowed) return status("Chrome needs your permission to contact that address.");
  }
  // Never send a saved key to a different address than the one it was saved for.
  let key = typed;
  if (p.key && !key && (!p.url || url === saved[p.url])) key = (await chrome.storage.local.get(p.key))[p.key] || "";
  if (p.needsKey && !key) return status("Paste a key first.");

  status("Testing…");
  $("ollamaHelp").hidden = true;
  const r = await chrome.runtime.sendMessage({ type: "testSetup", setup: { provider: id, url, key } });
  // Some services have no model list; that's fine if a model name was typed.
  const noList = id === "custom" && r?.error === "bad_model";
  if (!r?.ok && !noList) {
    if (r?.error === "ollama_blocked") $("ollamaHelp").hidden = false;
    return status(MESSAGES[r?.error] || `Couldn't connect. ${r?.detail || "Try again."}`);
  }

  const models = r.models || [];
  fillModels(models);
  let model = $("model").value.trim();
  if (!model && (id === "ollama" || models.length === 1)) model = models[0] || "";
  $("model").value = model;

  if (p.key) key ? await chrome.storage.local.set({ [p.key]: key }) : await chrome.storage.local.remove(p.key);
  const change = { [p.model]: model };
  if (p.url) change[p.url] = url;
  const listed = !models.length || models.includes(model) || models.includes(`${model}:latest`);
  // Ollama's list is always complete. Other services may leave models out, so only warn.
  const known = model && (id !== "ollama" || (models.length > 0 && listed));
  if (known) change.provider = id;   // switch over only once it can work
  await chrome.storage.sync.set(change);
  Object.assign(saved, change);
  if (p.key && key) { $("key").value = ""; $("key").placeholder = "Saved. Paste a new one to replace it."; $("removeKey").hidden = false; }
  tellTabs();

  if (known) return status(`Connected. ${p.name} will write your summaries with ${model}.${listed ? "" : " It isn't on their list, so check the spelling if summaries fail."}`);
  if (id === "ollama" && !models.length) return status("Ollama is running but has no models. Download one in Ollama first.");
  status(model ? `Connected, but "${model}" isn't on its list. Choose a model above, then test again.`
    : "Connected. Choose a model above, then click Save and test again.");
}

$("connect").addEventListener("click", () => connect().catch(e => status(`Something went wrong. ${e.message}`)));
$("provider").addEventListener("change", showProvider);
$("removeKey").addEventListener("click", async () => {
  await chrome.storage.local.remove(PROVIDERS[provider()].key);
  await showProvider();
  status("Key removed.");
  tellTabs();
});

$("enabled").addEventListener("change", e => chrome.storage.sync.set({ enabled: e.target.checked }));
for (const id of ["auto", "perPage"]) $(id).addEventListener("change", e => chrome.storage.sync.set({ [id]: Number(e.target.value) }));
$("language").addEventListener("change", e => chrome.storage.sync.set({ language: e.target.value }));

(async () => {
  saved = await chrome.storage.sync.get(DEFAULTS);
  $("enabled").checked = saved.enabled;
  for (const id of ["auto", "perPage", "language", "provider"]) $(id).value = saved[id];
  document.querySelectorAll(".id").forEach(n => { n.textContent = chrome.runtime.id; });
  showProvider();
})();
