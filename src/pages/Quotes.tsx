import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { callFn, fmtDate, fmtDateTime, fmtMoney, supabase, todayISO } from "../lib/supabase";
import { KIND_LABEL } from "./Calendar";

const RSTATUS: Record<string, string> = { szukanie: "Szukanie firm…", wyslane: "Czekamy na odpowiedzi", zebrane: "Raport gotowy", zamkniete: "Zamknięta", blad: "Błąd" };
const QSTATUS: Record<string, string> = { do_wyslania: "Do wysłania", wyslane: "Wysłano", odpowiedz: "Odpowiedź", brak_odpowiedzi: "Brak odpowiedzi", brak_emaila: "Brak e-maila", blad: "Błąd wysyłki" };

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
    const { data: ev } = await supabase.from("events").select("*").in("kind", ["przeglad_kominiarski", "przeglad_gazowy", "przeglad_elektryczny", "przeglad_budowlany"]).gte("starts_on", todayISO()).order("starts_on");
    setEvents(ev ?? []);
  };
  useEffect(() => { load(); }, []);

  const run = async (label: string, body: any) => {
    setBusy(label);
    try {
      const r = await callFn("quotes-run", body);
      if (r?.round_id) setSel(r.round_id);
    } catch (e: any) { alert("Błąd: " + e.message); }
    setBusy(""); load();
  };

  const round = rounds.find((r) => r.id === sel);
  return (
    <div className="page">
      <h1>Wyceny przeglądów</h1>
      <p className="muted lead">Około miesiąc przed przeglądem automat szuka ok. 10 firm z okolicy, wysyła im prośbę o wycenę, a z odpowiedzi tworzy listę od najtańszej.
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
  const [manual, setManual] = useState<{ id: number; price_min: string; price_max: string; price_note: string } | null>(null);
  const [addFirm, setAddFirm] = useState<any | null>(null);

  const load = async () => {
    const { data } = await supabase.from("quote_report").select("*").eq("round_id", round.id);
    setRows(data ?? []);
  };
  useEffect(() => { load(); }, [round.id, round.status, busy]);

  const priced = rows.filter((r) => r.price_min != null).sort((a, b) => a.price_min - b.price_min);
  const rest = rows.filter((r) => r.price_min == null);
  const example = rest.find((r) => r.example_price)?.example_price ?? (priced.length ? priced[Math.floor(priced.length / 2)].price_min : null);
  const range = (r: any) => (r.price_max && r.price_max !== r.price_min ? `${fmtMoney(r.price_min)} – ${fmtMoney(r.price_max)}` : fmtMoney(r.price_min));

  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from("quote_requests").update({
      price_min: manual!.price_min || null, price_max: manual!.price_max || manual!.price_min || null,
      price_note: manual!.price_note, status: "odpowiedz", updated_at: new Date().toISOString(),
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
          <p className="muted small">{round.service} · termin przeglądu {fmtDate(round.events?.starts_on)} · odpowiedzi do {fmtDate(round.reply_deadline)} · <b>{RSTATUS[round.status]}</b></p>
        </div>
        <div className="row wrap noprint">
          <button className="btn sm" onClick={() => window.print()}><Icon.print size={15} /> Drukuj / PDF</button>
          {isStaff && <>
            <button className="btn sm" onClick={() => setAddFirm({ name: "", phone: "", email: "" })}><Icon.plus size={15} /> Firma</button>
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

      <table className="table">
        <thead><tr><th>#</th><th>Firma</th><th>Telefon</th><th>Cena (całość, brutto)</th><th>Uwagi</th>{isStaff && <th className="noprint" />}</tr></thead>
        <tbody>
          {priced.map((r, i) => (
            <tr key={r.request_id} className={i === 0 ? "best" : ""}>
              <td>{i + 1}</td>
              <td><b>{r.name}</b>{r.rating && <small className="rating"><Icon.star size={12} /> {r.rating}</small>}<br /><small className="muted">{r.address}</small></td>
              <td>{r.phone ? <a href={`tel:${r.phone.replace(/\s/g, "")}`}>{r.phone}</a> : "—"}</td>
              <td><b>{range(r)}</b></td>
              <td className="small">{r.price_note}</td>
              {isStaff && <td className="noprint"><button className="link small" onClick={() => setManual({ id: r.request_id, price_min: r.price_min ?? "", price_max: r.price_max ?? "", price_note: r.price_note ?? "" })}>popraw</button></td>}
            </tr>
          ))}
          {rest.length > 0 && <tr className="sep"><td colSpan={6}>Do ustalenia indywidualnie {example && <>— przykładowa cena rynkowa ok. <b>{fmtMoney(example)}</b></>}</td></tr>}
          {rest.map((r, i) => (
            <tr key={r.request_id} className="muted-row">
              <td>{priced.length + i + 1}</td>
              <td><b>{r.name}</b><br /><small className="muted">{r.address}</small>{r.website && <><br /><a href={r.website} target="_blank" className="small">strona www</a></>}</td>
              <td>{r.phone ? <a href={`tel:${r.phone.replace(/\s/g, "")}`}>{r.phone}</a> : "—"}</td>
              <td>do ustalenia{example ? <small className="muted"><br />np. ~{fmtMoney(example)}</small> : ""}</td>
              <td className="small"><span className="tag">{QSTATUS[r.status]}</span>{r.sent_at && <small className="muted"> {fmtDateTime(r.sent_at)}</small>}{r.price_note && <div>{r.price_note}</div>}</td>
              {isStaff && <td className="noprint">
                <button className="link small" onClick={() => setPaste({ id: r.request_id, text: "" })}>wklej odpowiedź</button><br />
                <button className="link small" onClick={() => setManual({ id: r.request_id, price_min: "", price_max: "", price_note: "" })}>wpisz cenę</button>
              </td>}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">Brak firm w tej rundzie.</td></tr>}
        </tbody>
      </table>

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
          </div>
          <input placeholder="Uwagi (termin, co obejmuje)" value={manual.price_note} onChange={(e) => setManual({ ...manual, price_note: e.target.value })} />
          <div className="row"><button type="button" className="btn" onClick={() => setManual(null)}>Anuluj</button><button className="btn primary">Zapisz</button></div>
        </form>
      )}
    </div>
  );
}
