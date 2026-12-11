import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useAuth } from "../lib/auth";
import { fmtDate, fmtMoney, supabase, todayISO, UNITS, uploadFile, signedUrl } from "../lib/supabase";

const METHOD: Record<string, string> = { przelew: "Przelew", blik: "BLIK na telefon", gotowka: "Gotówka" };
const PSTATUS: Record<string, string> = { zgloszona: "Do potwierdzenia", potwierdzona: "Potwierdzona", odrzucona: "Odrzucona" };

const fmtAccount = (a: string) => a.replace(/\D/g, "").replace(/^(\d{2})(\d{4})(\d{4})(\d{4})(\d{4})(\d{4})(\d{4})$/, "$1 $2 $3 $4 $5 $6 $7");
const clean = (s: string, n: number) => s.normalize("NFC").replace(/\|/g, " ").slice(0, n);
// Standard ZBP „kod QR do przelewu” — rozpoznawany przez aplikacje polskich banków
const qrPayload = (c: any, amount?: number | null) =>
  `|PL|${c.account_number.replace(/\D/g, "")}|${amount ? String(Math.round(amount * 100)).padStart(6, "0") : "000000"}|${clean(c.recipient_name, 20)}|${clean(c.transfer_title, 32)}|||`;

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="icon-btn" aria-label="Kopiuj" title="Kopiuj"
      onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}>
      {done ? <Icon.check size={16} /> : <Icon.copy size={16} />}
    </button>
  );
}

