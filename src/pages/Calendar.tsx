import { Icon } from "../lib/icons";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../lib/auth";
import { fmtDate, fmtDateTime, supabase, todayISO } from "../lib/supabase";

export const KIND_LABEL: Record<string, string> = {
  przeglad_kominiarski: "Przegląd kominiarski",
  przeglad_gazowy: "Przegląd gazowy",
  przeglad_budowlany: "Przegląd budowlany",
  przeglad_elektryczny: "Przegląd elektryczny",
  zebranie: "Zebranie",
  dyzur: "Dyżur",
  smieci: "Śmieci",
  inne: "Inne",
};
const REC: Record<string, string> = { none: "Jednorazowo", yearly: "Co roku", "5y": "Co 5 lat" };
const QUOTABLE = ["przeglad_kominiarski", "przeglad_gazowy", "przeglad_elektryczny", "przeglad_budowlany"];
const AUTO_QUOTES = ["przeglad_kominiarski", "przeglad_gazowy"];

type Ev = {
  id?: number; title: string; description: string; starts_on: string; start_time: string | null;
  kind: string; recurrence: string; auto_quotes: boolean; remind_days: number; updated_by?: string; updated_at?: string;
};
const empty = (d = todayISO()): Ev => ({ title: "", description: "", starts_on: d, start_time: null, kind: "inne", recurrence: "none", auto_quotes: false, remind_days: 30 });

const PRESETS: Ev[] = [
  { ...empty(), title: "Przegląd kominiarski", kind: "przeglad_kominiarski", recurrence: "yearly", auto_quotes: true },
  { ...empty(), title: "Przegląd instalacji gazowej", kind: "przeglad_gazowy", recurrence: "yearly", auto_quotes: true },
  { ...empty(), title: "Roczny przegląd budowlany", kind: "przeglad_budowlany", recurrence: "yearly", auto_quotes: false },
  { ...empty(), title: "Przegląd elektryczny i odgromowy (5-letni)", kind: "przeglad_elektryczny", recurrence: "5y", auto_quotes: false },
];

