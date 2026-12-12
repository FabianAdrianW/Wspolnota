// assistant — czat z AI, który wykonuje działania w aplikacji w imieniu zalogowanego mieszkańca.
// Wszystkie zapytania idą z tokenem użytkownika, więc obowiązują te same uprawnienia (RLS) co w aplikacji.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...cors } });
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

type Ctx = { db: SupabaseClient; uid: string; role: string; name: string; unit: string | null; token: string };
const staff = (c: Ctx) => c.role === "admin" || c.role === "zarzad";
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });

const KINDS = ["przeglad_kominiarski", "przeglad_gazowy", "przeglad_budowlany", "przeglad_elektryczny", "zebranie", "dyzur", "smieci", "inne"];

const tools = [
  fn("list_events", "Lista wydarzeń w kalendarzu wspólnoty (domyślnie od dziś).", { from: str("YYYY-MM-DD"), to: str("YYYY-MM-DD") }),
  fn("create_event", "Dodaje wydarzenie do kalendarza.", {
    title: str(), date: str("YYYY-MM-DD"), time: str("HH:MM, opcjonalnie"), kind: { type: "string", enum: KINDS },
    recurrence: { type: "string", enum: ["none", "yearly", "5y"] }, auto_quotes: { type: "boolean", description: "Automatycznie zbierz wyceny firm (tylko przeglądy)" },
    description: str(),
  }, ["title", "date"]),
  fn("update_event", "Zmienia wydarzenie (podaj tylko zmieniane pola).", {
    id: { type: "integer" }, title: str(), date: str("YYYY-MM-DD"), time: str("HH:MM"), kind: { type: "string", enum: KINDS },
    recurrence: { type: "string", enum: ["none", "yearly", "5y"] }, auto_quotes: { type: "boolean" }, description: str(),
  }, ["id"]),
  fn("list_issues", "Lista spraw/usterek.", { status: { type: "string", enum: ["otwarte", "zamkniete", "wszystkie"] } }),
  fn("create_issue", "Zgłasza sprawę, usterkę, propozycję lub sprawę z rękojmi.", {
    title: str(), description: str(), category: { type: "string", enum: ["sprawa", "usterka", "propozycja", "rekojmia"] },
    priority: { type: "integer", description: "1 pilne, 2 ważne, 3 normalne, 4 kiedyś" },
  }, ["title"]),
  fn("update_issue", "Zmienia status lub priorytet sprawy.", {
    id: { type: "integer" }, status: { type: "string", enum: ["nowa", "w_toku", "zrobione", "odrzucona"] }, priority: { type: "integer" },
  }, ["id"]),
  fn("comment_issue", "Dodaje komentarz do sprawy.", { id: { type: "integer" }, body: str() }, ["id", "body"]),
  fn("post_chat", "Wysyła wiadomość na czat ogólny wspólnoty.", {
    body: str(), channel: { type: "string", enum: ["ogolny", "remonty", "teren", "luzne"] },
  }, ["body"]),
  fn("list_neighbours", "Lista mieszkańców (imię, lokal, id).", {}),
  fn("send_private_message", "Wysyła prywatną wiadomość do sąsiada.", { recipient_id: str("id z list_neighbours"), body: str() }, ["recipient_id", "body"]),
  fn("fund_summary", "Saldo funduszu, zbiórki, wpłaty lokali.", {}),
  fn("report_payment", "Zgłasza wpłatę użytkownika na zbiórkę (do potwierdzenia przez zarząd).", {
    campaign_id: { type: "integer" }, amount: { type: "number" }, method: { type: "string", enum: ["przelew", "blik", "gotowka"] }, date: str("YYYY-MM-DD"),
  }, ["campaign_id", "amount"]),
  fn("list_polls", "Aktywne i zakończone głosowania z wynikami.", {}),
  fn("vote", "Oddaje głos w głosowaniu.", { poll_id: { type: "integer" }, option_id: { type: "integer" } }, ["poll_id", "option_id"]),
  fn("quotes_report", "Raporty wycen przeglądów (od najtańszej).", { round_id: { type: "integer", description: "opcjonalnie" } }),
  fn("list_contacts", "Kontakty alarmowe i fachowcy.", {}),
  // tylko zarząd
  fn("create_announcement", "[zarząd] Publikuje ogłoszenie.", { title: str(), body: str(), pinned: { type: "boolean" } }, ["title", "body"]),
  fn("create_poll", "[zarząd] Tworzy głosowanie.", { title: str(), description: str(), options: { type: "array", items: { type: "string" } }, closes_at: str("YYYY-MM-DD HH:MM") }, ["title", "options"]),
  fn("start_quotes", "[zarząd] Uruchamia teraz automat wycen dla wydarzenia-przeglądu.", { event_id: { type: "integer" } }, ["event_id"]),
  fn("add_contact", "[zarząd] Dodaje kontakt.", { name: str(), role: str(), phone: str(), email: str(), emergency: { type: "boolean" } }, ["name"]),
];
function str(description?: string) { return description ? { type: "string", description } : { type: "string" }; }
function fn(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { type: "function", function: { name, description, parameters: { type: "object", properties, required } } };
}

