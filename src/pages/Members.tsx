import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { supabase, UNITS, type Profile } from "../lib/supabase";

const ROLES: Record<string, string> = { admin: "Administrator", zarzad: "Zarząd", mieszkaniec: "Mieszkaniec", oczekujacy: "Oczekuje" };

export default function Members() {
  const { reload, me } = useAuth();
  const [list, setList] = useState<Profile[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const load = async () => {
    const { data } = await supabase.from("profiles").select("*").order("role").order("unit");
    setList((data ?? []) as Profile[]);
    const { data: s } = await supabase.from("settings").select("*");
    setSettings(Object.fromEntries((s ?? []).map((r) => [r.key, r.value])));
  };
  useEffect(() => { load(); }, []);

  const update = async (id: string, patch: Partial<Profile>) => {
    const { error } = await supabase.from("profiles").update(patch).eq("id", id);
    if (error) alert(error.message);
    await load(); reload();
  };
  const remove = async (p: Profile) => {
    if (!confirm(`Usunąć profil ${p.full_name || p.email}? Konto straci dostęp.`)) return;
    await supabase.from("profiles").delete().eq("id", p.id);
    load();
  };
  const saveSetting = async (key: string, value: string) => {
    await supabase.from("settings").upsert({ key, value });
    load();
  };

  const pending = list.filter((p) => p.role === "oczekujacy");
  return (
    <div className="page">
      <h1>Mieszkańcy</h1>
      {pending.length > 0 && (
        <div className="card highlight">
          <h3>Do akceptacji ({pending.length})</h3>
          {pending.map((p) => (
            <div key={p.id} className="row between wrap item">
              <div><b>{p.full_name || "—"}</b> <span className="muted">{p.email}</span></div>
              <div className="row">
                <select defaultValue={p.unit ?? ""} onChange={(e) => update(p.id, { unit: e.target.value || null })}>
                  <option value="">lokal…</option>{UNITS.map((u) => <option key={u}>{u}</option>)}
                </select>
                <button className="btn primary sm" onClick={() => update(p.id, { role: "mieszkaniec" })}>Akceptuj</button>
                <button className="btn sm" onClick={() => remove(p)}>Odrzuć</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="card">
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Osoba</th><th>Lokal</th><th>Telefon</th><th>Rola</th></tr></thead>
          <tbody>
            {list.filter((p) => p.role !== "oczekujacy").map((p) => (
              <tr key={p.id}>
                <td>{p.full_name}<br /><small className="muted">{p.email}</small></td>
                <td>
                  <select value={p.unit ?? ""} onChange={(e) => update(p.id, { unit: e.target.value || null })}>
                    <option value="">—</option>{UNITS.map((u) => <option key={u}>{u}</option>)}
                  </select>
                </td>
                <td>{p.phone}</td>
                <td>
                  <select value={p.role} disabled={p.id === me?.id} onChange={(e) => update(p.id, { role: e.target.value as Profile["role"] })}>
                    {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>

      <div className="card">
        <h3>Kod wspólnoty do rejestracji</h3>
        <p className="muted small">Bez tego kodu nie da się założyć konta. Przekaż go tylko mieszkańcom 3A–3F. Jeśli wycieknie — wygeneruj nowy (stare konta działają dalej).</p>
        <div className="row wrap">
          <span className="big mono">{settings.invite_code ?? "—"}</span>
          <button className="btn sm" onClick={() => navigator.clipboard?.writeText(settings.invite_code ?? "")}>Kopiuj</button>
          <button className="btn sm" onClick={() => confirm("Wygenerować nowy kod? Stary przestanie działać.") &&
            saveSetting("invite_code", "FIOLKOWA-" + Math.random().toString(36).slice(2, 6).toUpperCase())}>Nowy kod</button>
        </div>
      </div>

      <div className="card form">
        <h3>Ustawienia wspólnoty</h3>
        {[
          ["community_name", "Nazwa wspólnoty"],
          ["community_address", "Adres (do maili do firm)"],
          ["units_count", "Liczba lokali"],
          ["quotes_search_area", "Obszar szukania firm"],
          ["quotes_reply_days", "Ile dni firmy mają na odpowiedź"],
          ["notify_email", "Dodatkowy e-mail na raporty"],
        ].map(([k, label]) => (
          <label key={k}>{label}
            <input defaultValue={settings[k] ?? ""} key={settings[k]} onBlur={(e) => e.target.value !== settings[k] && saveSetting(k, e.target.value)} />
          </label>
        ))}
        <p className="muted small">Zapis następuje po wyjściu z pola.</p>
      </div>
    </div>
  );
}
