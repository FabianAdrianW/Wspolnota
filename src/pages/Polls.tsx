import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { fmtDateTime, supabase } from "../lib/supabase";

export default function Polls() {
  const { me, isStaff, name } = useAuth();
  const [polls, setPolls] = useState<any[]>([]);
  const [f, setF] = useState<any | null>(null);

  const load = async () => {
    const { data } = await supabase.from("polls").select("*, poll_options(*), poll_votes(*)").order("created_at", { ascending: false });
    setPolls(data ?? []);
  };
  useEffect(() => { load(); const h = () => load(); window.addEventListener("fiolkowa:changed", h); return () => window.removeEventListener("fiolkowa:changed", h); }, []);

  const vote = async (poll: any, option_id: number) => {
    await supabase.from("poll_votes").delete().eq("poll_id", poll.id).eq("user_id", me!.id);
    const { error } = await supabase.from("poll_votes").insert({ poll_id: poll.id, option_id, user_id: me!.id });
    if (error) alert(error.message);
    load();
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data, error } = await supabase.from("polls").insert({ title: f.title, description: f.description, closes_at: f.closes_at ? new Date(f.closes_at).toISOString() : null }).select().single();
    if (error) return alert(error.message);
    const opts = f.options.split("\n").map((s: string) => s.trim()).filter(Boolean);
    await supabase.from("poll_options").insert(opts.map((label: string) => ({ poll_id: data.id, label })));
    setF(null); load();
  };
  const del = async (id: number) => { if (confirm("Usunąć głosowanie?")) { await supabase.from("polls").delete().eq("id", id); load(); } };

  return (
    <div className="page narrow">
      <div className="row between"><h1>Głosowania</h1>
        {isStaff && <button className="btn primary" onClick={() => setF({ title: "", description: "", closes_at: "", options: "Za\nPrzeciw\nWstrzymuję się" })}><Icon.plus size={18} /> Nowe głosowanie</button>}</div>
      {f && (
        <form className="card form" onSubmit={create}>
          <input placeholder="Pytanie / uchwała" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <textarea placeholder="Opis, kwoty, załączniki…" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <label>Opcje (jedna na linię)<textarea rows={3} value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} /></label>
          <label>Koniec głosowania<input type="datetime-local" value={f.closes_at} onChange={(e) => setF({ ...f, closes_at: e.target.value })} /></label>
          <div className="row"><button type="button" className="btn" onClick={() => setF(null)}>Anuluj</button><button className="btn primary">Utwórz</button></div>
        </form>
      )}
      {polls.length === 0 && <p className="muted">Brak głosowań.</p>}
      {polls.map((p) => {
        const closed = p.closes_at && new Date(p.closes_at) < new Date();
        const mine = p.poll_votes.find((v: any) => v.user_id === me!.id);
        const total = p.poll_votes.length;
        return (
          <div key={p.id} className={"card" + (closed ? " dim" : "")}>
            <div className="row between"><h2>{p.title}</h2>{isStaff && <button className="link small" onClick={() => del(p.id)}>usuń</button>}</div>
            {p.description && <p className="pre">{p.description}</p>}
            <p className="muted small">{closed ? "Zakończone" : p.closes_at ? `Głosowanie do ${fmtDateTime(p.closes_at)}` : "Bez terminu"} · oddano {total} głos(ów)</p>
            {p.poll_options.sort((a: any, b: any) => a.id - b.id).map((o: any) => {
              const n = p.poll_votes.filter((v: any) => v.option_id === o.id).length;
              const pct = total ? Math.round((n / total) * 100) : 0;
              return (
                <button key={o.id} disabled={closed} className={"option" + (mine?.option_id === o.id ? " on" : "")} onClick={() => vote(p, o.id)}>
                  <div className="bar" style={{ width: pct + "%" }} />
                  <span>{mine?.option_id === o.id && <Icon.check size={16} />}{o.label}</span><b>{n} · {pct}%</b>
                </button>
              );
            })}
            <details><summary className="small">Kto jak głosował</summary>
              {p.poll_votes.map((v: any) => <div key={v.user_id} className="small">{name(v.user_id)}: {p.poll_options.find((o: any) => o.id === v.option_id)?.label}</div>)}
            </details>
          </div>
        );
      })}
      <p className="muted small">Głosowanie w aplikacji pomaga zebrać opinie. Formalne uchwały wspólnoty wymagają podpisów zgodnie z ustawą o własności lokali.</p>
    </div>
  );
}
