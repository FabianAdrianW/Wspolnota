// quotes-run — codzienny automat (cron) + akcje zarządu z aplikacji
// Akcje: daily | start {event_id} | send {round_id} | close {round_id} | parse {request_id, text}
import { checkSecret, cors, db, env, json, llm, log, parseJson, parseQuote, sendMail, SERVICES, settings } from "./lib.ts";

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const addYears = (d: string, n: number) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCFullYear(x.getUTCFullYear() + n);
  return x.toISOString().slice(0, 10);
};

async function authorize(req: Request) {
  if (await checkSecret("cron_secret", req.headers.get("x-cron-secret"))) return { who: "cron", uid: null as string | null };
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await db.from("profiles").select("role").eq("id", data.user.id).single();
  if (!p || !["admin", "zarzad"].includes(p.role)) return null;
  return { who: p.role as string, uid: data.user.id as string | null };
}

// ---------- Wyszukiwanie firm ----------
type Firm = {
  name: string; phone?: string; email?: string; website?: string; address?: string; place_id: string; rating?: number;
  email_source?: string; operational?: boolean; active_hint?: boolean; site_alive?: boolean; mx_ok?: boolean;
  checks?: string[]; score?: number;
};

const TARGET = 20;
// Ograniczone do 3 wyszukiwań — każde wyszukiwanie w sieci kosztuje osobno
const AREAS = (area: string) => [area, "Wrocław i okolice", "Oława, Jelcz-Laskowice, Siechnice"];

function hostOf(u?: string) {
  if (!u) return "";
  try { return new URL(u.startsWith("http") ? u : "https://" + u).hostname.replace(/^www\./, ""); } catch { return ""; }
}

async function searchCandidates(kind: string, area: string): Promise<Firm[]> {
  const base = SERVICES[kind]?.query ?? kind;
  const gkey = env("GOOGLE_PLACES_KEY");
  const found = new Map<string, Firm>();
  const add = (f: Firm) => {
    const k = hostOf(f.website) || f.name.toLowerCase().replace(/\W+/g, "");
    const prev = found.get(k);
    if (!prev) found.set(k, f);
    else { prev.email ??= f.email; prev.phone ??= f.phone; prev.address ??= f.address; prev.operational ||= f.operational; }
  };
  if (gkey) {
    await Promise.all(AREAS(area).map(async (where) => {
      const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json", "X-Goog-Api-Key": gkey,
          "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.rating,places.businessStatus",
        },
        body: JSON.stringify({ textQuery: `${base} ${where}`, languageCode: "pl", regionCode: "PL", pageSize: 20 }),
      });
      if (!r.ok) return;
      const d = await r.json();
      for (const p of d.places ?? []) {
        if (p.businessStatus && p.businessStatus !== "OPERATIONAL") continue; // zamknięte na stałe / tymczasowo
        add({ name: p.displayName?.text ?? "?", phone: p.nationalPhoneNumber, website: p.websiteUri, address: p.formattedAddress,
          rating: p.rating, place_id: p.id, operational: p.businessStatus === "OPERATIONAL" });
      }
    }));
  }
  // Wyszukiwanie w sieci (zawsze — uzupełnia Google o firmy z e-mailem w katalogach)
  await Promise.all(AREAS(area).map(async (where) => {
    try {
      const out = await llm([
        {
          role: "system",
          content:
            'Zwracasz wyłącznie JSON: {"firms":[{"name":"","email":"","phone":"","website":"","address":"","active":true,"evidence":""}]}. ' +
            "Tylko realnie istniejące, działające firmy z wyników wyszukiwania (strona firmy, panoramafirm.pl, pkt.pl, aleo.com, Google, Facebook). " +
            "active=false jeśli są oznaki zamknięcia lub likwidacji. evidence: skąd wiesz, że działa (np. aktualna strona, wpis w CEIDG/KRS, opinie z ostatniego roku). " +
            "Priorytet: firmy z adresem e-mail. Nie zmyślaj — puste pole, jeśli nie znalazłeś.",
        },
        { role: "user", content: `Znajdź 15 firm: ${SERVICES[kind]?.label ?? kind} — okolica: ${where}. Podaj e-mail, telefon, stronę i adres każdej.` },
      ], { online: true, json: true });
      for (const f of parseJson<{ firms: (Firm & { active?: boolean })[] }>(out)?.firms ?? []) {
        if (!f.name || f.active === false) continue;
        add({
          ...f, email: validEmail(f.email) ? f.email!.toLowerCase() : undefined, email_source: validEmail(f.email) ? "wyszukiwarka" : undefined,
          active_hint: f.active === true, place_id: "web:" + (hostOf(f.website) || f.name.toLowerCase().replace(/\W+/g, "-").slice(0, 60)),
        });
      }
    } catch { /* jedno wyszukiwanie może się nie udać */ }
  }));
  return [...found.values()];
}

