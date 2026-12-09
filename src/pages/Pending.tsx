import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

export default function Pending() {
  const { me, reload } = useAuth();
  return (
    <div className="auth">
      <div className="card auth-card">
        <h1>Konto czeka na akceptację</h1>
        <p>
          Cześć{me?.full_name ? `, ${me.full_name}` : ""}! Zarząd wspólnoty musi potwierdzić, że mieszkasz przy Fiołkowej 3A–3F.
          Zwykle trwa to krótko — daj znać sąsiadom, że się zarejestrowałeś(-aś).
        </p>
        <button className="btn primary" onClick={reload}>Sprawdź ponownie</button>
        <button className="link" onClick={() => supabase.auth.signOut()}>Wyloguj</button>
      </div>
    </div>
  );
}
