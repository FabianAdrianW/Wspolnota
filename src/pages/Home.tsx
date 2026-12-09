import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { fmtDate, fmtDateTime, fmtMoney, supabase, todayISO } from "../lib/supabase";
import { KIND_LABEL } from "./Calendar";

export default function Home() {
  const { isStaff, name, me } = useAuth();
  const [ann, setAnn] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [balance, setBalance] = useState<{ in: number; out: number } | null>(null);
  const [polls, setPolls] = useState<any[]>([]);
  const [form, setForm] = useState({ title: "", body: "", pinned: false });
  const [showForm, setShowForm] = useState(false);

  const load = async () => {
    const [a, e, i, p, x, pl] = await Promise.all([
      supabase.from("announcements").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(10),
      supabase.from("events").select("*").gte("starts_on", todayISO()).order("starts_on").limit(5),
      supabase.from("issues").select("*, issue_supports(user_id)").in("status", ["nowa", "w_toku"]).order("priority").limit(5),
      supabase.from("payments").select("amount").eq("status", "potwierdzona"),
      supabase.from("expenses").select("amount"),
      supabase.from("polls").select("*, poll_votes(user_id)").or(`closes_at.is.null,closes_at.gt.${new Date().toISOString()}`),
    ]);
    setAnn(a.data ?? []); setEvents(e.data ?? []); setIssues(i.data ?? []);
    setBalance({ in: (p.data ?? []).reduce((s, r) => s + Number(r.amount), 0), out: (x.data ?? []).reduce((s, r) => s + Number(r.amount), 0) });
    setPolls((pl.data ?? []).filter((q) => !q.poll_votes.some((v: any) => v.user_id === me?.id)));
  };
  useEffect(() => { load(); const h = () => load(); window.addEventListener("fiolkowa:changed", h); return () => window.removeEventListener("fiolkowa:changed", h); }, []);

  const addAnn = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from("announcements").insert(form);
    setForm({ title: "", body: "", pinned: false }); setShowForm(false); load();
  };
  const delAnn = async (id: number) => { if (confirm("Usunąć ogłoszenie?")) { await supabase.from("announcements").delete().eq("id", id); load(); } };

  return (
    <div className="page">
      <h1>Dzień dobry{me?.full_name ? `, ${me.full_name.split(" ")[0]}` : ""}</h1>

      {polls.length > 0 && (
        <Link to="/glosowania" className="card highlight block row"><Icon.ballot size={20} /> <span>Czeka na Twój głos: <b>{polls.map((p) => p.title).join(", ")}</b></span></Link>
      )}

      <div className="grid">
        <section className="card span2">
          <div className="row between"><h2>Ogłoszenia</h2>{isStaff && <button className="btn sm" onClick={() => setShowForm(!showForm)}><Icon.plus size={15} /> Dodaj</button>}</div>
          {showForm && (
            <form className="form" onSubmit={addAnn}>
              <input placeholder="Tytuł" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <textarea placeholder="Treść" rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
              <label className="check"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> Przypnij na górze</label>
              <button className="btn primary">Opublikuj</button>
            </form>
          )}
          {ann.length === 0 && <p className="muted">Brak ogłoszeń.</p>}
          {ann.map((a) => (
            <article key={a.id} className={"item" + (a.pinned ? " pinned" : "")}>
              <div className="row between">
                <h3 className="row">{a.pinned && <Icon.pin size={16} className="accent-ico" />}{a.title}</h3>
                {isStaff && <button className="link small" onClick={() => delAnn(a.id)}>usuń</button>}
              </div>
              <p className="pre">{a.body}</p>
              <small className="muted">{name(a.author)} · {fmtDateTime(a.created_at)}</small>
            </article>
          ))}
        </section>

        <section className="card">
          <div className="row between"><h2>Najbliższe terminy</h2><Link to="/kalendarz" className="small more-link">Kalendarz <Icon.arrowRight size={14} /></Link></div>
          {events.length === 0 && <p className="muted">Nic w kalendarzu.</p>}
          {events.map((e) => (
            <div key={e.id} className="item">
              <b>{fmtDate(e.starts_on)}</b>{e.start_time && ` ${e.start_time.slice(0, 5)}`} — {e.title}
              <div><span className={"tag k-" + e.kind}>{KIND_LABEL[e.kind]}</span></div>
            </div>
          ))}
        </section>

        <section className="card">
          <div className="row between"><h2>Fundusz remontowy</h2><Link to="/fundusz" className="small more-link">Szczegóły <Icon.arrowRight size={14} /></Link></div>
          {balance && (
            <>
              <p className="big">{fmtMoney(balance.in - balance.out)}</p>
              <p className="muted small">wpływy {fmtMoney(balance.in)} · wydatki {fmtMoney(balance.out)}</p>
            </>
          )}
        </section>

        <section className="card span2">
          <div className="row between"><h2>Sprawy w toku</h2><Link to="/sprawy" className="small more-link">Wszystkie <Icon.arrowRight size={14} /></Link></div>
          {issues.length === 0 && <p className="muted">Brak otwartych spraw.</p>}
          {issues.map((i) => (
            <Link to={`/sprawy/${i.id}`} key={i.id} className="item block">
              <span className={"prio p" + i.priority} /> {i.title} <small className="muted">· {i.issue_supports.length} popiera</small>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
