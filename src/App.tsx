import { HashRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { supabase } from "./lib/supabase";
import Login from "./pages/Login";
import Pending from "./pages/Pending";
import Home from "./pages/Home";
import Chat from "./pages/Chat";
import Messages from "./pages/Messages";
import Issues from "./pages/Issues";
import Calendar from "./pages/Calendar";
import Fund from "./pages/Fund";
import Polls from "./pages/Polls";
import Documents from "./pages/Documents";
import Contacts from "./pages/Contacts";
import Quotes from "./pages/Quotes";
import Members from "./pages/Members";
import ProfilePage from "./pages/Profile";

const NAV = [
  { to: "/", label: "Start", icon: "⌂" },
  { to: "/czat", label: "Czat", icon: "💬" },
  { to: "/wiadomosci", label: "Prywatne", icon: "✉" },
  { to: "/sprawy", label: "Sprawy", icon: "☑" },
  { to: "/kalendarz", label: "Kalendarz", icon: "📅" },
  { to: "/fundusz", label: "Fundusz", icon: "💰" },
  { to: "/glosowania", label: "Głosowania", icon: "🗳" },
  { to: "/wyceny", label: "Wyceny", icon: "📊" },
  { to: "/dokumenty", label: "Dokumenty", icon: "📁" },
  { to: "/kontakty", label: "Kontakty", icon: "☎" },
];
const MOBILE = ["/", "/czat", "/sprawy", "/kalendarz", "/fundusz"];

export default function App() {
  const { session, me, isMember, isStaff } = useAuth();
  if (!session) return <Login />;
  if (!isMember) return <Pending />;

  return (
    <HashRouter>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <img src="icon.svg" alt="" width={32} height={32} />
            <div>
              <strong>Fiołkowa 3A–3F</strong>
              <small>Nadolice Wielkie</small>
            </div>
          </div>
          <nav>
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === "/"}>
                <span className="ico">{n.icon}</span>{n.label}
              </NavLink>
            ))}
            {isStaff && <NavLink to="/mieszkancy"><span className="ico">👥</span>Mieszkańcy</NavLink>}
          </nav>
          <div className="me">
            <NavLink to="/profil">{me?.full_name || me?.email} {me?.unit && <span className="tag">{me.unit}</span>}</NavLink>
            <button className="link" onClick={() => supabase.auth.signOut()}>Wyloguj</button>
          </div>
        </aside>

        <main className="content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/czat" element={<Chat />} />
            <Route path="/wiadomosci" element={<Messages />} />
            <Route path="/wiadomosci/:id" element={<Messages />} />
            <Route path="/sprawy" element={<Issues />} />
            <Route path="/sprawy/:id" element={<Issues />} />
            <Route path="/kalendarz" element={<Calendar />} />
            <Route path="/fundusz" element={<Fund />} />
            <Route path="/glosowania" element={<Polls />} />
            <Route path="/wyceny" element={<Quotes />} />
            <Route path="/dokumenty" element={<Documents />} />
            <Route path="/kontakty" element={<Contacts />} />
            <Route path="/profil" element={<ProfilePage />} />
            <Route path="/mieszkancy" element={isStaff ? <Members /> : <Navigate to="/" />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>

        <nav className="tabbar">
          {NAV.filter((n) => MOBILE.includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"}>
              <span className="ico">{n.icon}</span>
              <small>{n.label}</small>
            </NavLink>
          ))}
          <details className="more">
            <summary><span className="ico">☰</span><small>Więcej</small></summary>
            <div className="more-menu" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).open = false}>
              {NAV.filter((n) => !MOBILE.includes(n.to)).map((n) => (
                <NavLink key={n.to} to={n.to}>{n.icon} {n.label}</NavLink>
              ))}
              {isStaff && <NavLink to="/mieszkancy">👥 Mieszkańcy</NavLink>}
              <NavLink to="/profil">👤 Mój profil</NavLink>
              <button className="link" onClick={() => supabase.auth.signOut()}>Wyloguj</button>
            </div>
          </details>
        </nav>
      </div>
    </HashRouter>
  );
}
