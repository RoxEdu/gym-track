// Minimal Groq (OpenAI-compatible) client via fetch — avoids adding an SDK dependency.
const GROQ_BASE = "https://api.groq.com/openai/v1";

function apiKey(): string | null {
  return process.env.GROQ_API_KEY || null;
}

export async function pickGroqModel(): Promise<string | null> {
  const key = apiKey();
  if (!key) return null;
  try {
    const res = await fetch(`${GROQ_BASE}/models`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const available: string[] = (data?.data || []).map((m: any) => m.id);
    const skip = ["embed", "vision", "whisper", "tts", "guard"];
    const chatModels = available.filter((m) => !skip.some((s) => m.toLowerCase().includes(s)));
    for (const keyword of ["70b", "8b", "versatile", "instant"]) {
      for (const m of [...chatModels].sort()) {
        if (m.toLowerCase().includes(keyword)) return m;
      }
    }
    return chatModels.length ? chatModels[0] : null;
  } catch {
    return null;
  }
}

export async function chatCompletion(
  messages: any[],
  opts: { temperature?: number; max_tokens?: number; model?: string } = {}
): Promise<string | null> {
  const key = apiKey();
  if (!key) return null;
  const model = opts.model || (await pickGroqModel());
  if (!model) return null;
  try {
    const res = await fetch(`${GROQ_BASE}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        temperature: opts.temperature ?? 0.4,
        max_tokens: opts.max_tokens ?? 800,
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`groq ${res.status}: ${txt.slice(0, 200)}`);
    }
    const data = await res.json();
    return (data?.choices?.[0]?.message?.content || "").trim();
  } catch (e) {
    throw e;
  }
}

export async function callGroqChat(messages: any[]): Promise<string> {
  const key = apiKey();
  if (!key) return "Chat is not configured (missing GROQ_API_KEY).";
  try {
    const model = await pickGroqModel();
    if (!model) return "No usable models found on this Groq account.";
    const reply = await chatCompletion(messages, { temperature: 0.4, max_tokens: 800, model });
    return reply || "Sorry, I couldn't reach the AI right now.";
  } catch (e: any) {
    return `Sorry, I couldn't reach the AI right now. (error=${e?.message || e})`;
  }
}
