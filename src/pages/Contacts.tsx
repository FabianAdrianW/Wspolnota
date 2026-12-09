import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

export default function Contacts() {
  const { isStaff, people, me } = useAuth();
  const [list, setList] = useState<any[]>([]);
  const [f, setF] = useState<any | null>(null);
  const load = async () => {
    const { data } = await supabase.from("contacts").select("*").order("emergency", { ascending: false }).order("name");
    setList(data ?? []);
  };
  useEffect(() => { load(); const h = () => load(); window.addEventListener("fiolkowa:changed", h); return () => window.removeEventListener("fiolkowa:changed", h); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const { id, ...row } = f;
    id ? await supabase.from("contacts").update(row).eq("id", id) : await supabase.from("contacts").insert(row);
    setF(null); load();
  };
  const del = async (id: number) => { if (confirm("Usunąć kontakt?")) { await supabase.from("contacts").delete().eq("id", id); load(); } };

  const neighbours = Object.values(people).filter((p) => p.role !== "oczekujacy" && p.id !== me?.id);

  return (
    <div className="page narrow">
      <div className="row between"><h1>Kontakty</h1>
        {isStaff && <button className="btn primary" onClick={() => setF({ name: "", role: "", phone: "", email: "", note: "", emergency: false })}><Icon.plus size={18} /> Dodaj</button>}</div>
      {f && (
        <form className="card form" onSubmit={save}>
          <input placeholder="Nazwa / osoba" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input placeholder="Rola, np. hydraulik, administrator" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} />
          <div className="row wrap">
            <input type="tel" placeholder="Telefon" value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            <input type="email" placeholder="E-mail" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
          <input placeholder="Notatka" value={f.note ?? ""} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <label className="check"><input type="checkbox" checked={f.emergency} onChange={(e) => setF({ ...f, emergency: e.target.checked })} /> Numer alarmowy</label>
          <div className="row"><button type="button" className="btn" onClick={() => setF(null)}>Anuluj</button><button className="btn primary">Zapisz</button></div>
        </form>
      )}
      <div className="card">
        {list.map((c) => (
          <div key={c.id} className={"row between item" + (c.emergency ? " emergency" : "")}>
            <div><b>{c.name}</b> <small className="muted">{c.role}</small>{c.note && <div className="small muted">{c.note}</div>}
              {c.email && <div className="small"><a href={`mailto:${c.email}`}>{c.email}</a></div>}</div>
            <div className="row">
              {c.phone && <a className="btn sm" href={`tel:${c.phone.replace(/\s/g, "")}`}><Icon.phone size={15} /> {c.phone}</a>}
              {isStaff && <><button className="link small" onClick={() => setF(c)}>edytuj</button><button className="link small" onClick={() => del(c.id)}>usuń</button></>}
            </div>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>Sąsiedzi</h3>
        {neighbours.map((p) => (
          <div key={p.id} className="row between item">
            <div><b>{p.full_name || p.email}</b> <span className="tag">{p.unit ?? "?"}</span></div>
            {p.phone ? <a className="btn sm" href={`tel:${p.phone.replace(/\s/g, "")}`}><Icon.phone size={15} /> {p.phone}</a> : <small className="muted">brak telefonu</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
