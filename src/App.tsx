import { Icon, Mark } from "./lib/icons";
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
import Automation from "./pages/Automation";
import Assistant from "./components/Assistant";

const NAV = [
  { to: "/", label: "Start", icon: Icon.home },
  { to: "/czat", label: "Czat", icon: Icon.chat },
  { to: "/wiadomosci", label: "Prywatne", icon: Icon.envelope },
  { to: "/sprawy", label: "Sprawy", icon: Icon.issues },
  { to: "/kalendarz", label: "Kalendarz", icon: Icon.calendar },
  { to: "/fundusz", label: "Fundusz", icon: Icon.wallet },
  { to: "/glosowania", label: "Głosowania", icon: Icon.ballot },
  { to: "/wyceny", label: "Wyceny", icon: Icon.quotes },
  { to: "/dokumenty", label: "Dokumenty", icon: Icon.folder },
  { to: "/kontakty", label: "Kontakty", icon: Icon.phone },
];
const MOBILE = ["/", "/czat", "/sprawy", "/kalendarz", "/fundusz"];

export default function App() {
  const { session, me, isMember, isStaff, isAdmin } = useAuth();
  if (!session) return <Login />;
  if (!isMember) return <Pending />;

  return (
    <HashRouter>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <Mark size={38} />
            <div>
              <strong>Fiołkowa 3A–3F</strong>
              <small>Nadolice Wielkie</small>
            </div>
          </div>
          <nav>
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === "/"}>
                <span className="ico"><n.icon /></span>{n.label}
              </NavLink>
            ))}
            {isStaff && <NavLink to="/mieszkancy"><span className="ico"><Icon.people /></span>Mieszkańcy</NavLink>}
            {isAdmin && <NavLink to="/automatyzacja"><span className="ico"><Icon.pulse /></span>Automatyzacja</NavLink>}
          </nav>
          <div className="me">
            <NavLink to="/profil">{me?.full_name || me?.email} {me?.unit && <span className="tag">{me.unit}</span>}</NavLink>
            <button className="link row" onClick={() => supabase.auth.signOut()}><Icon.logout size={16} /> Wyloguj</button>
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
            <Route path="/automatyzacja" element={isAdmin ? <Automation /> : <Navigate to="/" />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>

        <Assistant />

        <nav className="tabbar">
          {NAV.filter((n) => MOBILE.includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"}>
              <span className="ico"><n.icon size={22} /></span>
              <small>{n.label}</small>
            </NavLink>
          ))}
          <details className="more">
            <summary><span className="ico"><Icon.menu size={22} /></span><small>Więcej</small></summary>
            <div className="more-menu" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).open = false}>
              {NAV.filter((n) => !MOBILE.includes(n.to)).map((n) => (
                <NavLink key={n.to} to={n.to}><n.icon size={18} /> {n.label}</NavLink>
              ))}
              {isStaff && <NavLink to="/mieszkancy"><Icon.people size={18} /> Mieszkańcy</NavLink>}
              {isAdmin && <NavLink to="/automatyzacja"><Icon.pulse size={18} /> Automatyzacja</NavLink>}
              <NavLink to="/profil"><Icon.user size={18} /> Mój profil</NavLink>
              <button className="link" onClick={() => supabase.auth.signOut()}><Icon.logout size={18} /> Wyloguj</button>
            </div>
          </details>
        </nav>
      </div>
    </HashRouter>
  );
}
