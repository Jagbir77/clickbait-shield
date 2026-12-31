(() => {
  const ROW = "ytd-search ytd-video-renderer, ytd-search yt-lockup-view-model";
  const root = document.documentElement;

  let settings = { ...DEFAULTS };
  let ready = false;
  let limit = DEFAULTS.perPage;
  let query = null;
  let aiReady = false;
  let moreBar = null;

  // ---------- small helpers ----------
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const send = msg => chrome.runtime.sendMessage(msg);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const onSearch = () => location.pathname === "/results";

  // ---------- transcript ----------
  let version = null;
  function clientVersion() {
    if (version) return version;
    for (const s of document.scripts) {
      const m = s.textContent.match(/"INNERTUBE_CLIENT_VERSION":"([\d.]+)"/);
      if (m) return (version = m[1]);
    }
    return "2.20261222.00.00";
  }

  // Same request YouTube's own "Show transcript" panel makes. Unofficial: if
  // YouTube changes it, this function is the one to fix. Sent without cookies,
  // so these requests aren't tied to the viewer's account.
  async function getTranscript(id) {
    const params = btoa("\xaa\x09\x0f\x0a\x0b" + id + "\x18\x01");
    const res = await fetch("https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false", {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        context: { client: { clientName: "WEB", clientVersion: clientVersion(), hl: "en", gl: "US" } },
        panelId: "PAmodern_transcript_view",
        params
      })
    });
    if (!res.ok) throw new Error("transcript " + res.status);
    const lines = [];
    (function walk(o) {
      if (!o || typeof o !== "object") return;
      const text = o.transcriptSegmentViewModel?.simpleText;
      if (text) lines.push(text.replace(/\s+/g, " ").trim());
      for (const v of Object.values(o)) walk(v);
    })(await res.json());
    return lines.join(" ");
  }

  const provider = () => PROVIDERS[settings.provider] || PROVIDERS.gemini;

  function sample(text) {
    const p = provider(), local = p === PROVIDERS.ollama || isLocal(settings[p.url]);
    let max = (local && p.localMaxChars) || p.maxChars;
    // Hindi and other non-Latin scripts take up more of a small model's room.
    if (local && (text.match(/[^\x00-\x7f]/g) || []).length > text.length * 0.3) max /= 2;
    if (text.length <= max) return { transcript: text, sampled: false };
    const pieces = 12, size = max / pieces, step = (text.length - size) / (pieces - 1);
    const out = [];
    for (let i = 0; i < pieces; i++) out.push(text.slice(Math.round(i * step), Math.round(i * step + size)));
    return { transcript: out.join("\n[...]\n"), sampled: true };
  }

  // ---------- one-at-a-time queue, so the free per-minute limit isn't hit ----------
  const jobs = [];
  let working = false;
  async function enqueue(job, first) {
    first ? jobs.unshift(job) : jobs.push(job);
    if (working) return;
    working = true;
    while (jobs.length) {
      try { await jobs.shift()(); } catch (e) { console.debug("[Clickbait Shield]", e); }
    }
    working = false;
  }

  // ---------- cards ----------
  const ERRORS = {
    no_transcript: "No transcript, so no summary for this one.",
    transcript_failed: "Couldn't get the transcript from YouTube.",
    daily_limit: "Today's free Gemini limit is used up. It resets at midnight Pacific time.",
    bad_key: "{ai} didn't accept your key.",
    forbidden: "{ai} refused this request.",
    no_credit: "Your {ai} account is out of credit.",
    bad_model: "{ai} doesn't have that model. Choose another in settings.",
    ollama_blocked: "Ollama is blocking the extension. Settings shows how to allow it.",
    offline: "Couldn't reach {ai}. Is it running, and are you online?",
    too_slow: "{ai} took more than 4 minutes. Try a smaller model.",
    busy: "{ai} is busy right now.",
    other: "Something went wrong."
  };
  const RETRY = new Set(["transcript_failed", "offline", "too_slow", "busy", "other"]);
  const FIX = new Set(["bad_key", "forbidden", "no_credit", "bad_model", "ollama_blocked"]);

  function readRow(row) {
    const link = row.querySelector("a#video-title");
    const id = link?.href.match(/[?&]v=([\w-]{11})/)?.[1];
    if (!id) return null;
    const badge = [...row.querySelectorAll("ytd-thumbnail badge-shape, ytd-thumbnail #text")]
      .map(b => b.textContent.trim()).find(t => /^\d+(:\d\d)+$/.test(t));
    return {
      id,
      title: (link.getAttribute("title") || link.textContent).trim(),
      channel: row.querySelector("ytd-channel-name #text")?.textContent.trim() || "",
      duration: badge || ""
    };
  }

  function button(label, onClick) {
    const b = el("button", "ycs-btn", label);
    b.type = "button";
    b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  }

  function show(card, state, data = {}) {
    const body = card.querySelector(".ycs-body");
    body.replaceChildren();
    card.dataset.state = state;
    if (state === "idle") {
      body.append(button("What's in this?", () => start(card, true)));
    } else if (state === "loading") {
      body.append(el("p", "ycs-quiet", data.text || "Reading the transcript…"));
    } else if (state === "no_setup") {
      body.append(button("Set up your AI", () => send({ type: "openSettings" })));
    } else if (state === "error") {
      const text = (ERRORS[data.error] || ERRORS.other).replace("{ai}", provider().name);
      body.append(el("p", "ycs-quiet", data.detail ? `${text} (${data.detail.slice(0, 140)})` : text));
      if (RETRY.has(data.error)) body.append(button("Try again", () => start(card, true)));
      if (FIX.has(data.error)) body.append(button("Open settings", () => send({ type: "openSettings" })));
    } else if (state === "done") {
      if (data.mood) body.append(el("p", "ycs-mood", data.mood));
      body.append(el("p", "ycs-about", data.about));
      if (data.points.length) {
        const ul = el("ul", "ycs-points");
        for (const p of data.points) ul.append(el("li", "", p));
        body.append(ul);
      }
      if (data.match !== "yes") {
        const label = data.match === "no" ? "Doesn't match the title" : "Only partly matches the title";
        body.append(el("p", "ycs-note", data.note ? `${label}: ${data.note}` : label));
      }
    }
  }

  function start(card, clicked) {
    const id = card.dataset.id;
    const stale = () => card.dataset.id !== id || !card.isConnected;
    show(card, "loading", { text: "Waiting…" });
    enqueue(async () => {
      if (stale()) return;
      const cached = await send({ type: "cached", id });
      if (stale()) return;
      if (cached) return show(card, "done", cached);
      show(card, "loading");
      let text;
      try { text = await getTranscript(id); }
      catch { if (!stale()) show(card, "error", { error: "transcript_failed" }); return; }
      if (stale()) return;
      if (text.length < 40) return show(card, "error", { error: "no_transcript" });

      const video = { ...card.video, ...sample(text) };
      show(card, "loading", { text: "Writing the summary…" });
      let r;
      for (let attempt = 0; attempt < 3; attempt++) {
        r = await send({ type: "summarize", video });
        if (stale() || r?.error !== "busy" || attempt === 2) break;
        show(card, "loading", { text: `${provider().name} is busy. Trying again in ${r.wait}s…` });
        await sleep(r.wait * 1000);
        if (stale()) return;
      }
      if (stale()) return;
      if (r?.result) return show(card, "done", r.result);
      if (r?.error === "no_setup") { aiReady = false; return show(card, "no_setup"); }
      show(card, "error", r || { error: "other" });
      // These will fail for every other video too, so stop asking.
      if (r?.error === "daily_limit" || r?.error === "offline" || FIX.has(r?.error)) {
        jobs.length = 0;
        document.querySelectorAll('.ycs-card[data-state="loading"]').forEach(c => show(c, "idle"));
      }
    }, clicked);
  }

  function dressRow(row, index) {
    const video = readRow(row);
    if (!video) return;
    let card = row.querySelector(".ycs-card");
    // YouTube reuses row elements for different videos, so check the id.
    if (!card || card.dataset.id !== video.id) {
      card?.remove();
      card = el("div", "ycs-card");
      card.dataset.id = video.id;
      card.append(el("p", "ycs-length"), el("div", "ycs-body"));
      (row.querySelector(".text-wrapper") || row).append(card);
      show(card, aiReady ? "idle" : "no_setup");
    }
    card.video = video;
    const length = card.querySelector(".ycs-length");
    const label = video.duration ? `Length ${video.duration}` : "";
    if (length.textContent !== label) length.textContent = label;
    if (aiReady && index < settings.auto && !card.dataset.auto) {
      card.dataset.auto = "1";
      if (card.dataset.state === "idle") start(card, false);
    }
  }

  // ---------- the list ----------
  const isShort = row => Boolean(row.querySelector('a[href*="/shorts/"]'));

  function update() {
    const active = ready && settings.enabled && onSearch();
    root.classList.toggle("ycs-on", settings.enabled && onSearch());
    if (!active) {
      root.classList.remove("ycs-hold");
      document.querySelectorAll(".ycs-card, .ycs-more").forEach(n => n.remove());
      document.querySelectorAll(".ycs-hidden").forEach(n => n.classList.remove("ycs-hidden"));
      moreBar = null;
      return;
    }
    const q = new URLSearchParams(location.search).get("search_query");
    if (q !== query) { query = q; limit = settings.perPage; }

    let i = 0;
    for (const row of document.querySelectorAll(ROW)) {
      const hide = isShort(row) || i >= limit;
      if (row.classList.contains("ycs-hidden") !== hide) row.classList.toggle("ycs-hidden", hide);
      if (hide) { if (!isShort(row)) i++; continue; }
      if (row.matches("ytd-video-renderer")) dressRow(row, i);
      i++;
    }

    // Holding back YouTube's loader is what stops the endless scroll.
    const hold = i >= limit;
    root.classList.toggle("ycs-hold", hold);
    const list = document.querySelector("ytd-search ytd-two-column-search-results-renderer #primary");
    if (hold && list) {
      if (!moreBar) {
        moreBar = el("div", "ycs-more");
        moreBar.append(button(`Show ${settings.perPage} more`, () => { limit += settings.perPage; update(); }));
      }
      if (moreBar.parentElement !== list || list.lastElementChild !== moreBar) list.append(moreBar);
    } else if (moreBar) { moreBar.remove(); moreBar = null; }
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      // After the extension is updated, old tabs lose their connection to it.
      if (!chrome.runtime?.id) return observer.disconnect();
      update();
    }, 120);
  }
  const observer = new MutationObserver(() => { if (onSearch() || root.classList.contains("ycs-on")) schedule(); });

  // ---------- start ----------
  update();   // hides thumbnails before the first paint
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
  document.addEventListener("yt-navigate-finish", schedule);

  (async () => {
    settings = await chrome.storage.sync.get(DEFAULTS);
    aiReady = await send({ type: "isReady" });
    ready = true;
    update();
  })();

  async function refresh() {
    settings = await chrome.storage.sync.get(DEFAULTS);
    aiReady = await send({ type: "isReady" });
    query = null;
    document.querySelectorAll(".ycs-card, .ycs-more").forEach(n => n.remove());
    moreBar = null;
    update();
  }
  chrome.storage.sync.onChanged.addListener(refresh);
  chrome.runtime.onMessage.addListener(m => { if (m?.type === "setupChanged") refresh(); });
})();