export default function Fund() {
  const { me, isStaff, name } = useAuth();
  const [camps, setCamps] = useState<any[]>([]);
  const [pays, setPays] = useState<any[]>([]);
  const [exps, setExps] = useState<any[]>([]);
  const [newCamp, setNewCamp] = useState<any | null>(null);
  const [newExp, setNewExp] = useState<any | null>(null);

  const load = async () => {
    const [c, p, x] = await Promise.all([
      supabase.from("fund_campaigns").select("*").order("active", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("payments").select("*").order("paid_on", { ascending: false }),
      supabase.from("expenses").select("*").order("spent_on", { ascending: false }),
    ]);
    setCamps(c.data ?? []); setPays(p.data ?? []); setExps(x.data ?? []);
  };
  useEffect(() => { load(); const h = () => load(); window.addEventListener("fiolkowa:changed", h); return () => window.removeEventListener("fiolkowa:changed", h); }, []);

  const confirmed = pays.filter((p) => p.status === "potwierdzona");
  const income = confirmed.reduce((s, p) => s + Number(p.amount), 0);
  const spent = exps.reduce((s, p) => s + Number(p.amount), 0);

  const setStatus = async (id: number, status: string) => {
    await supabase.from("payments").update({ status, confirmed_by: me!.id }).eq("id", id); load();
  };
  const saveCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    const { id, ...row } = newCamp;
    const payload = { ...row, account_number: row.account_number.replace(/\D/g, ""), target_amount: row.target_amount || null, per_unit_amount: row.per_unit_amount || null, deadline: row.deadline || null, blik_phone: row.blik_phone || null };
    const { error } = id ? await supabase.from("fund_campaigns").update(payload).eq("id", id) : await supabase.from("fund_campaigns").insert(payload);
    if (error) return alert(error.message);
    setNewCamp(null); load();
  };
  const saveExp = async (e: React.FormEvent) => {
    e.preventDefault();
    const doc_path = newExp.file ? await uploadFile(newExp.file, "expenses") : null;
    const { file, ...row } = newExp;
    const { error } = await supabase.from("expenses").insert({ ...row, doc_path, campaign_id: row.campaign_id || null });
    if (error) return alert(error.message);
    setNewExp(null); load();
  };

  return (
    <div className="page">
      <div className="row between wrap">
        <h1>Fundusz remontowy</h1>
        {isStaff && <div className="row">
          <button className="btn" onClick={() => setNewExp({ title: "", amount: "", spent_on: todayISO(), campaign_id: "", file: null })}><Icon.plus size={16} /> Wydatek</button>
          <button className="btn primary" onClick={() => setNewCamp({ title: "", description: "", target_amount: "", per_unit_amount: "", recipient_name: camps[0]?.recipient_name ?? "", account_number: camps[0]?.account_number ?? "", transfer_title: "", blik_phone: camps[0]?.blik_phone ?? "", deadline: "" })}><Icon.plus size={18} /> Zbiórka</button>
        </div>}
      </div>

      <div className="grid3">
        <div className="card stat"><small>Saldo</small><b>{fmtMoney(income - spent)}</b></div>
        <div className="card stat"><small>Wpływy (potwierdzone)</small><b>{fmtMoney(income)}</b></div>
        <div className="card stat"><small>Wydatki</small><b>{fmtMoney(spent)}</b></div>
      </div>

      {newCamp && (
        <form className="card form" onSubmit={saveCamp}>
          <h3>{newCamp.id ? "Edytuj zbiórkę" : "Nowa zbiórka"}</h3>
          <input placeholder="Nazwa, np. „Fundusz remontowy 2027” albo „Malowanie klatek”" required value={newCamp.title} onChange={(e) => setNewCamp({ ...newCamp, title: e.target.value })} />
          <textarea placeholder="Opis / cel" rows={2} value={newCamp.description} onChange={(e) => setNewCamp({ ...newCamp, description: e.target.value })} />
          <div className="row wrap">
            <label>Cel (zł)<input type="number" step="0.01" value={newCamp.target_amount ?? ""} onChange={(e) => setNewCamp({ ...newCamp, target_amount: e.target.value })} /></label>
            <label>Kwota na lokal (zł)<input type="number" step="0.01" value={newCamp.per_unit_amount ?? ""} onChange={(e) => setNewCamp({ ...newCamp, per_unit_amount: e.target.value })} /></label>
            <label>Termin<input type="date" value={newCamp.deadline ?? ""} onChange={(e) => setNewCamp({ ...newCamp, deadline: e.target.value })} /></label>
          </div>
          <label>Odbiorca przelewu<input required value={newCamp.recipient_name} onChange={(e) => setNewCamp({ ...newCamp, recipient_name: e.target.value })} placeholder="Wspólnota Mieszkaniowa Fiołkowa 3" /></label>
          <label>Numer konta (26 cyfr)<input required pattern="[\d\s]{26,32}" value={newCamp.account_number} onChange={(e) => setNewCamp({ ...newCamp, account_number: e.target.value })} /></label>
          <label>Tytuł przelewu<input required value={newCamp.transfer_title} onChange={(e) => setNewCamp({ ...newCamp, transfer_title: e.target.value })} placeholder="Fundusz remontowy – lokal …" /></label>
          <label>Telefon do przelewu BLIK (opcjonalnie)<input type="tel" value={newCamp.blik_phone ?? ""} onChange={(e) => setNewCamp({ ...newCamp, blik_phone: e.target.value })} /></label>
          <div className="row"><button type="button" className="btn" onClick={() => setNewCamp(null)}>Anuluj</button><button className="btn primary">Zapisz</button></div>
        </form>
      )}

      {newExp && (
        <form className="card form" onSubmit={saveExp}>
          <h3>Nowy wydatek</h3>
          <input placeholder="Za co" required value={newExp.title} onChange={(e) => setNewExp({ ...newExp, title: e.target.value })} />
          <div className="row wrap">
            <label>Kwota (zł)<input type="number" step="0.01" required value={newExp.amount} onChange={(e) => setNewExp({ ...newExp, amount: e.target.value })} /></label>
            <label>Data<input type="date" value={newExp.spent_on} onChange={(e) => setNewExp({ ...newExp, spent_on: e.target.value })} /></label>
            <label>Zbiórka<select value={newExp.campaign_id} onChange={(e) => setNewExp({ ...newExp, campaign_id: e.target.value })}>
              <option value="">—</option>{camps.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
          </div>
          <label>Faktura / paragon<input type="file" accept="image/*,application/pdf" onChange={(e) => setNewExp({ ...newExp, file: e.target.files?.[0] ?? null })} /></label>
          <div className="row"><button type="button" className="btn" onClick={() => setNewExp(null)}>Anuluj</button><button className="btn primary">Zapisz</button></div>
        </form>
      )}

      {camps.length === 0 && <p className="muted">Brak zbiórek.{isStaff && " Dodaj pierwszą przyciskiem „+ Zbiórka”."}</p>}
      {camps.map((c) => (
        <Campaign key={c.id} c={c} pays={pays.filter((p) => p.campaign_id === c.id)} onChange={load} onEdit={() => setNewCamp(c)} />
      ))}

      {isStaff && pays.some((p) => p.status === "zgloszona") && (
        <div className="card highlight">
          <h3>Wpłaty do potwierdzenia</h3>
          {pays.filter((p) => p.status === "zgloszona").map((p) => (
            <div key={p.id} className="row between wrap item">
              <div><b>{fmtMoney(p.amount)}</b> · {name(p.user_id)}{p.unit && !name(p.user_id).includes(p.unit) ? ` · lokal ${p.unit}` : ""} · {METHOD[p.method]} · {fmtDate(p.paid_on)} {p.note && <i>„{p.note}”</i>}</div>
              <div className="row">
                <button className="btn primary sm" onClick={() => setStatus(p.id, "potwierdzona")}>Potwierdź</button>
                <button className="btn sm" onClick={() => setStatus(p.id, "odrzucona")}>Odrzuć</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>Wydatki</h3>
        {exps.length === 0 && <p className="muted">Brak wydatków.</p>}
        {exps.map((x) => (
          <div key={x.id} className="row between item">
            <div>{x.title} <small className="muted">· {fmtDate(x.spent_on)}</small>
              {x.doc_path && <button className="link small" onClick={async () => window.open(await signedUrl(x.doc_path))}><Icon.clip size={14} /> faktura</button>}</div>
            <b>−{fmtMoney(x.amount)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function Campaign({ c, pays, onChange, onEdit }: { c: any; pays: any[]; onChange: () => void; onEdit: () => void }) {
  const { me, isStaff } = useAuth();
  const [qr, setQr] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ amount: c.per_unit_amount ?? "", method: "przelew", paid_on: todayISO(), note: "", unit: me?.unit ?? "" });
  const sum = pays.filter((p) => p.status === "potwierdzona").reduce((s, p) => s + Number(p.amount), 0);
  const pct = c.target_amount ? Math.min(100, (sum / c.target_amount) * 100) : null;
  const title = c.transfer_title + (me?.unit && !c.transfer_title.includes(me.unit) ? ` ${me.unit}` : "");

  useEffect(() => {
    if (c.account_number) QRCode.toDataURL(qrPayload({ ...c, transfer_title: title }, c.per_unit_amount), { margin: 1, width: 220 }).then(setQr);
  }, [c.id]);

  const report = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("payments").insert({ ...form, unit: form.unit || null, campaign_id: c.id, user_id: me!.id, status: "zgloszona" });
    if (error) return alert(error.message);
    setOpen(false); onChange();
  };
  const toggleActive = async () => { await supabase.from("fund_campaigns").update({ active: !c.active }).eq("id", c.id); onChange(); };

  return (
    <div className={"card" + (c.active ? "" : " dim")}>
      <div className="row between wrap">
        <h2>{c.title} {!c.active && <span className="tag">zakończona</span>}</h2>
        {isStaff && <div className="row"><button className="link small" onClick={onEdit}>edytuj</button><button className="link small" onClick={toggleActive}>{c.active ? "zakończ" : "wznów"}</button></div>}
      </div>
      {c.description && <p className="pre">{c.description}</p>}
      <p>Zebrano <b>{fmtMoney(sum)}</b>{c.target_amount && <> z {fmtMoney(c.target_amount)}</>}{c.deadline && <span className="muted"> · do {fmtDate(c.deadline)}</span>}</p>
      {pct != null && <div className="progress"><div style={{ width: pct + "%" }} /></div>}

      {c.per_unit_amount && (
        <div className="units">
          {UNITS.map((u) => {
            const paid = pays.filter((p) => p.unit === u && p.status === "potwierdzona").reduce((s, p) => s + Number(p.amount), 0);
            const pending = pays.some((p) => p.unit === u && p.status === "zgloszona");
            return <span key={u} className={"unit " + (paid >= c.per_unit_amount ? "ok" : pending ? "pending" : "")}>{u}<small>{paid >= c.per_unit_amount ? "opłacone" : pending ? "w weryfikacji" : fmtMoney(c.per_unit_amount - paid)}</small></span>;
          })}
        </div>
      )}

      {c.active && (
        <div className="pay">
          {qr && <img src={qr} alt="Kod QR do przelewu" className="qr" />}
          <div className="pay-data">
            <p className="muted small">Zeskanuj kod w aplikacji banku (opcja „Skanuj QR” / „Płatność QR”) albo skopiuj dane:</p>
            <div className="copyrow"><small>Odbiorca</small><span>{c.recipient_name}</span><CopyBtn text={c.recipient_name} /></div>
            <div className="copyrow"><small>Konto</small><span className="mono">{fmtAccount(c.account_number)}</span><CopyBtn text={c.account_number} /></div>
            <div className="copyrow"><small>Tytuł</small><span>{title}</span><CopyBtn text={title} /></div>
            {c.per_unit_amount && <div className="copyrow"><small>Kwota</small><span>{fmtMoney(c.per_unit_amount)}</span><CopyBtn text={String(c.per_unit_amount).replace(".", ",")} /></div>}
            {c.blik_phone && <div className="copyrow"><small>BLIK na telefon</small><span className="mono">{c.blik_phone}</span><CopyBtn text={c.blik_phone} /></div>}
            <button className="btn primary" onClick={() => setOpen(!open)}><Icon.check size={18} /> Zapłaciłem(-am)</button>
          </div>
        </div>
      )}
      {open && (
        <form className="form box" onSubmit={report}>
          <div className="row wrap">
            <label>Kwota<input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
            <label>Sposób<select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              {Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Data<input type="date" value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} /></label>
            <label>Lokal<select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
              <option value="">—</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
          </div>
          <input placeholder="Uwagi (opcjonalnie)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button className="btn primary">Zgłoś wpłatę</button>
          <p className="muted small">Zarząd potwierdzi wpłatę po zobaczeniu jej na koncie.</p>
        </form>
      )}

      {pays.length > 0 && (
        <details>
          <summary className="small">Historia wpłat ({pays.length})</summary>
          <div className="table-wrap"><table className="table">
            <tbody>
              {pays.map((p) => (
                <tr key={p.id}><td>{fmtDate(p.paid_on)}</td><td>{p.unit}</td><td>{fmtMoney(p.amount)}</td><td>{METHOD[p.method]}</td><td><span className={"tag s-" + p.status}>{PSTATUS[p.status]}</span></td></tr>
              ))}
            </tbody>
          </table></div>
        </details>
      )}
    </div>
  );
}
