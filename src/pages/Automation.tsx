import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { Icon } from "../lib/icons";
import { callFn, fmtDateTime, supabase } from "../lib/supabase";

function friendlyTest(m: string) {
  const gone = m.match(/([\w./-]+) is no longer available/);
  if (gone) return `Model ${gone[1]} został wycofany z OpenRoutera — ustaw OPENROUTER_MODEL na inny.`;
  const dom = m.match(/The ([\w.-]+) domain is not verified/);
  if (dom) return `Domena ${dom[1]} nie jest zweryfikowana w Resend.`;
  if (/401|Unauthorized|invalid.*key/i.test(m)) return "Nieprawidłowy klucz API.";
  if (/402|credits|insufficient/i.test(m)) return "Brak środków na koncie OpenRouter.";
  return m;
}

const KIND: Record<string, string> = {
  daily: "Codzienny przebieg", quotes: "Wyceny", email: "E-mail", inbound: "Odpowiedź firmy", test: "Test połączeń", assistant: "Asystent AI",
  start: "Wyceny", send: "E-mail", close: "Wyceny", parse: "Odczyt ceny",
};
const CONFIG: { key: string; label: string; hint: string; required: boolean }[] = [
  { key: "openrouter", label: "OpenRouter (AI)", hint: "OPENROUTER_API_KEY — odczyt cen, wyszukiwanie firm, asystent", required: true },
  { key: "resend", label: "Resend (e-mail)", hint: "RESEND_API_KEY — wysyłka zapytań, raportów, przypomnień", required: true },
  { key: "mail_from", label: "Nadawca maili", hint: "MAIL_FROM, np. Wspólnota Fiołkowa <wyceny@domena.pl>", required: true },
  { key: "mail_reply_to", label: "Adres na odpowiedzi firm", hint: "MAIL_REPLY_TO — skrzynka przekierowana do webhooka", required: false },
  { key: "google_places", label: "Google Places", hint: "GOOGLE_PLACES_KEY — dokładniejsze wyszukiwanie firm (opcjonalne)", required: false },
  { key: "app_url", label: "Adres aplikacji", hint: "APP_URL — linki w mailach", required: false },
];