async function run(c: Ctx, name: string, a: any): Promise<unknown> {
  const need = (ok: boolean) => { if (!ok) throw new Error("To działanie może wykonać tylko zarząd."); };
  const chk = <T,>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };
  switch (name) {
    case "list_events": {
      let q = c.db.from("events").select("id,title,starts_on,start_time,kind,recurrence,auto_quotes").gte("starts_on", a.from || today()).order("starts_on").limit(40);
      if (a.to) q = q.lte("starts_on", a.to);
      return chk(await q);
    }
    case "create_event":
      return chk(await c.db.from("events").insert({
        title: a.title, starts_on: a.date, start_time: a.time || null, kind: a.kind || "inne", recurrence: a.recurrence || "none",
        auto_quotes: !!a.auto_quotes, description: a.description || "", created_by: c.uid, updated_by: c.uid,
      }).select("id,title,starts_on").single());
    case "update_event": {
      const p: Record<string, unknown> = { updated_by: c.uid, updated_at: new Date().toISOString() };
      for (const [k, v] of Object.entries({ title: a.title, starts_on: a.date, start_time: a.time, kind: a.kind, recurrence: a.recurrence, auto_quotes: a.auto_quotes, description: a.description }))
        if (v !== undefined) p[k] = v;
      return chk(await c.db.from("events").update(p).eq("id", a.id).select("id,title,starts_on").single());
    }
    case "list_issues": {
      let q = c.db.from("issues").select("id,title,category,priority,status,created_at").order("priority").limit(40);
      if (a.status !== "wszystkie") q = q.in("status", a.status === "zamkniete" ? ["zrobione", "odrzucona"] : ["nowa", "w_toku"]);
      return chk(await q);
    }
    case "create_issue":
      return chk(await c.db.from("issues").insert({
        title: a.title, description: a.description || "", category: a.category || "sprawa", priority: a.priority || 3, author: c.uid,
      }).select("id,title").single());
    case "update_issue": {
      const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (a.status) p.status = a.status;
      if (a.priority) p.priority = a.priority;
      const r = chk(await c.db.from("issues").update(p).eq("id", a.id).select("id,title,status,priority").single());
      await c.db.from("issue_comments").insert({ issue_id: a.id, author: c.uid, body: `zmienił(a) ${a.status ? "status" : "priorytet"} (przez asystenta)` });
      return r;
    }
    case "comment_issue":
      return chk(await c.db.from("issue_comments").insert({ issue_id: a.id, body: a.body, author: c.uid }).select("id").single());
    case "post_chat":
      return chk(await c.db.from("messages").insert({ channel: a.channel || "ogolny", body: a.body, author: c.uid }).select("id").single());
    case "list_neighbours":
      return chk(await c.db.from("profiles").select("id,full_name,unit,role").neq("role", "oczekujacy"));
    case "send_private_message":
      return chk(await c.db.from("direct_messages").insert({ sender: c.uid, recipient: a.recipient_id, body: a.body }).select("id").single());
    case "fund_summary": {
      const [camps, pays, exps] = await Promise.all([
        c.db.from("fund_campaigns").select("id,title,target_amount,per_unit_amount,deadline,active,account_number,transfer_title,blik_phone"),
        c.db.from("payments").select("campaign_id,unit,amount,status"),
        c.db.from("expenses").select("title,amount,spent_on"),
      ]);
      const inc = (pays.data ?? []).filter((p) => p.status === "potwierdzona").reduce((s, p) => s + Number(p.amount), 0);
      const out = (exps.data ?? []).reduce((s, p) => s + Number(p.amount), 0);
      return { saldo: inc - out, wplywy: inc, wydatki: out, zbiorki: camps.data, wplaty: pays.data, lista_wydatkow: exps.data };
    }
    case "report_payment":
      return chk(await c.db.from("payments").insert({
        campaign_id: a.campaign_id, amount: a.amount, method: a.method || "przelew", paid_on: a.date || today(), unit: c.unit, user_id: c.uid, status: "zgloszona",
      }).select("id,amount").single());
    case "list_polls":
      return chk(await c.db.from("polls").select("id,title,closes_at,poll_options(id,label),poll_votes(option_id,user_id)").order("created_at", { ascending: false }).limit(10));
    case "vote":
      await c.db.from("poll_votes").delete().eq("poll_id", a.poll_id).eq("user_id", c.uid);
      return chk(await c.db.from("poll_votes").insert({ poll_id: a.poll_id, option_id: a.option_id, user_id: c.uid }).select("poll_id").single());
    case "quotes_report": {
      let q = c.db.from("quote_report").select("round_id,name,phone,price_min,price_max,price_note,example_price,status");
      if (a.round_id) q = q.eq("round_id", a.round_id);
      const rows = chk(await q) as any[];
      const rounds = chk(await c.db.from("quote_rounds").select("id,service,status,reply_deadline,events(title,starts_on)").order("created_at", { ascending: false }).limit(5));
      return { rundy: rounds, oferty: rows };
    }
    case "list_contacts":
      return chk(await c.db.from("contacts").select("name,role,phone,email,emergency"));
    case "create_announcement":
      need(staff(c));
      return chk(await c.db.from("announcements").insert({ title: a.title, body: a.body, pinned: !!a.pinned, author: c.uid }).select("id").single());
    case "create_poll": {
      need(staff(c));
      const p = chk(await c.db.from("polls").insert({
        title: a.title, description: a.description || "", closes_at: a.closes_at ? new Date(a.closes_at.replace(" ", "T") + ":00+01:00").toISOString() : null, created_by: c.uid,
      }).select("id").single()) as any;
      chk(await c.db.from("poll_options").insert((a.options as string[]).map((label) => ({ poll_id: p.id, label }))));
      return p;
    }
    case "start_quotes": {
      need(staff(c));
      const r = await fetch(env("SUPABASE_URL") + "/functions/v1/quotes-run", {
        method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", event_id: a.event_id }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Błąd automatu");
      return d;
    }
    case "add_contact":
      need(staff(c));
      return chk(await c.db.from("contacts").insert({ name: a.name, role: a.role || "", phone: a.phone || null, email: a.email || null, emergency: !!a.emergency }).select("id").single());
  }
  throw new Error("Nieznane narzędzie " + name);
}

