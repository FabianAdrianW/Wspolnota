// quote-inbound — webhook dla odpowiedzi od firm.
// Wywołanie: POST {SUPABASE_URL}/functions/v1/quote-inbound?secret=<inbound_secret z vault>
// Przyjmuje JSON {from, subject, text} (np. z Cloudflare Email Worker) lub formularz (Mailgun/SendGrid).
import { checkSecret, cors, db, json, log, parseQuote, settings } from "./lib.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  if (!(await checkSecret("inbound_secret", url.searchParams.get("secret")))) {
    return json({ error: "unauthorized" }, 401);
  }

  let from = "", subject = "", text = "";
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const b = await req.json();
    const d = b.data ?? b;
    from = String(d.from?.email ?? d.from ?? "");
    subject = String(d.subject ?? "");
    text = String(d.text ?? d.plain ?? d.html ?? "");
  } else {
    const f = await req.formData();
    from = String(f.get("from") ?? f.get("sender") ?? "");
    subject = String(f.get("subject") ?? "");
    text = String(f.get("body-plain") ?? f.get("stripped-text") ?? f.get("text") ?? f.get("html") ?? "");
  }
  text = text.replace(/<[^>]+>/g, " ").replace(/\s+\n/g, "\n").trim();

  // dopasowanie: token z tematu/treści, potem adres nadawcy
  const token = (subject + " " + text).match(/WYC-([a-f0-9]{8})/i)?.[1]?.toLowerCase();
  let req_: any = null;
  if (token) {
    const { data } = await db.from("quote_requests").select("*, quote_rounds(service)").eq("token", token).maybeSingle();
    req_ = data;
  }
  if (!req_ && from) {
    const email = (from.match(/[^\s<>]+@[^\s<>]+/)?.[0] ?? "").toLowerCase();
    const { data: firm } = await db.from("firms").select("id").ilike("email", email).maybeSingle();
    if (firm) {
      const { data } = await db.from("quote_requests").select("*, quote_rounds(service)")
        .eq("firm_id", firm.id).order("id", { ascending: false }).limit(1).maybeSingle();
      req_ = data;
    }
  }
  if (!req_) {
    await log("inbound", false, `Nie dopasowano maila od ${from}: „${subject.slice(0, 120)}”`, { from, subject, text: text.slice(0, 2000) });
    return json({ ok: false, reason: "Nie dopasowano zapytania" }, 200);
  }

  const s = await settings();
  let parsed: { price_min: number | null; price_max: number | null; note: string; valid_until: string | null } = { price_min: null, price_max: null, note: "", valid_until: null };
  try {
    parsed = await parseQuote(text, req_.quote_rounds.service, Number(s.units_count || 6));
  } catch (e) {
    parsed.note = "Analiza AI nieudana: " + String(e).slice(0, 150);
  }
  await db.from("quote_requests").update({
    reply_text: text.slice(0, 20000),
    price_min: parsed.price_min,
    price_max: parsed.price_max,
    price_note: parsed.note,
    valid_until: parsed.valid_until,
    status: "odpowiedz",
    reply_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", req_.id);

  await log("inbound", parsed.price_min != null, `Odpowiedź od ${from} → ${parsed.price_min != null ? `${parsed.price_min}–${parsed.price_max} zł` : "bez ceny"}`,
    { request_id: req_.id, from, subject, parsed });
  return json({ ok: true, request_id: req_.id, parsed });
});
