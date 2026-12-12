import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { callFn, fmtDate, fmtDateTime, fmtMoney, supabase, todayISO } from "../lib/supabase";
import { KIND_LABEL } from "./Calendar";

const RSTATUS: Record<string, string> = { szukanie: "Szukanie firm…", wyslane: "Czekamy na odpowiedzi", zebrane: "Raport gotowy", zamkniete: "Zamknięta", blad: "Błąd" };
const QSTATUS: Record<string, string> = { do_wyslania: "Do wysłania", wyslane: "Wysłano", odpowiedz: "Odpowiedź", brak_odpowiedzi: "Brak odpowiedzi", brak_emaila: "Brak e-maila", blad: "Błąd wysyłki" };

// Zamienia techniczne błędy (np. z Resend) na krótką informację po polsku
export function friendlyNote(note?: string | null): string | null {
  if (!note) return null;
  const dom = note.match(/The ([\w.-]+) domain is not verified/);
  if (dom) return `Domena nadawcy ${dom[1]} nie jest zweryfikowana w Resend.`;
  if (/Resend\s*4\d\d/.test(note)) return "Nie udało się wysłać maila (Resend).";
  if (/^Error:/.test(note)) return "Błąd: " + note.replace(/^Error:\s*/, "").slice(0, 140);
  return note;
}

// Rozbija pole telefonu („+48 795 825 444 (mobile), +48 … (biuro)”) na osobne numery
export function Phones({ value }: { value?: string | null }) {
  if (!value) return <>—</>;
  const parts = value.split(/[,;/]|\s+lub\s+/).map((p) => p.trim()).filter(Boolean).slice(0, 2);
  return (
    <span className="phones">
      {parts.map((p, i) => {
        const digits = p.replace(/[^\d+]/g, "");
        const label = p.match(/\(([^)]+)\)/)?.[1];
        const num = p.replace(/\([^)]*\)/g, "").trim();
        return (
          <span key={i} className="phone">
            {digits.length >= 9 ? <a href={`tel:${digits}`}>{num}</a> : num}
            {label && <small className="muted"> {label}</small>}
          </span>
        );
      })}
    </span>
  );
}

// Dokładnie ta sama treść, którą automat wysyła do firm (supabase/functions/quotes-run → sendRound)
function MailPreview({ round, settings }: { round: any; settings: Record<string, string> }) {
  const text = [
    "Dzień dobry,",
    "",
    `w imieniu ${settings.community_name} (${settings.community_address}) prosimy o wycenę usługi: ${round.service}.`,
    "",
    `Zakres: ${settings.units_count || 6} lokali w zabudowie wielorodzinnej (3 budynki), instalacje indywidualne w każdym lokalu.`,
    round.events?.starts_on ? `Preferowany termin: okolice ${round.events.starts_on}.` : "",
    `Prosimy o odpowiedź do ${round.reply_deadline} z ceną brutto (za lokal i łącznie), wolnymi terminami i informacją, czy wystawiają Państwo protokół.`,
    "",
    "Prosimy odpowiedzieć na tę wiadomość bez zmiany tematu.",
    "",
    "Z poważaniem,",
    settings.community_name,
  ].join("\n");
  return (
    <details className="mail-preview noprint">
      <summary>Podgląd maila wysyłanego do firm</summary>
      <div className="mail">
        <div className="mail-head">
          <div><small>Temat</small><b>Prośba o wycenę: {round.service} – {settings.community_address} [WYC-xxxxxxxx]</b></div>
          <div><small>Do</small>adres e-mail firmy (w trybie testowym: Ty, z dopiskiem [TEST])</div>
        </div>
        <pre className="mail-body">{text}</pre>
      </div>
    </details>
  );
}