export default function Automation() {
  const { name } = useAuth();
  const [config, setConfig] = useState<Record<string, any> | null>(null);
  const [cron, setCron] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [tests, setTests] = useState<Record<string, { ok: boolean; message: string }> | null>(null);
  const [webhook, setWebhook] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [testMode, setTestMode] = useState<{ on: boolean; email: string } | null>(null);

  const load = async () => {
    setErr("");
    const [c, cr, l, w] = await Promise.allSettled([
      callFn("quotes-run", { action: "status" }),
      supabase.rpc("automation_cron_status"),
      supabase.from("automation_log").select("*").order("created_at", { ascending: false }).limit(100),
      supabase.rpc("inbound_webhook_url"),
    ]);
    if (c.status === "fulfilled") setConfig(c.value.config); else setErr(String(c.reason?.message ?? c.reason));
    if (cr.status === "fulfilled") setCron(cr.value.data);
    if (l.status === "fulfilled") setLogs(l.value.data ?? []);
    if (w.status === "fulfilled") setWebhook(w.value.data ?? "");
    const { data: st } = await supabase.from("settings").select("key,value").in("key", ["test_mode", "test_email"]);
    const m = Object.fromEntries((st ?? []).map((r) => [r.key, r.value]));
    setTestMode({ on: m.test_mode !== "0", email: m.test_email ?? "" });
  };
  const saveTest = async (on: boolean, email: string) => {
    if (!on && !confirm("Wyłączyć tryb testowy? Od teraz maile będą wychodzić do prawdziwych firm i mieszkańców.")) return;
    await supabase.from("settings").upsert([{ key: "test_mode", value: on ? "1" : "0" }, { key: "test_email", value: email }]);
    setTestMode({ on, email });
  };
  useEffect(() => { load(); }, []);

  const act = async (label: string, body: Record<string, unknown>) => {
    setBusy(label);
    try {
      const r = await callFn("quotes-run", body);
      if (r.tests) setTests(r.tests);
    } catch (e: any) { setErr(e.message); }
    setBusy(""); load();
  };

  const lastDaily = logs.find((l) => l.kind === "daily");
  const lastRun = cron?.runs?.[0];
  const job = cron?.jobs?.[0];
  const missing = config ? CONFIG.filter((c) => c.required && !config[c.key]) : [];
  const shown = logs.filter((l) => !filter || l.kind === filter || KIND[l.kind] === KIND[filter]);

  return (
    <div className="page">
      <div className="row between wrap">
        <h1>Automatyzacja</h1>
        <div className="row wrap">
          <button className="btn sm" disabled={!!busy} onClick={load}><Icon.refresh size={15} /> Odśwież</button>
          <button className="btn sm" disabled={!!busy} onClick={() => act("test", { action: "test" })}><Icon.pulse size={15} /> {busy === "test" ? "Testuję…" : "Testuj połączenia"}</button>
          <button className="btn primary sm" disabled={!!busy} onClick={() => act("daily", { action: "daily" })}><Icon.auto size={15} /> {busy === "daily" ? "Uruchamiam…" : "Uruchom przebieg teraz"}</button>
        </div>
      </div>
      <p className="muted lead">Widoczne tylko dla administratora. Tu sprawdzisz, czy automat działa, co zrobił i czy wszystkie klucze są podłączone.</p>
      {err && <p className="notice error">{err}</p>}

      {testMode && (
        <div className={"card testmode " + (testMode.on ? "on" : "off")}>
          <div className="row between wrap">
            <div className="row">
              <span className={"dot " + (testMode.on ? "warn" : "ok")} />
              <div>
                <b>{testMode.on ? "Tryb testowy włączony" : "Tryb normalny — maile wychodzą do adresatów"}</b>
                <div className="muted small">
                  {testMode.on
                    ? `Każdy mail (do firm, raporty, przypomnienia) trafia tylko do ${testMode.email || "Ciebie (e-mail administratora)"}, z dopiskiem [TEST].`
                    : "Zapytania trafiają do prawdziwych firm, przypomnienia do mieszkańców."}
                </div>
              </div>
            </div>
            <button className={"btn sm " + (testMode.on ? "" : "primary")} onClick={() => saveTest(!testMode.on, testMode.email)}>
              {testMode.on ? "Wyłącz tryb testowy" : "Włącz tryb testowy"}
            </button>
          </div>
          {testMode.on && (
            <label style={{ marginTop: ".7rem" }}>Adres na maile testowe (puste = Twój e-mail)
              <input type="email" defaultValue={testMode.email} onBlur={(e) => e.target.value !== testMode.email && saveTest(true, e.target.value)} />
            </label>
          )}
        </div>
      )}

      <div className="grid3">
        <div className={"card stat status " + (missing.length ? "warn" : config ? "ok" : "")}>
          <small>Połączenia</small>
          <b>{!config ? "…" : missing.length ? `Brakuje ${missing.length}` : "Podłączone"}</b>
        </div>
        <div className={"card stat status " + (job?.active ? "ok" : "warn")}>
          <small>Harmonogram</small>
          <b>{job ? (job.active ? "Codziennie 7:15" : "Wyłączony") : "…"}</b>
          {job && <small>cron: {job.schedule} (UTC)</small>}
        </div>
        <div className={"card stat status " + (lastDaily ? (lastDaily.ok ? "ok" : "bad") : "")}>
          <small>Ostatni przebieg</small>
          <b>{lastDaily ? fmtDateTime(lastDaily.created_at) : "jeszcze nie było"}</b>
          {lastRun && <small>harmonogram: {lastRun.status === "succeeded" ? "uruchomiony" : lastRun.status}, {fmtDateTime(lastRun.start_time)}</small>}
        </div>
      </div>

      <div className="grid">
        <section className="card">
          <h2>Klucze i usługi</h2>
          {CONFIG.map((c) => {
            const v = config?.[c.key];
            const t = tests?.[c.key];
            const ok = t ? t.ok : !!v;
            return (
              <div key={c.key} className="item cfg">
                <span className={"dot " + (config ? (ok ? "ok" : c.required ? "bad" : "idle") : "idle")} />
                <div className="grow">
                  <b>{c.label}</b> {typeof v === "string" && <span className="muted small">{v}</span>}
                  <div className="muted small clamp-3" title={t?.message ?? ""}>{t ? friendlyTest(t.message) : c.hint}</div>
                </div>
              </div>
            );
          })}
          <p className="muted small">Klucze dodajesz w Supabase → Edge Functions → Secrets. Po dodaniu kliknij „Testuj połączenia”.</p>
        </section>

        <section className="card">
          <h2>Odpowiedzi od firm</h2>
          <p className="muted small">Przekieruj skrzynkę z MAIL_REPLY_TO na ten adres (np. Cloudflare Email Routing + worker z repozytorium). Nie udostępniaj go — zawiera klucz.</p>
          <div className="copyrow webhook">
            <small>Webhook</small>
            <span className="mono small break">{webhook ? webhook.replace(/secret=.+$/, "secret=••••••••") : "…"}</span>
            <button className="icon-btn" aria-label="Kopiuj" onClick={() => navigator.clipboard?.writeText(webhook)}><Icon.copy size={16} /></button>
          </div>
          <h3 style={{ marginTop: "1rem" }}>Ostatnie wywołania harmonogramu</h3>
          {(cron?.runs ?? []).slice(0, 5).map((r: any, i: number) => (
            <div key={i} className="row between item small">
              <span className="row"><span className={"dot " + (r.status === "succeeded" ? "ok" : "bad")} /> {fmtDateTime(r.start_time)}</span>
              <span className="muted">{r.status === "succeeded" ? "OK" : r.message}</span>
            </div>
          ))}
          {cron && !cron.runs?.length && <p className="muted small">Harmonogram jeszcze się nie uruchomił — pierwszy przebieg jutro o 7:15.</p>}
        </section>
      </div>

      <section className="card">
        <div className="row between wrap">
          <h2>Dziennik działań</h2>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Wszystko</option>
            {["daily", "quotes", "email", "inbound", "assistant", "test"].map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
          </select>
        </div>
        {shown.length === 0 && <p className="muted">Brak wpisów. Pierwsze pojawią się po teście połączeń albo pierwszym przebiegu.</p>}
        {shown.map((l) => (
          <div key={l.id} className="item log">
            <button className="log-head" onClick={() => setOpen(open === l.id ? null : l.id)}>
              <span className={"dot " + (l.ok ? "ok" : "bad")} />
              <span className="tag">{KIND[l.kind] ?? l.kind}</span>
              <span className="grow left clamp-2" title={l.message}>{l.message}</span>
              <small className="muted nowrap">{fmtDateTime(l.created_at)}{l.user_id ? ` · ${name(l.user_id)}` : ""}</small>
            </button>
            {open === l.id && l.details && <pre className="details">{JSON.stringify(l.details, null, 2)}</pre>}
          </div>
        ))}
      </section>
    </div>
  );
}
