// Wspólny kod automatyzacji wycen (kopiowany do quotes-run i quote-inbound)
import { createClient } from "npm:@supabase/supabase-js@2";

export const env = (k: string, d = "") => Deno.env.get(k) ?? d;
export const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...cors },
  });
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

export const SERVICES: Record<string, { label: string; query: string }> = {
  przeglad_kominiarski: { label: "okresowy przegląd przewodów kominowych i wentylacyjnych (kominiarski)", query: "kominiarz usługi kominiarskie" },
  przeglad_gazowy: { label: "okresowy przegląd szczelności instalacji gazowej", query: "przegląd instalacji gazowej" },
  przeglad_elektryczny: { label: "5-letni przegląd i pomiary instalacji elektrycznej i odgromowej", query: "pomiary elektryczne przegląd instalacji elektrycznej" },
  przeglad_budowlany: { label: "roczny przegląd stanu technicznego budynku (art. 62 Prawa budowlanego)", query: "przegląd budowlany roczny inspektor nadzoru" },
};

export async function checkSecret(name: string, value: string | null) {
  if (!value) return false;
  const { data } = await db.rpc("check_secret", { p_name: name, p_value: value });
  return data === true;
}

export async function log(kind: string, ok: boolean, message: string, details?: unknown, user_id?: string | null) {
  try {
    await db.from("automation_log").insert({ kind, ok, message: message.slice(0, 1000), details: details ?? null, user_id: user_id ?? null });
  } catch { /* log nie może przerwać automatu */ }
}

export async function settings(): Promise<Record<string, string>> {
  const { data } = await db.from("settings").select("key,value");
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
}

// ---------- OpenRouter ----------
export async function llm(messages: { role: string; content: string }[], opts: { online?: boolean; json?: boolean } = {}) {
  const key = env("OPENROUTER_API_KEY");
  if (!key) throw new Error("Brak OPENROUTER_API_KEY");
  const model = env("OPENROUTER_MODEL", "anthropic/claude-haiku-5.5");
  const body: Record<string, unknown> = { model, messages, temperature: 0 };
  if (opts.online) body.plugins = [{ id: "web", max_results: 10 }];
  if (opts.json) body.response_format = { type: "json_object" };
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": env("APP_URL", "https://wspolnota.app"),
      "X-Title": "Wspolnota Fiolkowa",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`OpenRouter ${r.status}: ${await r.text()}`);
  const d = await r.json();
  return String(d.choices?.[0]?.message?.content ?? "");
}

export function parseJson<T>(s: string): T | null {
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}

// ---------- Analiza odpowiedzi firmy ----------
export async function parseQuote(text: string, service: string, units: number) {
  const out = await llm([
    {
      role: "system",
      content:
        "Wyciągasz cenę z odpowiedzi firmy na zapytanie ofertowe. Odpowiadasz wyłącznie JSON: " +
        '{"price_min": number|null, "price_max": number|null, "note": string}. ' +
        `Ceny podaj w PLN brutto ZA CAŁĄ USŁUGĘ dla ${units} lokali (jeśli firma podała cenę za lokal/komin, przelicz i opisz w note). ` +
        "Jeśli jest jedna cena, price_min = price_max. Jeśli firma odmawia lub nie podaje ceny, oba null. " +
        "note: max 200 znaków po polsku — jednostka, co obejmuje, proponowany termin, warunki.",
    },
    { role: "user", content: `Usługa: ${service}\n\nOdpowiedź firmy:\n${text.slice(0, 8000)}` },
  ], { json: true });
  const p = parseJson<{ price_min: number | null; price_max: number | null; note: string }>(out);
  return p ?? { price_min: null, price_max: null, note: "Nie udało się odczytać ceny — sprawdź treść ręcznie." };
}

// ---------- E-mail (Resend) ----------
export async function sendMail(to: string | string[], subject: string, text: string) {
  const key = env("RESEND_API_KEY");
  if (!key) throw new Error("Brak RESEND_API_KEY");
  // TRYB TESTOWY: każdy mail trafia do administratora zamiast do adresata
  const s = await settings();
  if (s.test_mode !== "0") {
    let admin = s.test_email;
    if (!admin) {
      const { data } = await db.from("profiles").select("email").eq("role", "admin").limit(1).maybeSingle();
      admin = data?.email ?? "";
    }
    if (!admin) throw new Error("Tryb testowy: brak adresu administratora");
    const orig = (Array.isArray(to) ? to : [to]).join(", ");
    text = `[TRYB TESTOWY — ten mail normalnie trafiłby do: ${orig}]\n\n` + text;
    subject = `[TEST] ${subject}`;
    to = admin;
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("MAIL_FROM"),
      to: Array.isArray(to) ? to : [to],
      reply_to: env("MAIL_REPLY_TO") || undefined,
      subject,
      text,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}