function Validity({ until }: { until?: string | null }) {
  if (!until) return null;
  const d = Math.round((new Date(until + "T12:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
  const cls = d < 0 ? "expired" : d <= 3 ? "soon" : "ok";
  const label = d < 0 ? "Oferta wygasła" : d === 0 ? "Ważna tylko dziś" : d <= 3 ? `Ważna jeszcze ${d} dn.` : `Ważna do ${fmtDate(until)}`;
  return <span className={"validity " + cls} title={`Oferta ważna do ${fmtDate(until)}`}>{label}</span>;
}

// Podgląd maila z raportem — ten sam układ, który wysyła automat (quotes-run → dailyDigest / notifyReport)
function ReportPreview({ round, rows }: { round: any; rows: any[] }) {
  const [kind, setKind] = useState<"daily" | "final">("daily");
  const today = new Date().toISOString().slice(0, 10);
  const days = (d: string) => Math.round((new Date(d + "T12:00:00Z").getTime() - new Date(today + "T12:00:00Z").getTime()) / 86400000);
  const zl = (n: number | null) => (n == null ? "" : `${Number(n).toFixed(0)} zł`);
  const validity = (r: any) => {
    if (!r.valid_until) return "";
    const d = days(r.valid_until);
    return d < 0 ? " — OFERTA WYGASŁA" : d === 0 ? " — ważna tylko DZIŚ" : d <= 3 ? ` — ważna jeszcze ${d} dn. (do ${r.valid_until})` : ` — ważna do ${r.valid_until}`;
  };
  const sorted = [...rows].sort((a, b) => (a.price_min == null ? 1 : 0) - (b.price_min == null ? 1 : 0) || (a.price_min ?? 0) - (b.price_min ?? 0));
  const lines = (list: any[]) => list.map((r, i) =>
    r.price_min != null
      ? `${i + 1}. ${r.name} — ${zl(r.price_min)}${r.price_max && r.price_max !== r.price_min ? "–" + zl(r.price_max) : ""} — tel. ${r.phone ?? "brak"}${validity(r)}${r.price_note ? " — " + r.price_note : ""}`
      : `${i + 1}. ${r.name} — ${r.status === "wyslane" ? "czekamy na odpowiedź" : "do ustalenia indywidualnie"}${r.example_price ? ` (przykładowo ok. ${zl(r.example_price)})` : ""} — tel. ${r.phone ?? "brak"}`);
  const last = round.last_digest_at ?? round.created_at;
  const fresh = sorted.filter((r) => r.reply_at && r.reply_at > last);
  const expiring = sorted.filter((r) => r.price_min != null && r.valid_until && days(r.valid_until) >= 0 && days(r.valid_until) <= 3);
  const priced = sorted.filter((r) => r.price_min != null).length;
  const waiting = sorted.filter((r) => r.status === "wyslane").length;
  const url = `${location.origin}${location.pathname}#/wyceny`;
  const service = round.service as string;

  let subject = "", body = "", note = "";
  if (kind === "daily") {
    subject = `Wyceny — raport dzienny: ${fresh.length ? `${fresh.length} nowe odp.` : "oferty wygasają"} (${service.split(" (")[0]})`;
    body = [
      fresh.length ? `NOWE ODPOWIEDZI (${fresh.length}):\n${lines(fresh).map((l) => l.replace(/^\d+\. /, "• ")).join("\n")}` : "",
      expiring.length ? `UWAGA — OFERTY WKRÓTCE WYGASAJĄ:\n${expiring.map((r) => `• ${r.name} — ${zl(r.price_min)}${validity(r)} — tel. ${r.phone ?? "brak"}`).join("\n")}` : "",
      `AKTUALNY RANKING (${priced} ofert z ceną, ${waiting} firm jeszcze nie odpowiedziało, odpowiedzi do ${round.reply_deadline}):\n${lines(sorted).join("\n")}`,
      `Pełny raport: ${url}`,
    ].filter(Boolean).join("\n\n");
    note = !fresh.length && !expiring.length
      ? "Jutro rano ten mail NIE wyjdzie — od ostatniego raportu nie ma nowych odpowiedzi ani wygasających ofert. Poniżej wygląd, gdyby były."
      : `Jutro o 7:15 ten mail wyjdzie (nowe odpowiedzi: ${fresh.length}, wygasające oferty: ${expiring.length}).`;
  } else {
    subject = `Raport wycen (końcowy): ${service}`;
    body = `Zestawienie ofert (od najtańszej):\n\n${lines(sorted).join("\n")}\n\nPełny raport: ${url}`;
    note = `Wychodzi raz, po terminie odpowiedzi (${fmtDate(round.reply_deadline)}) albo po kliknięciu „Zamknij i zrób raport”.`;
  }
  return (
    <details className="mail-preview noprint">
      <summary>Podgląd raportu mailem (dla Ciebie i zarządu)</summary>
      <div className="chips" style={{ marginTop: ".6rem" }}>
        <button className={"chip" + (kind === "daily" ? " on" : "")} onClick={() => setKind("daily")}>Raport dzienny</button>
        <button className={"chip" + (kind === "final" ? " on" : "")} onClick={() => setKind("final")}>Raport końcowy</button>
      </div>
      <p className="muted small">{note}</p>
      <div className="mail">
        <div className="mail-head">
          <div><small>Temat</small><b>{subject}</b></div>
          <div><small>Do</small>administrator, zarząd i dodatkowy adres z ustawień (w trybie testowym: tylko Ty, z [TEST])</div>
        </div>
        <pre className="mail-body">{body}</pre>
      </div>
    </details>
  );
}

export default function Quotes() {
  const { isStaff } = useAuth();
  const [rounds, setRounds] = useState<any[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [busy, setBusy] = useState("");

  const load = async () => {
    const { data } = await supabase.from("quote_rounds").select("*, events(title,starts_on,kind)").order("created_at", { ascending: false });
    setRounds(data ?? []);
    if (!sel && data?.length) setSel(data[0].id);
    const { data: ev } = await supabase.from("events").select("*").in("kind", ["przeglad_kominiarski", "przeglad_gazowy"]).gte("starts_on", todayISO()).order("starts_on");
    setEvents(ev ?? []);
  };
  useEffect(() => { load(); }, []);

  const run = async (label: string, body: any) => {
    setBusy(label);
    try {
      const r = await callFn("quotes-run", body);
      if (r?.round_id) setSel(r.round_id);
      if (body.action === "expand") alert(`Dobrano ${r.added} sprawdzonych firm. Razem w rundzie: ${r.total}.${r.added ? " Kliknij „Wyślij oczekujące”, aby wysłać do nich zapytania." : ""}`);
      if (body.action === "enrich") alert(`Znaleziono e-maile: ${r.found}. Usunięto firm bez e-maila: ${r.removed}.${r.found ? " Kliknij „Wyślij oczekujące”, aby wysłać do nich zapytania." : ""}`);
    } catch (e: any) { alert("Błąd: " + e.message); }
    setBusy(""); load();
  };

  const round = rounds.find((r) => r.id === sel);
  return (
    <div className="page">
      <h1>Wyceny przeglądów</h1>
      <p className="muted lead">Około miesiąc przed przeglądem automat sprawdza do 50 firm z okolicy, weryfikuje czy działają, wybiera ok. 20 z działającym adresem e-mail, wysyła im prośbę o wycenę, a z odpowiedzi tworzy listę od najtańszej.
        Włączasz go w kalendarzu przy wydarzeniu przeglądu.</p>

      {isStaff && events.length > 0 && (
        <div className="card">
          <h3>Uruchom teraz</h3>
          <div className="row wrap">
            {events.map((e) => (
              <button key={e.id} className="btn sm" disabled={!!busy} onClick={() => confirm(`Wyszukać firmy i wysłać zapytania dla „${e.title}” (${fmtDate(e.starts_on)})?`) && run("start", { action: "start", event_id: e.id })}>
                <Icon.auto size={15} /> {e.title}, {fmtDate(e.starts_on)}
              </button>
            ))}
          </div>
          {busy && <p className="notice">Pracuję… wyszukiwanie firm i wysyłka może potrwać do 2 minut.</p>}
        </div>
      )}

      {rounds.length === 0 ? <p className="muted">Nie było jeszcze żadnej rundy wycen.</p> : (
        <div className="chips">
          {rounds.map((r) => (
            <button key={r.id} className={"chip" + (r.id === sel ? " on" : "")} onClick={() => setSel(r.id)}>
              {KIND_LABEL[r.events?.kind] ?? r.service} · {fmtDate(r.created_at)}
            </button>
          ))}
        </div>
      )}

      {round && <Report round={round} busy={busy} run={run} />}
    </div>
  );
}

function Report({ round, busy, run }: { round: any; busy: string; run: (l: string, b: any) => Promise<void> }) {
  const { isStaff } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [paste, setPaste] = useState<{ id: number; text: string } | null>(null);
  const [manual, setManual] = useState<{ id: number; price_min: string; price_max: string; price_note: string; valid_until: string } | null>(null);
  const [addFirm, setAddFirm] = useState<any | null>(null);

  const [settings, setSettings] = useState<Record<string, string>>({});
  const load = async () => {
    const { data } = await supabase.from("quote_report").select("*").eq("round_id", round.id);
    setRows(data ?? []);
    const { data: st } = await supabase.from("settings").select("key,value");
    setSettings(Object.fromEntries((st ?? []).map((x) => [x.key, x.value])));
  };
  useEffect(() => { load(); }, [round.id, round.status, busy]);

  const priced = rows.filter((r) => r.price_min != null).sort((a, b) => a.price_min - b.price_min);
  const rest = rows.filter((r) => r.price_min == null);
  const example = rest.find((r) => r.example_price)?.example_price ?? (priced.length ? priced[Math.floor(priced.length / 2)].price_min : null);
  const sendErrors = rows.filter((r) => r.status === "blad");
  const domainIssue = sendErrors.map((r) => r.price_note?.match(/The ([\w.-]+) domain is not verified/)?.[1]).find(Boolean);
  const retry = async () => {
    await supabase.from("quote_requests").update({ status: "do_wyslania", price_note: null }).eq("round_id", round.id).eq("status", "blad");
    await run("send", { action: "send", round_id: round.id });
  };
  const range = (r: any) => (r.price_max && r.price_max !== r.price_min ? `${fmtMoney(r.price_min)} – ${fmtMoney(r.price_max)}` : fmtMoney(r.price_min));

  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from("quote_requests").update({
      price_min: manual!.price_min || null, price_max: manual!.price_max || manual!.price_min || null,
      price_note: manual!.price_note, valid_until: manual!.valid_until || null, status: "odpowiedz",
      reply_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("id", manual!.id);
    setManual(null); load();
  };
  const doParse = async (e: React.FormEvent) => {
    e.preventDefault();
    await run("parse", { action: "parse", request_id: paste!.id, text: paste!.text });
    setPaste(null); load();
  };
  const saveFirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data: firm, error } = await supabase.from("firms").insert({ name: addFirm.name, phone: addFirm.phone || null, email: addFirm.email || null }).select().single();
    if (error) return alert(error.message);
    await supabase.from("quote_requests").insert({ round_id: round.id, firm_id: firm.id, status: addFirm.email ? "do_wyslania" : "brak_emaila" });
    setAddFirm(null); load();
  };

  return (
    <div className="card report">
      <div className="row between wrap">
        <div>
          <h2>{round.events?.title ?? round.service}</h2>
          <p className="muted small meta">{rows.filter((r) => r.email).length} firm z e-mailem · {round.service} · termin przeglądu {fmtDate(round.events?.starts_on)} · odpowiedzi do {fmtDate(round.reply_deadline)} · <b>{RSTATUS[round.status]}</b></p>
        </div>
        <div className="row wrap noprint">
          <button className="btn sm" onClick={() => window.print()}><Icon.print size={15} /> Drukuj / PDF</button>
          {isStaff && <>
            <button className="btn sm" onClick={() => setAddFirm({ name: "", phone: "", email: "" })}><Icon.plus size={15} /> Firma</button>
            {rows.filter((r) => r.email).length < 20 && <button className="btn sm" disabled={!!busy}
              onClick={() => confirm(`W rundzie jest ${rows.filter((r) => r.email).length} firm z e-mailem. Dobrać sprawdzone firmy do 20? Trwa to do 2 minut.`) && run("expand", { action: "expand", round_id: round.id })}>
              <Icon.plus size={15} /> {busy === "expand" ? "Szukam firm…" : "Dobierz firmy (do 20)"}</button>}
            {rows.some((r) => r.status === "brak_emaila") && <button className="btn sm" disabled={!!busy}
              onClick={() => confirm("Poszukać dokładniej e-maili firm bez adresu? Firmy, dla których nie znajdę e-maila, zostaną usunięte z tej rundy.") && run("enrich", { action: "enrich", round_id: round.id })}>
              <Icon.auto size={15} /> {busy === "enrich" ? "Szukam…" : "Szukaj e-maili dokładniej"}</button>}
            {sendErrors.length > 0 && <button className="btn sm" disabled={!!busy} onClick={retry}><Icon.refresh size={15} /> Ponów nieudane</button>}
            {rows.some((r) => r.status === "do_wyslania") && <button className="btn sm" disabled={!!busy} onClick={() => run("send", { action: "send", round_id: round.id })}><Icon.send size={15} /> Wyślij oczekujące</button>}
            {round.status === "wyslane" && <button className="btn sm" disabled={!!busy} onClick={() => confirm("Zamknąć zbieranie i zrobić raport teraz?") && run("close", { action: "close", round_id: round.id })}>Zamknij i zrób raport</button>}
          </>}
        </div>
      </div>
      {round.status === "blad" && <p className="notice error pre">{round.log}</p>}

      {addFirm && (
        <form className="form box noprint" onSubmit={saveFirm}>
          <div className="row wrap">
            <input placeholder="Nazwa firmy" required value={addFirm.name} onChange={(e) => setAddFirm({ ...addFirm, name: e.target.value })} />
            <input placeholder="Telefon" value={addFirm.phone} onChange={(e) => setAddFirm({ ...addFirm, phone: e.target.value })} />
            <input placeholder="E-mail" type="email" value={addFirm.email} onChange={(e) => setAddFirm({ ...addFirm, email: e.target.value })} />
            <button className="btn primary sm">Dodaj</button><button type="button" className="btn sm" onClick={() => setAddFirm(null)}>Anuluj</button>
          </div>
        </form>
      )}

      {(() => {
        const soon = priced.filter((r) => r.valid_until && r.valid_until >= new Date().toISOString().slice(0, 10) &&
          (new Date(r.valid_until + "T12:00:00").getTime() - Date.now()) / 86400000 <= 3);
        return soon.length > 0 && (
          <div className="notice warn noprint">
            <b>Oferty wkrótce wygasają:</b> {soon.map((r) => `${r.name} (${fmtMoney(r.price_min)}, do ${fmtDate(r.valid_until)})`).join("; ")}. Decyzję trzeba podjąć przed tym terminem.
          </div>
        );
      })()}
      {sendErrors.length > 0 && (
        <div className="notice error noprint">
          <b>{sendErrors.length} {sendErrors.length === 1 ? "mail nie wyszedł" : "maili nie wyszło"}.</b>{" "}
          {domainIssue ? <>Domena nadawcy <b>{domainIssue}</b> nie jest zweryfikowana w Resend. Zmień w Supabase → Secrets wartość <b>MAIL_FROM</b> na adres z zweryfikowanej domeny albo zweryfikuj tę domenę w Resend, potem kliknij „Ponów nieudane”.</>
            : "Szczegóły w zakładce Automatyzacja → Dziennik działań."}
        </div>
      )}

      <MailPreview round={round} settings={settings} />
      <ReportPreview round={round} rows={rows} />

      <div className="table-wrap">
      <table className="table report-table">
        <colgroup>
          <col className="c-num" /><col className="c-firm" /><col className="c-phone" /><col className="c-price" /><col className="c-note" />{isStaff && <col className="c-act noprint" />}
        </colgroup>
        <thead><tr><th>#</th><th>Firma</th><th>Telefon</th><th>Cena (całość, brutto)</th><th>Uwagi</th>{isStaff && <th className="noprint" />}</tr></thead>
        <tbody>
          {priced.map((r, i) => (
            <tr key={r.request_id} className={(i === 0 ? "best " : "") + (r.valid_until && r.valid_until < new Date().toISOString().slice(0, 10) ? "expired-row" : "")}>
              <td>{i + 1}</td>
              <td><b className="clamp-2" title={r.name}>{r.name}</b>{r.rating && <small className="rating"><Icon.star size={12} /> {r.rating}</small>}{r.address && <small className="muted clamp-2" title={r.address}>{r.address}</small>}{r.verification && <small className="verified clamp-2" title={r.verification}><Icon.check size={12} /> {r.verification}</small>}</td>
              <td><Phones value={r.phone} /></td>
              <td><b>{range(r)}</b></td>
              <td className="small">
                <Validity until={r.valid_until} />
                <span className="clamp-3" title={r.price_note ?? ""}>{friendlyNote(r.price_note)}</span>
                {r.reply_at && <small className="muted block">odpowiedź {fmtDateTime(r.reply_at)}</small>}
              </td>
              {isStaff && <td className="noprint"><div className="row-actions">
                <button className="link small" onClick={() => setManual({ id: r.request_id, price_min: r.price_min ?? "", price_max: r.price_max ?? "", price_note: r.price_note ?? "", valid_until: r.valid_until ?? "" })}><Icon.edit size={14} /> Popraw</button>
              </div></td>}
            </tr>
          ))}
          {rest.length > 0 && <tr className="sep"><td colSpan={isStaff ? 6 : 5}>Do ustalenia indywidualnie {example && <>— przykładowa cena rynkowa ok. <b>{fmtMoney(example)}</b></>}</td></tr>}
          {rest.map((r, i) => (
            <tr key={r.request_id} className="muted-row">
              <td>{priced.length + i + 1}</td>
              <td>
                <b className="clamp-2" title={r.name}>{r.name}</b>
                {r.address && <small className="muted clamp-2" title={r.address}>{r.address}</small>}
                {r.verification && <small className="verified clamp-2" title={r.verification}><Icon.check size={12} /> {r.verification}</small>}
                {r.website && <a href={r.website} target="_blank" rel="noreferrer" className="small">strona www</a>}
              </td>
              <td><Phones value={r.phone} /></td>
              <td>do ustalenia{example ? <small className="muted block">np. ~{fmtMoney(example)}</small> : ""}</td>
              <td className="small">
                <span className={"tag " + (r.status === "blad" ? "fail" : "")}>{QSTATUS[r.status]}</span>
                {r.sent_at && <small className="muted block">{fmtDateTime(r.sent_at)}</small>}
                {r.price_note && <span className="clamp-3" title={r.price_note}>{friendlyNote(r.price_note)}</span>}
              </td>
              {isStaff && <td className="noprint"><div className="row-actions">
                <button className="link small" onClick={() => setPaste({ id: r.request_id, text: "" })}><Icon.comment size={14} /> Wklej odpowiedź</button>
                <button className="link small" onClick={() => setManual({ id: r.request_id, price_min: "", price_max: "", price_note: "", valid_until: "" })}><Icon.edit size={14} /> Wpisz cenę</button>
              </div></td>}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={isStaff ? 6 : 5} className="muted">Brak firm w tej rundzie.</td></tr>}
        </tbody>
      </table>
      </div>

      {paste && (
        <form className="form box noprint" onSubmit={doParse}>
          <label>Wklej treść odpowiedzi firmy (mail, SMS, notatka z rozmowy) — AI odczyta cenę
            <textarea rows={5} required value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} /></label>
          <div className="row"><button type="button" className="btn" onClick={() => setPaste(null)}>Anuluj</button><button className="btn primary" disabled={!!busy}>{busy ? "Analizuję…" : "Odczytaj cenę"}</button></div>
        </form>
      )}
      {manual && (
        <form className="form box noprint" onSubmit={saveManual}>
          <div className="row wrap">
            <label>Cena od (zł)<input type="number" step="0.01" required value={manual.price_min} onChange={(e) => setManual({ ...manual, price_min: e.target.value })} /></label>
            <label>Cena do (zł)<input type="number" step="0.01" value={manual.price_max} onChange={(e) => setManual({ ...manual, price_max: e.target.value })} /></label>
            <label>Oferta ważna do<input type="date" value={manual.valid_until} onChange={(e) => setManual({ ...manual, valid_until: e.target.value })} /></label>
          </div>
          <input placeholder="Uwagi (termin, co obejmuje)" value={manual.price_note} onChange={(e) => setManual({ ...manual, price_note: e.target.value })} />
          <div className="row"><button type="button" className="btn" onClick={() => setManual(null)}>Anuluj</button><button className="btn primary">Zapisz</button></div>
        </form>
      )}
    </div>
  );
}
