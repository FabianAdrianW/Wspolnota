import { Icon } from "../lib/icons";
import { useState } from "react";
import { useAuth } from "../lib/auth";
import { supabase, UNITS } from "../lib/supabase";

export default function ProfilePage() {
  const { me, reload } = useAuth();
  const [f, setF] = useState({ full_name: me?.full_name ?? "", unit: me?.unit ?? "", phone: me?.phone ?? "" });
  const [pwd, setPwd] = useState("");
  const [msg, setMsg] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("profiles").update({ ...f, unit: f.unit || null }).eq("id", me!.id);
    if (pwd) {
      const r = await supabase.auth.updateUser({ password: pwd });
      if (r.error) return setMsg(r.error.message);
    }
    setMsg(error ? error.message : "Zapisano.");
    setPwd("");
    reload();
  };

  return (
    <div className="page narrow">
      <h1>Mój profil</h1>
      <form className="card form" onSubmit={save}>
        <label>Imię i nazwisko<input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
        <label>Lokal
          <select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>
            <option value="">—</option>{UNITS.map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label>Telefon (widoczny dla sąsiadów)<input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label>Nowe hasło (opcjonalnie)<input type="password" minLength={8} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" /></label>
        <button className="btn primary">Zapisz</button>
        {msg && <p className="notice">{msg}</p>}
      </form>
      <div className="card">
        <h3>Zainstaluj na telefonie</h3>
        <p className="muted small">
          <b>Android (Chrome):</b> menu ⋮ → „Dodaj do ekranu głównego”.<br />
          <b>iPhone (Safari):</b> przycisk Udostępnij → „Do ekranu początkowego”.
        </p>
      </div>
    </div>
  );
}
