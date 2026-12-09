import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, type Profile } from "./supabase";

type Ctx = {
  session: Session | null;
  me: Profile | null;
  people: Record<string, Profile>;
  isStaff: boolean;
  isAdmin: boolean;
  isMember: boolean;
  reload: () => Promise<void>;
  name: (id: string | null | undefined) => string;
};
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Profile | null>(null);
  const [people, setPeople] = useState<Record<string, Profile>>({});

  const reload = async () => {
    const { data: s } = await supabase.auth.getSession();
    setSession(s.session);
    if (!s.session) { setMe(null); setPeople({}); return; }
    const { data } = await supabase.from("profiles").select("*").order("unit");
    const map: Record<string, Profile> = {};
    (data ?? []).forEach((p) => (map[p.id] = p as Profile));
    setPeople(map);
    setMe(map[s.session.user.id] ?? null);
  };

  useEffect(() => {
    reload().finally(() => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((ev) => {
      if (ev === "SIGNED_IN" || ev === "SIGNED_OUT" || ev === "USER_UPDATED") reload();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <div className="center muted">Ładowanie…</div>;
  const role = me?.role;
  return (
    <AuthCtx.Provider
      value={{
        session, me, people, reload,
        isStaff: role === "admin" || role === "zarzad",
        isAdmin: role === "admin",
        isMember: role === "admin" || role === "zarzad" || role === "mieszkaniec",
        name: (id) => {
          const p = id ? people[id] : null;
          return p ? `${p.full_name || p.email}${p.unit ? ` (${p.unit})` : ""}` : "—";
        },
      }}
    >
      {children}
    </AuthCtx.Provider>
  );
}
