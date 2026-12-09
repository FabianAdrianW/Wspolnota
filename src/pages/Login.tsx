import { Mark } from "../lib/icons";
import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function Login() {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { data: { full_name: name, invite_code: code.trim().toUpperCase() }, emailRedirectTo: location.origin + location.pathname },
        });
        if (error) throw error;
        if (!data.session) setMsg("Sprawdź skrzynkę i potwierdź adres e-mail.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + "#/profil" });
        if (error) throw error;
        setMsg("Wysłaliśmy link do zmiany hasła.");
      }
    } catch (err: any) {
      const m = String(err.message ?? "");
      setMsg(
        m === "Invalid login credentials" ? "Błędny e-mail lub hasło."
        : /database error|INVALID_INVITE_CODE/i.test(m) ? "Nieprawidłowy kod wspólnoty. Poproś o niego sąsiadów lub zarząd."
        : /already registered/i.test(m) ? "Ten e-mail ma już konto — zaloguj się."
        : m
      );
    } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <form className="card auth-card" onSubmit={submit}>
        <Mark size={60} />
        <h1>Wspólnota Fiołkowa</h1>
        <p className="muted">ul. Fiołkowa 3A–3F, Nadolice Wielkie</p>
        {mode === "signup" && (
          <>
            <label>Imię i nazwisko<input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
            <label>Kod wspólnoty<input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="FIOLKOWA-…" autoCapitalize="characters" /></label>
          </>
        )}
        <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        {mode !== "reset" && (
          <label>Hasło<input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
        )}
        <button className="btn primary" disabled={busy}>
          {mode === "login" ? "Zaloguj" : mode === "signup" ? "Załóż konto" : "Wyślij link"}
        </button>
        {msg && <p className="notice">{msg}</p>}
        <div className="row between small">
          {mode !== "login" ? <button type="button" className="link" onClick={() => setMode("login")}>Mam konto</button>
            : <button type="button" className="link" onClick={() => setMode("signup")}>Nowe konto</button>}
          {mode === "login" && <button type="button" className="link" onClick={() => setMode("reset")}>Nie pamiętam hasła</button>}
        </div>
      </form>
    </div>
  );
}