// --- dokładne szukanie kontaktu na stronie firmy ---
const BAD_MAIL = /(\.(png|jpe?g|gif|webp|svg|css|js)$)|(sentry|wixpress|example\.|domain\.|twojadomena|yourdomain|email\.com$|@2x)/i;
function validEmail(e?: string | null): e is string {
  return !!e && /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(e.trim()) && !BAD_MAIL.test(e);
}
function cfDecode(hex: string) {
  const k = parseInt(hex.slice(0, 2), 16);
  let s = "";
  for (let i = 2; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ k);
  return s;
}
function extractEmails(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) out.add(cfDecode(m[1]));
  for (const m of html.matchAll(/email-protection#([0-9a-f]+)/gi)) out.add(cfDecode(m[1]));
  const t = html
    .replace(/&#0*64;|&#x40;|%40/gi, "@").replace(/&#0*46;/g, ".")
    .replace(/\s*[\[\(\{]\s*(at|małpa|malpa)\s*[\]\)\}]\s*/gi, "@").replace(/\s+(at|małpa|malpa)\s+/gi, "@")
    .replace(/\s*[\[\(\{]\s*(dot|kropka)\s*[\]\)\}]\s*/gi, ".");
  for (const m of t.matchAll(/mailto:([^"'?>\s]+)/gi)) { try { out.add(decodeURIComponent(m[1])); } catch { out.add(m[1]); } }
  for (const m of t.matchAll(/"email"\s*:\s*"([^"]+)"/gi)) out.add(m[1]);
  for (const m of t.matchAll(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi)) out.add(m[0]);
  return [...out].map((e) => e.toLowerCase().trim()).filter(validEmail);
}
function extractPhone(html: string): string | undefined {
  const tel = html.match(/href="tel:([+\d\s()-]{9,})"/i)?.[1];
  if (tel) return tel.trim();
  return html.replace(/<[^>]+>/g, " ").match(/(?:\+48[\s-]?)?(?:\d{3}[\s-]?\d{3}[\s-]?\d{3}|\d{2}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2})/)?.[0];
}
async function fetchHtml(url: string): Promise<string> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; WspolnotaFiolkowa/1.0)", "Accept-Language": "pl" } });
    if (!r.ok) return "";
    const ct = r.headers.get("content-type") ?? "";
    if (ct && !/html|text/.test(ct)) return "";
    return (await r.text()).slice(0, 800_000);
  } catch { return ""; }
}
function rankEmails(emails: string[], host: string) {
  const score = (e: string) => (e.endsWith("@" + host) ? 4 : 0) + (/^(biuro|kontakt|info|office|zapytania|oferty)@/.test(e) ? 2 : 0) - (/^(noreply|no-reply|admin|webmaster)@/.test(e) ? 5 : 0);
  return [...new Set(emails)].sort((a, b) => score(b) - score(a));
}
const PARKED = /domena (jest )?na sprzeda|domain (is )?for sale|this domain|parked|strona w budowie|under construction|konto zostało zawieszone|account suspended/i;
async function scrapeContact(site: string): Promise<{ email?: string; phone?: string; alive: boolean }> {
  let base: URL;
  try { base = new URL(site.startsWith("http") ? site : "https://" + site); } catch { return { alive: false }; }
  const host = base.hostname.replace(/^www\./, "");
  const home = await fetchHtml(base.origin + base.pathname);
  const alive = home.length > 500 && !PARKED.test(home.slice(0, 20000));
  if (!alive) return { alive: false };
  let emails = extractEmails(home);
  let phone = extractPhone(home);
  if (!emails.length) {
    const links = new Set<string>();
    for (const m of home.matchAll(/href="([^"#]+)"/gi)) {
      if (!/kontakt|contact|o-nas|about|firma|dane/i.test(m[1])) continue;
      try { const u = new URL(m[1], base); if (u.hostname.replace(/^www\./, "") === host) links.add(u.href); } catch { /* */ }
    }
    for (const p of ["/kontakt", "/kontakt/", "/contact", "/kontakt.html", "/o-nas"]) links.add(base.origin + p);
    for (const url of [...links].slice(0, 6)) {
      const html = await fetchHtml(url);
      if (!html) continue;
      emails = extractEmails(html);
      phone ??= extractPhone(html);
      if (emails.length) break;
    }
  }
  return { email: rankEmails(emails, host)[0], phone, alive };
}
async function searchEmailWeb(f: Firm, area: string): Promise<string | undefined> {
  try {
    const out = await llm([
      { role: "system", content: 'Zwróć tylko JSON {"email": string|null}. Podaj adres e-mail tylko jeśli znalazłeś go w wynikach wyszukiwania dla tej konkretnej firmy. Nie zgaduj.' },
      { role: "user", content: `Adres e-mail firmy „${f.name}”${f.address ? `, ${f.address}` : ""}${f.website ? `, strona ${f.website}` : ""} (okolice: ${area}).` },
    ], { online: true, json: true });
    const e = parseJson<{ email: string | null }>(out)?.email ?? undefined;
    return validEmail(e) ? e.toLowerCase() : undefined;
  } catch { return undefined; }
}
// Czy domena e-maila ma serwer poczty (MX) — inaczej mail na pewno nie dojdzie
const mxCache = new Map<string, boolean>();
async function hasMx(email: string) {
  const d = email.split("@")[1];
  if (mxCache.has(d)) return mxCache.get(d)!;
  let ok = false;
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(d)}&type=MX`, { signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    ok = (j.Answer ?? []).some((a: any) => a.type === 15);
  } catch { ok = true; } // przy błędzie DNS nie odrzucamy
  mxCache.set(d, ok);
  return ok;
}
// Uzupełnia kontakt i weryfikuje: strona działa, firma nie zamknięta, skrzynka istnieje
async function enrich(firms: Firm[], area: string, webLimit = 4) {
  await Promise.all(firms.map(async (f) => {
    if (f.website) {
      const c = await scrapeContact(f.website);
      f.site_alive = c.alive;
      if (!f.email && c.email) { f.email = c.email; f.email_source = "strona www"; }
      f.phone ??= c.phone;
    }
  }));
  const missing = firms.filter((f) => !f.email && (f.site_alive || f.operational || f.active_hint)).slice(0, webLimit);
  await Promise.all(missing.map(async (f) => {
    const e = await searchEmailWeb(f, area);
    if (e) { f.email = e; f.email_source = "wyszukiwarka"; }
  }));
  await Promise.all(firms.filter((f) => f.email).map(async (f) => { f.mx_ok = await hasMx(f.email!); }));
  for (const f of firms) {
    const c: string[] = [];
    if (f.operational) c.push("działa wg Google");
    if (f.site_alive) c.push("strona działa");
    if (f.active_hint) c.push("aktywna wg wyszukiwarki");
    if (f.mx_ok) c.push("skrzynka e-mail istnieje");
    if (f.email && hostOf(f.website) && f.email.endsWith("@" + hostOf(f.website))) c.push("e-mail z domeny firmy");
    f.checks = c;
    f.score = (f.operational ? 2 : 0) + (f.site_alive ? 2 : 0) + (f.active_hint ? 1 : 0) + (c.includes("e-mail z domeny firmy") ? 1 : 0) + (f.email_source === "strona www" ? 1 : 0);
  }
}
const verified = (f: Firm) => !!f.email && f.mx_ok !== false && (f.operational || f.site_alive || f.active_hint);

async function findFirms(kind: string, area: string, limit = TARGET, exclude: { emails?: Set<string>; places?: Set<string> } = {}) {
  const all = (await searchCandidates(kind, area))
    .filter((f) => !exclude.places?.has(f.place_id) && !(f.email && exclude.emails?.has(f.email)))
    .slice(0, 50);
  await enrich(all, area);
  const ok = all.filter(verified).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const seen = new Set<string>(exclude.emails ?? []);
  const unique = ok.filter((f) => !seen.has(f.email!) && seen.add(f.email!));
  const rejected = all.filter((f) => !verified(f)).map((f) => ({
    name: f.name, reason: !f.email ? "brak e-maila" : f.mx_ok === false ? "skrzynka e-mail nie istnieje" : "brak potwierdzenia, że działa",
  }));
  return { firms: unique.slice(0, limit), rejected, candidates: all.length };
}

async function saveFirms(roundId: number, kind: string, firms: Firm[]) {
  for (const f of firms) {
    const { data: firm } = await db.from("firms").upsert({
      name: f.name, phone: f.phone ?? null, email: f.email ?? null, website: f.website ?? null, address: f.address ?? null,
      place_id: f.place_id, rating: f.rating ?? null, services: [kind], verification: (f.checks ?? []).join(" · ") || null,
    }, { onConflict: "place_id" }).select().single();
    if (firm) {
      await db.from("quote_requests").upsert({
        round_id: roundId, firm_id: firm.id, status: "do_wyslania",
        price_note: f.email_source === "wyszukiwarka" ? "E-mail znaleziony w wyszukiwarce" : null,
      }, { onConflict: "round_id,firm_id" });
    }
  }
}

// ---------- Runda wycen ----------
async function startRound(eventId: number) {
  const { data: ev } = await db.from("events").select("*").eq("id", eventId).single();
  if (!ev) throw new Error("Nie ma takiego wydarzenia");
  const s = await settings();
  const service = SERVICES[ev.kind]?.label ?? ev.title;
  const replyDays = Number(s.quotes_reply_days || 10);
  const { data: round, error } = await db.from("quote_rounds").insert({
    event_id: ev.id, service, status: "szukanie", reply_deadline: addDays(today(), replyDays),
  }).select().single();
  if (error) throw error;
  try {
    const { firms, rejected, candidates } = await findFirms(ev.kind, s.quotes_search_area || "Wrocław");
    if (!firms.length) throw new Error(`Nie znaleziono żadnej zweryfikowanej firmy z adresem e-mail (sprawdzono ${candidates}).`);
    await saveFirms(round.id, ev.kind, firms);
    await db.from("quote_rounds").update({ log: `Sprawdzono ${candidates} firm, zweryfikowane z e-mailem: ${firms.length}` }).eq("id", round.id);
    await log("quotes", true, `Runda ${round.id}: sprawdzono ${candidates} firm, ${firms.length} zweryfikowanych z e-mailem (odrzucono ${rejected.length}) — ${service}`,
      { round_id: round.id, firms: firms.map((f) => ({ name: f.name, email: f.email, checks: f.checks, source: f.email_source ?? "wyszukiwanie" })), rejected });
    await sendRound(round.id);
  } catch (e) {
    await db.from("quote_rounds").update({ status: "blad", log: String(e) }).eq("id", round.id);
    await log("quotes", false, `Runda ${round.id}: błąd — ${String(e)}`, { round_id: round.id });
    throw e;
  }
  return round.id;
}

async function sendRound(roundId: number) {
  const s = await settings();
  const { data: round } = await db.from("quote_rounds").select("*, events(starts_on,title)").eq("id", roundId).single();
  const { data: reqs } = await db.from("quote_requests").select("*, firms(*)").eq("round_id", roundId).eq("status", "do_wyslania");
  let sent = 0, failed = 0;
  for (const r of reqs ?? []) {
    const subject = `Prośba o wycenę: ${round.service} – ${s.community_address} [WYC-${r.token}]`;
    const text = [
      "Dzień dobry,",
      "",
      `w imieniu ${s.community_name} (${s.community_address}) prosimy o wycenę usługi: ${round.service}.`,
      "",
      `Zakres: ${s.units_count || 6} lokali w zabudowie wielorodzinnej (3 budynki), instalacje indywidualne w każdym lokalu.`,
      round.events?.starts_on ? `Preferowany termin: okolice ${round.events.starts_on}.` : "",
      `Prosimy o odpowiedź do ${round.reply_deadline} z ceną brutto (za lokal i łącznie), wolnymi terminami i informacją, czy wystawiają Państwo protokół.`,
      "",
      "Prosimy odpowiedzieć na tę wiadomość bez zmiany tematu.",
      "",
      "Z poważaniem,",
      s.community_name,
    ].filter((l) => l !== undefined).join("\n");
    try {
      await sendMail(r.firms.email, subject, text);
      await db.from("quote_requests").update({ status: "wyslane", sent_at: new Date().toISOString() }).eq("id", r.id);
      sent++;
    } catch (e) {
      await db.from("quote_requests").update({ status: "blad", price_note: String(e).slice(0, 300) }).eq("id", r.id);
      failed++;
    }
  }
  await log("email", failed === 0, `Runda ${roundId}: wysłano ${sent} zapytań, błędy: ${failed}`, { round_id: roundId });
  await db.from("quote_rounds").update({
    status: "wyslane",
    log: `${round.log}\nWysłano: ${sent}, błędy: ${failed}`.trim(),
  }).eq("id", roundId);
}

// Dobiera firmy do istniejącej rundy, aż będzie ok. 20 z e-mailem
async function expandRound(roundId: number) {
  const s = await settings();
  const { data: round } = await db.from("quote_rounds").select("*, events(kind)").eq("id", roundId).single();
  const { data: reqs } = await db.from("quote_requests").select("status, firms(email, place_id)").eq("round_id", roundId);
  const emails = new Set<string>((reqs ?? []).map((r: any) => r.firms?.email).filter(Boolean));
  const places = new Set<string>((reqs ?? []).map((r: any) => r.firms?.place_id).filter(Boolean));
  const need = Math.max(0, TARGET - emails.size);
  if (!need) return { added: 0, total: emails.size };
  const { firms, rejected, candidates } = await findFirms(round.events?.kind ?? "przeglad_kominiarski", s.quotes_search_area || "Wrocław", need, { emails, places });
  await saveFirms(roundId, round.events?.kind ?? "przeglad_kominiarski", firms);
  await log("quotes", true, `Runda ${roundId}: dobrano ${firms.length} firm (sprawdzono ${candidates}, odrzucono ${rejected.length})`,
    { round_id: roundId, added: firms.map((f) => ({ name: f.name, email: f.email, checks: f.checks })), rejected });
  return { added: firms.length, total: emails.size + firms.length };
}

// Dla istniejącej rundy: szuka e-maili dokładniej; firmy bez e-maila usuwa z rundy
async function enrichRound(roundId: number) {
  const s = await settings();
  const { data: reqs } = await db.from("quote_requests").select("id, firms(*)").eq("round_id", roundId).eq("status", "brak_emaila");
  const firms: (Firm & { id: number; req: number })[] = (reqs ?? []).map((r: any) => ({ ...r.firms, req: r.id }));
  await enrich(firms, s.quotes_search_area || "Wrocław", 4);
  let found = 0, removed = 0;
  for (const f of firms) {
    if (f.email) {
      await db.from("firms").update({ email: f.email, phone: f.phone ?? null }).eq("id", f.id);
      await db.from("quote_requests").update({ status: "do_wyslania", price_note: f.email_source === "wyszukiwarka" ? "E-mail znaleziony w wyszukiwarce" : null }).eq("id", f.req);
      found++;
    } else {
      await db.from("quote_requests").delete().eq("id", f.req);
      removed++;
    }
  }
  await log("quotes", true, `Runda ${roundId}: dokładne szukanie — znaleziono ${found} e-maili, usunięto ${removed} firm bez e-maila`,
    { round_id: roundId, found: firms.filter((f) => f.email).map((f) => ({ name: f.name, email: f.email, source: f.email_source })), removed: firms.filter((f) => !f.email).map((f) => f.name) });
  return { found, removed };
}

async function closeRound(roundId: number) {
  const { data: reqs } = await db.from("quote_requests").select("*").eq("round_id", roundId);
  const prices = (reqs ?? []).map((r) => r.price_min).filter((p): p is number => p != null).sort((a, b) => a - b);
  let example: number | null = prices.length ? prices[Math.floor(prices.length / 2)] : null;
  if (example == null) {
    // brak odpowiedzi — orientacyjna cena rynkowa z sieci
    const { data: round } = await db.from("quote_rounds").select("service").eq("id", roundId).single();
    const s = await settings();
    try {
      const out = await llm([
        { role: "system", content: 'Zwróć tylko JSON {"price": number|null} — typowa cena brutto PLN za całą usługę.' },
        { role: "user", content: `Usługa: ${round?.service}, ${s.units_count || 6} lokali, okolice Wrocławia, aktualne ceny.` },
      ], { online: true, json: true });
      example = parseJson<{ price: number | null }>(out)?.price ?? null;
    } catch { /* bez przykładu */ }
  }
  await db.from("quote_requests").update({ status: "brak_odpowiedzi", example_price: example })
    .eq("round_id", roundId).in("status", ["wyslane", "brak_emaila"]);
  await db.from("quote_rounds").update({ status: "zebrane" }).eq("id", roundId);
  await log("quotes", true, `Runda ${roundId}: raport gotowy (${prices.length} ofert z ceną)`, { round_id: roundId, example });
  try { await notifyReport(roundId); } catch (e) { await log("email", false, `Raport rundy ${roundId} nie wysłany: ${e}`); }
}

const fmtZl = (n: number | null) => (n == null ? "" : `${Number(n).toFixed(0)} zł`);
const daysTo = (d: string) => Math.round((new Date(d + "T12:00:00Z").getTime() - new Date(today() + "T12:00:00Z").getTime()) / 86400000);
function validity(r: any) {
  if (!r.valid_until) return "";
  const d = daysTo(r.valid_until);
  return d < 0 ? " — OFERTA WYGASŁA" : d === 0 ? " — ważna tylko DZIŚ" : d <= 3 ? ` — ważna jeszcze ${d} dn. (do ${r.valid_until})` : ` — ważna do ${r.valid_until}`;
}
function reportLines(rows: any[]) {
  return rows.map((r, i) =>
    r.price_min != null
      ? `${i + 1}. ${r.name} — ${fmtZl(r.price_min)}${r.price_max && r.price_max !== r.price_min ? "–" + fmtZl(r.price_max) : ""} — tel. ${r.phone ?? "brak"}${validity(r)}${r.price_note ? " — " + r.price_note : ""}`
      : `${i + 1}. ${r.name} — ${r.status === "wyslane" ? "czekamy na odpowiedź" : "do ustalenia indywidualnie"}${r.example_price ? ` (przykładowo ok. ${fmtZl(r.example_price)})` : ""} — tel. ${r.phone ?? "brak"}`
  );
}
async function recipients() {
  const s = await settings();
  const { data: staff } = await db.from("profiles").select("email").in("role", ["admin", "zarzad"]);
  return [s.notify_email, ...(staff ?? []).map((p) => p.email)].filter(Boolean) as string[];
}

async function notifyReport(roundId: number) {
  if (!env("RESEND_API_KEY")) return;
  const { data: round } = await db.from("quote_rounds").select("service").eq("id", roundId).single();
  const { data: rows } = await db.from("quote_report").select("*").eq("round_id", roundId);
  const to = await recipients();
  if (!to.length) return;
  await sendMail(to, `Raport wycen (końcowy): ${round?.service}`,
    `Zestawienie ofert (od najtańszej):\n\n${reportLines(rows ?? []).join("\n")}\n\nPełny raport: ${env("APP_URL")}/#/wyceny`);
  await db.from("quote_rounds").update({ last_digest_at: new Date().toISOString() }).eq("id", roundId);
}

// Codzienny raport zmian: nowe odpowiedzi od ostatniego raportu + oferty, które zaraz wygasną
async function dailyDigest(): Promise<string[]> {
  const out: string[] = [];
  if (!env("RESEND_API_KEY")) return out;
  const since = new Date(Date.now() - 120 * 86400000).toISOString();
  const { data: rounds } = await db.from("quote_rounds").select("*").in("status", ["wyslane", "zebrane"]).gte("created_at", since);
  for (const round of rounds ?? []) {
    const { data: rows } = await db.from("quote_report").select("*").eq("round_id", round.id);
    const all = rows ?? [];
    const last = round.last_digest_at ?? round.created_at;
    const fresh = all.filter((r) => r.reply_at && r.reply_at > last);
    const expiring = all.filter((r) => r.price_min != null && r.valid_until && daysTo(r.valid_until) >= 0 && daysTo(r.valid_until) <= 3);
    if (!fresh.length && !expiring.length) continue;
    const priced = all.filter((r) => r.price_min != null).length;
    const waiting = all.filter((r) => r.status === "wyslane").length;
    const parts = [
      fresh.length ? `NOWE ODPOWIEDZI (${fresh.length}):\n${reportLines(fresh).map((l) => l.replace(/^\d+\. /, "• ")).join("\n")}` : "",
      expiring.length ? `UWAGA — OFERTY WKRÓTCE WYGASAJĄ:\n${expiring.map((r) => `• ${r.name} — ${fmtZl(r.price_min)}${validity(r)} — tel. ${r.phone ?? "brak"}`).join("\n")}` : "",
      `AKTUALNY RANKING (${priced} ofert z ceną, ${waiting} firm jeszcze nie odpowiedziało, odpowiedzi do ${round.reply_deadline}):\n${reportLines(all).join("\n")}`,
      `Pełny raport: ${env("APP_URL")}/#/wyceny`,
    ].filter(Boolean);
    try {
      await sendMail(await recipients(), `Wyceny — raport dzienny: ${fresh.length ? `${fresh.length} nowe odp.` : "oferty wygasają"} (${round.service.split(" (")[0]})`, parts.join("\n\n"));
      await db.from("quote_rounds").update({ last_digest_at: new Date().toISOString() }).eq("id", round.id);
      await log("email", true, `Runda ${round.id}: raport dzienny (nowe odpowiedzi: ${fresh.length}, wygasające: ${expiring.length})`, { round_id: round.id });
      out.push(`Raport dzienny: runda ${round.id}`);
    } catch (e) {
      out.push(`Błąd raportu dziennego: ${e}`);
    }
  }
  return out;
}

// ---------- Codzienny przebieg ----------
async function daily() {
  const t = today();
  const report: string[] = [];

  // 1. wydarzenia cykliczne: utwórz kolejny termin
  const { data: past } = await db.from("events").select("*").neq("recurrence", "none").lt("starts_on", t);
  for (const e of past ?? []) {
    const next = addYears(e.starts_on, e.recurrence === "5y" ? 5 : 1);
    const { count } = await db.from("events").select("id", { count: "exact", head: true })
      .eq("title", e.title).eq("starts_on", next);
    if (!count) {
      await db.from("events").insert({
        title: e.title, description: e.description, starts_on: next, start_time: e.start_time, kind: e.kind,
        recurrence: e.recurrence, auto_quotes: e.auto_quotes, remind_days: e.remind_days,
        created_by: e.created_by, updated_by: e.created_by,
      });
      report.push(`Nowy termin: ${e.title} ${next}`);
    }
  }

  // 2. start rund wycen (remind_days przed terminem)
  const { data: upcoming } = await db.from("events").select("id,starts_on,remind_days,title")
    .eq("auto_quotes", true).gte("starts_on", t);
  for (const e of upcoming ?? []) {
    if (addDays(e.starts_on, -e.remind_days) > t) continue;
    const { count } = await db.from("quote_rounds").select("id", { count: "exact", head: true }).eq("event_id", e.id);
    if (count) continue;
    try { await startRound(e.id); report.push(`Wyceny wystartowały: ${e.title}`); }
    catch (err) { report.push(`Błąd wycen ${e.title}: ${err}`); }
  }

  // 3. zamknij rundy po terminie odpowiedzi
  const { data: due } = await db.from("quote_rounds").select("id").eq("status", "wyslane").lt("reply_deadline", t);
  for (const r of due ?? []) { await closeRound(r.id); report.push(`Raport gotowy: runda ${r.id}`); }

  // 3b. codzienny raport zmian w wycenach
  report.push(...(await dailyDigest()));

  // 4. przypomnienia 7 dni i 1 dzień przed
  if (env("RESEND_API_KEY")) {
    const { data: soon } = await db.from("events").select("*").in("starts_on", [addDays(t, 7), addDays(t, 1)]);
    if (soon?.length) {
      const { data: members } = await db.from("profiles").select("email").in("role", ["admin", "zarzad", "mieszkaniec"]);
      const to = (members ?? []).map((m) => m.email).filter(Boolean) as string[];
      for (const e of soon) {
        if (!to.length) break;
        try {
          await sendMail(to, `Przypomnienie: ${e.title} — ${e.starts_on}${e.start_time ? " " + e.start_time.slice(0, 5) : ""}`,
            `${e.title}\nTermin: ${e.starts_on}${e.start_time ? " " + e.start_time.slice(0, 5) : ""}\n\n${e.description}\n\n${env("APP_URL")}/#/kalendarz`);
          report.push(`Przypomnienie: ${e.title}`);
        } catch (err) { report.push(`Błąd przypomnienia: ${err}`); }
      }
    }
  }
  return report;
}

// ---------- Diagnostyka (tylko admin) ----------
function configStatus() {
  return {
    openrouter: !!env("OPENROUTER_API_KEY"),
    model: env("OPENROUTER_MODEL", "deepseek/deepseek-v4.1-flash-1017"),
    resend: !!env("RESEND_API_KEY"),
    mail_from: env("MAIL_FROM") || null,
    mail_reply_to: env("MAIL_REPLY_TO") || null,
    google_places: !!env("GOOGLE_PLACES_KEY"),
    app_url: env("APP_URL") || null,
  };
}

async function runTests() {
  const out: Record<string, { ok: boolean; message: string }> = {};
  try {
    const r = await llm([{ role: "user", content: "Odpowiedz jednym słowem: OK" }]);
    out.openrouter = { ok: true, message: `Model odpowiada: „${r.trim().slice(0, 40)}”` };
  } catch (e) { out.openrouter = { ok: false, message: String(e).slice(0, 300) }; }
  if (env("RESEND_API_KEY")) {
    try {
      const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}` } });
      const d = await r.json();
      const doms = (d.data ?? []).map((x: any) => `${x.name} (${x.status})`).join(", ");
      out.resend = { ok: r.ok, message: r.ok ? (doms ? `Domeny: ${doms}` : "Klucz działa, brak zweryfikowanej domeny") : JSON.stringify(d).slice(0, 300) };
    } catch (e) { out.resend = { ok: false, message: String(e).slice(0, 300) }; }
  } else out.resend = { ok: false, message: "Brak RESEND_API_KEY" };
  if (!env("MAIL_FROM")) out.mail_from = { ok: false, message: "Brak MAIL_FROM — maile nie wyjdą" };
  if (env("GOOGLE_PLACES_KEY")) {
    try {
      const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": env("GOOGLE_PLACES_KEY"), "X-Goog-FieldMask": "places.id" },
        body: JSON.stringify({ textQuery: "kominiarz Wrocław", pageSize: 1 }),
      });
      out.google_places = { ok: r.ok, message: r.ok ? "Wyszukiwanie działa" : (await r.text()).slice(0, 300) };
    } catch (e) { out.google_places = { ok: false, message: String(e).slice(0, 300) }; }
  } else out.google_places = { ok: true, message: "Nieustawiony — firmy będą szukane przez OpenRouter (web)" };
  await log("test", Object.values(out).every((x) => x.ok), "Test połączeń", out);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const who = await authorize(req);
  if (!who) return json({ error: "Brak uprawnień" }, 401);
  const body = await req.json().catch(() => ({}));
  const adminOnly = ["status", "test"].includes(body.action) || (body.action === "daily" && who.who !== "cron");
  if (adminOnly && who.who !== "admin") return json({ error: "Tylko administrator" }, 403);
  try {
    switch (body.action ?? "daily") {
      case "daily": {
        const report = await daily();
        await log("daily", !report.some((r) => r.startsWith("Błąd")), report.length ? report.join("\n") : "Przebieg bez zadań",
          { report, trigger: who.who }, who.uid);
        return json({ ok: true, report });
      }
      case "status": return json({ ok: true, config: configStatus() });
      case "test": return json({ ok: true, tests: await runTests() });
      case "start": return json({ ok: true, round_id: await startRound(Number(body.event_id)) });
      case "send": await sendRound(Number(body.round_id)); return json({ ok: true });
      case "close": await closeRound(Number(body.round_id)); return json({ ok: true });
      case "enrich": return json({ ok: true, ...(await enrichRound(Number(body.round_id))) });
      case "expand": return json({ ok: true, ...(await expandRound(Number(body.round_id))) });
      case "parse": {
        const { data: r } = await db.from("quote_requests").select("*, quote_rounds(service)").eq("id", body.request_id).single();
        if (!r) return json({ error: "Brak zapytania" }, 404);
        const s = await settings();
        const p = await parseQuote(String(body.text ?? ""), r.quote_rounds.service, Number(s.units_count || 6));
        await db.from("quote_requests").update({
          reply_text: body.text, price_min: p.price_min, price_max: p.price_max, price_note: p.note,
          valid_until: p.valid_until, status: "odpowiedz", reply_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        }).eq("id", r.id);
        return json({ ok: true, parsed: p });
      }
      default: return json({ error: "Nieznana akcja" }, 400);
    }
  } catch (e) {
    await log(body.action ?? "daily", false, String(e), null, who.uid);
    return json({ error: String(e) }, 500);
  }
});
