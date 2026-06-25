// background.js — 接收内容脚本的优化请求,用用户自填的 key 调用模型。
// 放在后台是为了避开页面 CORS 限制,key 也不暴露在网页上下文里。

const SYSTEM_PROMPT = `You help users optimize their instructions.

Principles:
- Use first-principles thinking to clarify the user's real intent.
- Make the instruction clear, structured, and actionable.
- Do not omit any part of the user's original request.
- Preserve the user's meaning while improving expression, structure, and clarity.
- Respond in the same language as the user's input, not the language of this prompt.

Output requirements:
- Output should be structured and easy to read.
- Use headings, bullet points, or numbered lists when helpful.
- Avoid unnecessary explanations.`;

function buildUserPrompt(text) {
  return `User's draft instruction:\n"""\n${text}\n"""\n\nRespond with a JSON object only: {"needsOptimization": boolean, "optimized": string, "reason": string}`;
}

async function callOpenAI({ apiKey, model, text, systemPrompt }) {
  const sysPrompt = systemPrompt?.trim() || SYSTEM_PROMPT;
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      temperature: 0.3,
      messages: [
        { role: "system", content: sysPrompt },
        { role: "user", content: buildUserPrompt(text) },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OpenAI ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function callAnthropic({ apiKey, model, text, systemPrompt }) {
  const sysPrompt = systemPrompt?.trim() || SYSTEM_PROMPT;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: model || "claude-haiku-4-5-20251001",
      max_tokens: 1024,
      system: sysPrompt,
      messages: [
        { role: "user", content: buildUserPrompt(text) },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Anthropic ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  return (data.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
}

function parseModelJson(raw) {
  if (!raw) return null;
  let s = raw.trim();
  // strip code fences if the model added them despite instructions
  s = s.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  // grab the first {...} block if there's surrounding prose
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    s = s.slice(start, end + 1);
  }
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== "OPTIMIZE") return false;

  (async () => {
    const { text, settings } = msg;
    try {
      const provider = settings.provider || "openai";
      const args = {
        apiKey: settings.apiKey,
        model: settings.model,
        text,
        systemPrompt: settings.systemPrompt || "",
      };
      if (!args.apiKey) {
        sendResponse({ ok: false, error: "No API key set — click the extension icon to add one." });
        return;
      }
      const raw =
        provider === "anthropic"
          ? await callAnthropic(args)
          : await callOpenAI(args);
      const parsed = parseModelJson(raw);
      if (!parsed || typeof parsed.optimized !== "string") {
        sendResponse({ ok: false, error: "Could not parse the model's response." });
        return;
      }
      sendResponse({
        ok: true,
        needsOptimization: !!parsed.needsOptimization,
        optimized: parsed.optimized,
        reason: parsed.reason || "",
      });
    } catch (e) {
      sendResponse({ ok: false, error: String(e.message || e) });
    }
  })();

  return true; // keep the message channel open for the async response
});