const LABELS: Record<string, string> = {
  create_event: "Dodano wydarzenie", update_event: "Zmieniono wydarzenie", create_issue: "Zgłoszono sprawę", update_issue: "Zmieniono sprawę",
  comment_issue: "Dodano komentarz", post_chat: "Wysłano na czat", send_private_message: "Wysłano wiadomość prywatną", report_payment: "Zgłoszono wpłatę",
  vote: "Oddano głos", create_announcement: "Opublikowano ogłoszenie", create_poll: "Utworzono głosowanie", start_quotes: "Uruchomiono wyceny", add_contact: "Dodano kontakt",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  const { data: u } = await admin.auth.getUser(token);
  if (!u.user) return json({ error: "Zaloguj się" }, 401);
  const { data: prof } = await admin.from("profiles").select("role,full_name,unit").eq("id", u.user.id).single();
  if (!prof || prof.role === "oczekujacy") return json({ error: "Konto czeka na akceptację" }, 403);
  const key = env("OPENROUTER_API_KEY");
  if (!key) return json({ error: "Asystent nie jest jeszcze podłączony (brak OPENROUTER_API_KEY)." }, 503);

  const ctx: Ctx = {
    db: createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } }),
    uid: u.user.id, role: prof.role, name: prof.full_name, unit: prof.unit, token,
  };
  const body = await req.json().catch(() => ({}));
  const history = (Array.isArray(body.messages) ? body.messages : []).slice(-16)
    .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!history.length) return json({ error: "Pusta wiadomość" }, 400);

  const system = `Jesteś asystentem aplikacji Wspólnoty Mieszkaniowej Fiołkowa 3A–3F w Nadolicach Wielkich (3 budynki, lokale 3A–3F).
Dziś jest ${today()} (strefa Europe/Warsaw). Rozmawiasz z: ${prof.full_name || "mieszkaniec"}${prof.unit ? `, lokal ${prof.unit}` : ""}, rola: ${prof.role}.
Pomagasz i wykonujesz działania narzędziami: kalendarz, sprawy/usterki, czat, wiadomości prywatne, fundusz, głosowania, wyceny przeglądów, kontakty.
Zasady:
- Odpowiadasz po polsku, krótko i konkretnie.
- Zanim coś zmienisz, upewnij się, że wiesz dokładnie co (data, tytuł, komu). Jeśli brakuje danych — dopytaj jednym pytaniem.
- Wiadomości do innych osób (czat, prywatne, ogłoszenia) wysyłaj dopiero, gdy użytkownik zatwierdził treść.
- Nie wymyślaj danych — sprawdzaj narzędziami. Nie potrafisz niczego usuwać; poproś, by użytkownik zrobił to w aplikacji.
- Działania oznaczone [zarząd] są dostępne tylko dla ról admin/zarzad.
- Po wykonaniu działania potwierdź jednym zdaniem, co zrobiłeś.`;

  const messages: any[] = [{ role: "system", content: system }, ...history];
  const actions: { tool: string; ok: boolean; label: string; error?: string }[] = [];
  const model = env("ASSISTANT_MODEL", env("OPENROUTER_MODEL", "deepseek/deepseek-v4.1-flash-1017"));

  for (let step = 0; step < 6; step++) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Wspolnota Fiolkowa", "HTTP-Referer": env("APP_URL", "https://wspolnota.app") },
      body: JSON.stringify({ model, messages, tools, temperature: 0.2 }),
    });
    if (!r.ok) {
      const t = await r.text();
      await admin.from("automation_log").insert({ kind: "assistant", ok: false, message: `OpenRouter ${r.status}: ${t.slice(0, 300)}`, user_id: ctx.uid });
      return json({ error: `Asystent chwilowo niedostępny (OpenRouter ${r.status}).` }, 502);
    }
    const d = await r.json();
    const msg = d.choices?.[0]?.message;
    if (!msg) break;
    messages.push(msg);
    if (!msg.tool_calls?.length) {
      if (actions.length) await admin.from("automation_log").insert({
        kind: "assistant", ok: actions.every((a) => a.ok), user_id: ctx.uid,
        message: actions.map((a) => (a.ok ? a.label : `${a.tool}: ${a.error}`)).join("; "), details: { actions, prompt: history.at(-1)?.content },
      });
      return json({ reply: msg.content ?? "", actions: actions.filter((a) => LABELS[a.tool] || !a.ok) });
    }
    for (const tc of msg.tool_calls) {
      let result: unknown;
      const name = tc.function?.name ?? "";
      try {
        const args = JSON.parse(tc.function?.arguments || "{}");
        result = await run(ctx, name, args);
        actions.push({ tool: name, ok: true, label: LABELS[name] ?? name });
      } catch (e) {
        result = { error: String((e as Error).message ?? e) };
        actions.push({ tool: name, ok: false, label: LABELS[name] ?? name, error: String((e as Error).message ?? e) });
      }
      messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result).slice(0, 12000) });
    }
  }
  return json({ reply: "Nie udało mi się dokończyć — spróbuj prościej sformułować prośbę.", actions });
});
