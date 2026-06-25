// popup.js — 读取/保存设置。
const DEFAULTS = {
  enabled: true,
  provider: "openai",
  apiKey: "",
  model: "",
  systemPrompt: "",
};

const MODEL_PLACEHOLDER = {
  openai: "gpt-4o-mini",
  anthropic: "claude-haiku-4-5-20251001",
};

const $ = (id) => document.getElementById(id);

function applyProviderHints() {
  const p = $("provider").value;
  $("model").placeholder = MODEL_PLACEHOLDER[p] || "";
  $("keyHint").textContent =
    p === "anthropic"
      ? "Anthropic key (sk-ant-…) — stored locally, sent only to api.anthropic.com."
      : "OpenAI key (sk-…) — stored locally, sent only to api.openai.com.";
}

function load() {
  chrome.storage.local.get(DEFAULTS, (s) => {
    $("enabled").checked = s.enabled;
    $("provider").value = s.provider || "openai";
    $("apiKey").value = s.apiKey || "";
    $("model").value = s.model || "";
    $("systemPrompt").value = s.systemPrompt || "";
    applyProviderHints();
  });
}

function save() {
  const data = {
    enabled: $("enabled").checked,
    provider: $("provider").value,
    apiKey: $("apiKey").value.trim(),
    model: $("model").value.trim(),
    systemPrompt: $("systemPrompt").value.trim(),
  };
  chrome.storage.local.set(data, () => {
    const st = $("status");
    st.textContent = "Saved ✓";
    setTimeout(() => (st.textContent = ""), 1500);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  load();
  $("provider").addEventListener("change", applyProviderHints);
  $("save").addEventListener("click", save);
  $("resetPrompt").addEventListener("click", () => {
    $("systemPrompt").value = "";
    save();
  });
  $("enabled").addEventListener("change", save);
});
