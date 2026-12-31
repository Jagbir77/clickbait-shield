// Settings and AI services shared by the content script, background worker
// and settings page. API keys are NOT here: they live in storage.local, which
// content scripts are blocked from reading (see background.js).
const DEFAULTS = {
  enabled: true,
  perPage: 8,        // results shown before "Show more"
  auto: 5,           // results summarized without a click
  language: "English",
  provider: "gemini",

  model: "gemini-3.5-flash-lite",        // Gemini
  model_claude: "claude-haiku-5-5",
  model_ollama: "",
  model_custom: "",
  url_ollama: "http://127.0.0.1:11434",
  url_custom: ""
};

// maxChars: how much transcript to send. Local models have less room and are
// slower, so long videos are sampled more tightly for them.
const PROVIDERS = {
  gemini: { name: "Gemini", model: "model", key: "apiKey", needsKey: true, maxChars: 60000 },
  claude: { name: "Claude", model: "model_claude", key: "apiKey_claude", needsKey: true, maxChars: 60000 },
  ollama: { name: "Ollama", model: "model_ollama", url: "url_ollama", maxChars: 12000 },
  custom: { name: "Your AI service", model: "model_custom", url: "url_custom", key: "apiKey_custom", maxChars: 60000, localMaxChars: 12000 }
};

const isLocal = url => /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(url || "");
