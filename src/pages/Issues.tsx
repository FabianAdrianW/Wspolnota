import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { fmtDateTime, signedUrl, supabase, uploadFile } from "../lib/supabase";

export const CATS: Record<string, string> = { sprawa: "Sprawa", usterka: "Usterka", propozycja: "Propozycja", rekojmia: "Rękojmia / deweloper" };
export const PRIOS: Record<number, string> = { 1: "Pilne", 2: "Ważne", 3: "Normalne", 4: "Kiedyś" };
export const STATUSES: Record<string, string> = { nowa: "Nowa", w_toku: "W toku", zrobione: "Zrobione", odrzucona: "Odrzucona" };

export default function Issues() {
  const { id } = useParams();
  return id ? <IssueDetail id={Number(id)} /> : <IssueList />;
}

function IssueList() {
  const { me } = useAuth();
  const [list, setList] = useState<any[]>([]);
  const [filter, setFilter] = useState({ open: true, cat: "", sort: "priority" });
  const [show, setShow] = useState(false);
  const [f, setF] = useState({ title: "", description: "", category: "sprawa", priority: 3 });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    let q = supabase.from("issues").select("*, issue_supports(user_id), issue_comments(count)");
    q = filter.open ? q.in("status", ["nowa", "w_toku"]) : q.in("status", ["zrobione", "odrzucona"]);
    if (filter.cat) q = q.eq("category", filter.cat);
    const { data } = await q.order("created_at", { ascending: false });
    const rows = data ?? [];
    if (filter.sort === "priority") rows.sort((a, b) => a.priority - b.priority || b.issue_supports.length - a.issue_supports.length);
    if (filter.sort === "support") rows.sort((a, b) => b.issue_supports.length - a.issue_supports.length || a.priority - b.priority);
    setList(rows);
  };
  useEffect(() => { load(); const h = () => load(); window.addEventListener("fiolkowa:changed", h); return () => window.removeEventListener("fiolkowa:changed", h); }, [filter]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const photo_path = file ? await uploadFile(file, "issues") : null;
      const { error } = await supabase.from("issues").insert({ ...f, photo_path, author: me!.id });
      if (error) throw error;
      setF({ title: "", description: "", category: "sprawa", priority: 3 }); setFile(null); setShow(false); load();
    } catch (err: any) { alert(err.message); } finally { setBusy(false); }
  };

  const toggleSupport = async (i: any) => {
    const mine = i.issue_supports.some((s: any) => s.user_id === me!.id);
    if (mine) await supabase.from("issue_supports").delete().eq("issue_id", i.id).eq("user_id", me!.id);
    else await supabase.from("issue_supports").insert({ issue_id: i.id, user_id: me!.id });
    load();
  };

  return (
    <div className="page">
      <div className="row between"><h1>Sprawy i usterki</h1><button className="btn primary" onClick={() => setShow(!show)}><Icon.plus size={18} /> Nowa sprawa</button></div>
      {show && (
        <form className="card form" onSubmit={add}>
          <input placeholder="Krótki tytuł, np. „Przecieka rynna nad 3C”" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <textarea placeholder="Opis — co, gdzie, od kiedy" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <div className="row wrap">
            <label>Rodzaj<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Priorytet<select value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })}>
              {Object.entries(PRIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Zdjęcie<input type="file" accept="image/*" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          </div>
          <button className="btn primary" disabled={busy}>{busy ? "Zapisywanie…" : "Dodaj"}</button>
        </form>
      )}
      <div className="row wrap filters">
        <div className="chips">
          <button className={"chip" + (filter.open ? " on" : "")} onClick={() => setFilter({ ...filter, open: true })}>Otwarte</button>
          <button className={"chip" + (!filter.open ? " on" : "")} onClick={() => setFilter({ ...filter, open: false })}>Zamknięte</button>
        </div>
        <select value={filter.cat} onChange={(e) => setFilter({ ...filter, cat: e.target.value })}>
          <option value="">Wszystkie rodzaje</option>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={filter.sort} onChange={(e) => setFilter({ ...filter, sort: e.target.value })}>
          <option value="priority">Wg priorytetu</option><option value="support">Wg poparcia</option><option value="new">Najnowsze</option>
        </select>
      </div>
      {list.length === 0 && <p className="muted">Brak spraw.</p>}
      <div className="list">
        {list.map((i) => {
          const mine = i.issue_supports.some((s: any) => s.user_id === me!.id);
          return (
            <div key={i.id} className="card item-row">
              <button className={"support" + (mine ? " on" : "")} onClick={() => toggleSupport(i)} title="Popieram" aria-label="Popieram"><Icon.up size={18} /><b>{i.issue_supports.length}</b></button>
              <Link to={`/sprawy/${i.id}`} className="grow">
                <div><span className={"prio p" + i.priority} /> <b>{i.title}</b></div>
                <small className="muted">
                  {CATS[i.category]} · {PRIOS[i.priority]} · {STATUSES[i.status]} · {i.issue_comments[0]?.count ?? 0} kom. · {fmtDateTime(i.created_at)}
                </small>
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function IssueDetail({ id }: { id: number }) {
  const { me, name, isStaff } = useAuth();
  const nav = useNavigate();
  const [i, setI] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [photo, setPhoto] = useState<string>();
  const [text, setText] = useState("");

  const load = async () => {
    const { data } = await supabase.from("issues").select("*, issue_supports(user_id)").eq("id", id).single();
    setI(data);
    if (data?.photo_path) setPhoto(await signedUrl(data.photo_path));
    const { data: c } = await supabase.from("issue_comments").select("*").eq("issue_id", id).order("created_at");
    setComments(c ?? []);
  };
  useEffect(() => { load(); }, [id]);
  if (!i) return <div className="page muted">Ładowanie…</div>;

  const patch = async (p: any) => {
    await supabase.from("issues").update({ ...p, updated_at: new Date().toISOString() }).eq("id", id);
    const what = p.status ? `status na „${STATUSES[p.status]}”` : `priorytet na „${PRIOS[p.priority]}”`;
    await supabase.from("issue_comments").insert({ issue_id: id, body: `zmienił(a) ${what}`, author: me!.id });
    load();
  };
  const comment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    await supabase.from("issue_comments").insert({ issue_id: id, body: text.trim(), author: me!.id });
    setText(""); load();
  };
  const remove = async () => {
    if (!confirm("Usunąć sprawę?")) return;
    await supabase.from("issues").delete().eq("id", id);
    nav("/sprawy");
  };

  return (
    <div className="page narrow">
      <Link to="/sprawy" className="small more-link"><Icon.arrowLeft size={14} /> Sprawy</Link>
      <div className="card">
        <h1>{i.title}</h1>
        <p className="muted small">{CATS[i.category]} · zgłosił(a) {name(i.author)} · {fmtDateTime(i.created_at)} · {i.issue_supports.length} popiera</p>
        <p className="pre">{i.description}</p>
        {photo && <a href={photo} target="_blank"><img src={photo} className="photo" alt="Zdjęcie usterki" /></a>}
        <div className="row wrap">
          <label>Priorytet<select value={i.priority} onChange={(e) => patch({ priority: Number(e.target.value) })}>
            {Object.entries(PRIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Status<select value={i.status} onChange={(e) => patch({ status: e.target.value })}>
            {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {(i.author === me!.id || isStaff) && <button className="btn sm danger" onClick={remove}>Usuń</button>}
        </div>
      </div>
      <div className="card">
        <h3>Komentarze</h3>
        {comments.map((c) => (
          <div key={c.id} className="item">
            <small className="muted">{name(c.author)} · {fmtDateTime(c.created_at)}</small>
            <div className="pre">{c.body}</div>
          </div>
        ))}
        <form className="composer" onSubmit={comment}>
          <textarea rows={2} placeholder="Dodaj komentarz…" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn primary">Dodaj</button>
        </form>
      </div>
    </div>
  );
}