export default function Calendar() {
  const { me, name, isStaff } = useAuth();
  const [events, setEvents] = useState<Ev[]>([]);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [edit, setEdit] = useState<Ev | null>(null);
  const [view, setView] = useState<"month" | "list">(() => (window.innerWidth < 700 ? "list" : "month"));

  const load = async () => {
    const { data } = await supabase.from("events").select("*").order("starts_on");
    setEvents((data ?? []) as Ev[]);
  };
  useEffect(() => { load(); const h = () => load(); window.addEventListener("fiolkowa:changed", h); return () => window.removeEventListener("fiolkowa:changed", h); }, []);

  const days = useMemo(() => {
    const start = new Date(month);
    const offset = (start.getDay() + 6) % 7; // poniedziałek
    start.setDate(start.getDate() - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i);
      return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    });
  }, [month]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const { id, updated_at, ...row } = edit;
    const payload = { ...row, start_time: row.start_time || null, updated_by: me!.id, updated_at: new Date().toISOString() };
    const { error } = id ? await supabase.from("events").update(payload).eq("id", id) : await supabase.from("events").insert(payload);
    if (error) return alert(error.message);
    setEdit(null); load();
  };
  const remove = async () => {
    if (!edit?.id || !confirm("Usunąć wydarzenie?")) return;
    await supabase.from("events").delete().eq("id", edit.id);
    setEdit(null); load();
  };

  const exportIcs = () => {
    const esc = (s: string) => s.replace(/[\\,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Wspolnota Fiolkowa//PL", "CALSCALE:GREGORIAN"];
    for (const e of events) {
      const d = e.starts_on.replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:fiolkowa-${e.id}@wspolnota`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`);
      if (e.start_time) lines.push(`DTSTART:${d}T${e.start_time.replace(/:/g, "").slice(0, 4)}00`);
      else lines.push(`DTSTART;VALUE=DATE:${d}`);
      lines.push(`SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description || "")}`);
      if (e.recurrence === "yearly") lines.push("RRULE:FREQ=YEARLY");
      if (e.recurrence === "5y") lines.push("RRULE:FREQ=YEARLY;INTERVAL=5");
      lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
    a.download = "wspolnota-fiolkowa.ics"; a.click();
  };

  const today = todayISO();
  const upcoming = events.filter((e) => e.starts_on >= today);

  return (
    <div className="page">
      <div className="row between wrap">
        <h1>Kalendarz</h1>
        <div className="row wrap">
          <div className="chips">
            <button className={"chip" + (view === "month" ? " on" : "")} onClick={() => setView("month")}>Miesiąc</button>
            <button className={"chip" + (view === "list" ? " on" : "")} onClick={() => setView("list")}>Lista</button>
          </div>
          <button className="btn sm" onClick={exportIcs} title="Pobierz plik do Google lub Apple Calendar"><Icon.download size={16} /> Eksport</button>
          <button className="btn primary" onClick={() => setEdit(empty())}><Icon.plus size={18} /> Dodaj</button>
        </div>
      </div>

      {view === "month" ? (
        <div className="card">
          <div className="row between">
            <button className="btn sm icon" aria-label="Poprzedni miesiąc" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Icon.chevronLeft size={18} /></button>
            <h2 className="cap">{month.toLocaleDateString("pl-PL", { month: "long", year: "numeric" })}</h2>
            <button className="btn sm icon" aria-label="Następny miesiąc" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Icon.chevronRight size={18} /></button>
          </div>
          <div className="cal">
            {["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"].map((d) => <div key={d} className="cal-h">{d}</div>)}
            {days.map((d) => (
              <div key={d} className={"cal-d" + (d.slice(5, 7) !== String(month.getMonth() + 1).padStart(2, "0") ? " out" : "") + (d === today ? " today" : "")}
                onClick={() => setEdit(empty(d))}>
                <span className="num">{Number(d.slice(8))}</span>
                {events.filter((e) => e.starts_on === d).map((e) => (
                  <button key={e.id} className={"ev k-" + e.kind} onClick={(x) => { x.stopPropagation(); setEdit(e); }}>{e.title}</button>
                ))}
              </div>
            ))}
          </div>
          <p className="muted small">Kliknij dzień, aby dodać wydarzenie. Każdy mieszkaniec może edytować kalendarz.</p>
        </div>
      ) : (
        <div className="card">
          {upcoming.length === 0 && <p className="muted">Brak nadchodzących wydarzeń.</p>}
          {upcoming.map((e) => (
            <button key={e.id} className="item block left" onClick={() => setEdit(e)}>
              <b>{fmtDate(e.starts_on)}</b>{e.start_time && ` ${e.start_time.slice(0, 5)}`} — {e.title}
              <div className="row wrap"><span className={"tag k-" + e.kind}>{KIND_LABEL[e.kind]}</span>
                {e.recurrence !== "none" && <span className="tag">{REC[e.recurrence]}</span>}
                {e.auto_quotes && <span className="tag accent"><Icon.auto size={13} /> auto-wyceny</span>}</div>
            </button>
          ))}
        </div>
      )}

      {events.filter((e) => QUOTABLE.includes(e.kind) && e.starts_on >= today).length < 2 && (
        <div className="card">
          <h3>Szybkie dodanie obowiązkowych przeglądów</h3>
          <div className="row wrap">
            {PRESETS.map((p) => <button key={p.kind} className="btn sm" onClick={() => setEdit({ ...p })}><Icon.plus size={15} /> {p.title}</button>)}
          </div>
        </div>
      )}

      {edit && (
        <div className="modal" onClick={() => setEdit(null)}>
          <form className="card form modal-body" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>{edit.id ? "Edytuj wydarzenie" : "Nowe wydarzenie"}</h2>
            <input placeholder="Tytuł" required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <div className="row wrap">
              <label>Data<input type="date" required value={edit.starts_on} onChange={(e) => setEdit({ ...edit, starts_on: e.target.value })} /></label>
              <label>Godzina<input type="time" value={edit.start_time?.slice(0, 5) ?? ""} onChange={(e) => setEdit({ ...edit, start_time: e.target.value || null })} /></label>
            </div>
            <div className="row wrap">
              <label>Rodzaj<select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Powtarzanie<select value={edit.recurrence} onChange={(e) => setEdit({ ...edit, recurrence: e.target.value })}>
                {Object.entries(REC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            </div>
            <textarea placeholder="Opis (opcjonalnie)" rows={2} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            {AUTO_QUOTES.includes(edit.kind) && (
              <div className="box">
                {isStaff ? (
                  <>
                    <label className="check"><input type="checkbox" checked={edit.auto_quotes} onChange={(e) => setEdit({ ...edit, auto_quotes: e.target.checked })} />
                      <Icon.auto size={18} className="accent-ico" /> Automatycznie zbierz wyceny od firm z okolicy</label>
                    {edit.auto_quotes && (
                      <label>Ile dni wcześniej<input type="number" min={7} max={120} value={edit.remind_days} onChange={(e) => setEdit({ ...edit, remind_days: Number(e.target.value) })} /></label>
                    )}
                  </>
                ) : (
                  <p className="muted small" style={{ margin: 0 }}>
                    {edit.auto_quotes ? "Automatyczne wyceny są włączone przez zarząd." : "Automatyczne wyceny może włączyć zarząd."}
                  </p>
                )}
              </div>
            )}
            {edit.id && edit.updated_by && <p className="muted small">Ostatnia zmiana: {name(edit.updated_by)}{edit.updated_at && `, ${fmtDateTime(edit.updated_at)}`}</p>}
            <div className="row between">
              {edit.id ? <button type="button" className="btn danger sm" onClick={remove}>Usuń</button> : <span />}
              <div className="row"><button type="button" className="btn" onClick={() => setEdit(null)}>Anuluj</button><button className="btn primary">Zapisz</button></div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
