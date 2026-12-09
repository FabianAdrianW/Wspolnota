import { Icon } from "../lib/icons";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { fmtDate, signedUrl, supabase, uploadFile } from "../lib/supabase";

const DOC_CATS: Record<string, string> = {
  protokoly: "Protokoły przeglądów", uchwaly: "Uchwały i zebrania", umowy: "Umowy i polisy",
  faktury: "Faktury", deweloper: "Deweloper / rękojmia", inne: "Inne",
};

export default function Documents() {
  const { me, isStaff, name } = useAuth();
  const [docs, setDocs] = useState<any[]>([]);
  const [f, setF] = useState({ title: "", category: "protokoly" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase.from("documents").select("*").order("created_at", { ascending: false });
    setDocs(data ?? []);
  };
  useEffect(() => { load(); }, []);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const path = await uploadFile(file, "docs");
      await supabase.from("documents").insert({ ...f, title: f.title || file.name, path, uploaded_by: me!.id });
      setF({ title: "", category: f.category }); setFile(null); (e.target as HTMLFormElement).reset(); load();
    } catch (err: any) { alert(err.message); } finally { setBusy(false); }
  };
  const del = async (d: any) => {
    if (!confirm(`Usunąć „${d.title}”?`)) return;
    await supabase.storage.from("files").remove([d.path]);
    await supabase.from("documents").delete().eq("id", d.id); load();
  };

  return (
    <div className="page">
      <h1>Dokumenty</h1>
      <form className="card form" onSubmit={upload}>
        <div className="row wrap">
          <input type="file" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <input placeholder="Nazwa (opcjonalnie)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {Object.entries(DOC_CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <button className="btn primary" disabled={busy}>{busy ? "Wysyłanie…" : "Dodaj"}</button>
        </div>
      </form>
      {Object.entries(DOC_CATS).map(([k, v]) => {
        const list = docs.filter((d) => d.category === k);
        if (!list.length) return null;
        return (
          <div key={k} className="card">
            <h3>{v}</h3>
            {list.map((d) => (
              <div key={d.id} className="row between item">
                <button className="link left" onClick={async () => window.open(await signedUrl(d.path))}><Icon.doc size={17} /> {d.title}</button>
                <small className="muted">{name(d.uploaded_by)} · {fmtDate(d.created_at)}
                  {(d.uploaded_by === me!.id || isStaff) && <button className="link tiny" onClick={() => del(d)}>usuń</button>}</small>
              </div>
            ))}
          </div>
        );
      })}
      {docs.length === 0 && <p className="muted">Brak dokumentów. Dodaj np. protokół z ostatniego przeglądu.</p>}
    </div>
  );
}
