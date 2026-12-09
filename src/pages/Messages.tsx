import { Icon } from "../lib/icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { fmtDateTime, supabase } from "../lib/supabase";

export default function Messages() {
  const { id: other } = useParams();
  const nav = useNavigate();
  const { me, people, name } = useAuth();
  const [all, setAll] = useState<any[]>([]);
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.from("direct_messages").select("*").order("created_at").limit(1000).then(({ data }) => setAll(data ?? []));
    const sub = supabase.channel("dm-" + me!.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages" }, (p) =>
        setAll((m) => (m.some((x) => x.id === (p.new as any).id) ? m : [...m, p.new])))
      .subscribe();
    return () => { supabase.removeChannel(sub); };
  }, []);

  const convo = useMemo(() => all.filter((m) => (m.sender === other && m.recipient === me!.id) || (m.sender === me!.id && m.recipient === other)), [all, other]);
  const unread = (pid: string) => all.filter((m) => m.sender === pid && m.recipient === me!.id && !m.read_at).length;
  const last = (pid: string) => [...all].reverse().find((m) => m.sender === pid || m.recipient === pid);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
    if (other && convo.some((m) => m.recipient === me!.id && !m.read_at)) {
      supabase.from("direct_messages").update({ read_at: new Date().toISOString() })
        .eq("sender", other).eq("recipient", me!.id).is("read_at", null)
        .then(() => setAll((a) => a.map((m) => (m.sender === other && m.recipient === me!.id ? { ...m, read_at: m.read_at ?? "now" } : m))));
    }
  }, [convo.length, other]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !other) return;
    setText("");
    const { data } = await supabase.from("direct_messages").insert({ sender: me!.id, recipient: other, body }).select().single();
    if (data) setAll((m) => (m.some((x) => x.id === data.id) ? m : [...m, data]));
  };

  const neighbours = Object.values(people).filter((p) => p.id !== me!.id && p.role !== "oczekujacy")
    .sort((a, b) => (last(b.id)?.created_at ?? "").localeCompare(last(a.id)?.created_at ?? ""));

  return (
    <div className="page dm">
      <div className={"dm-list card" + (other ? " hide-mobile" : "")}>
        <h2>Wiadomości prywatne</h2>
        {neighbours.length === 0 && <p className="muted">Brak innych mieszkańców.</p>}
        {neighbours.map((p) => (
          <Link key={p.id} to={`/wiadomosci/${p.id}`} className={"item block" + (p.id === other ? " active" : "")}>
            <div className="row between">
              <b>{p.full_name || p.email}</b>
              {unread(p.id) > 0 && <span className="badge">{unread(p.id)}</span>}
            </div>
            <small className="muted">{p.unit ?? ""} {last(p.id)?.body?.slice(0, 50)}</small>
          </Link>
        ))}
      </div>
      {other ? (
        <div className="dm-convo">
          <div className="row"><button className="icon-btn show-mobile" aria-label="Wróć" onClick={() => nav("/wiadomosci")}><Icon.arrowLeft size={18} /></button><h2>{name(other)}</h2></div>
          <div className="chat card">
            {convo.length === 0 && <p className="muted center">Rozpocznij rozmowę — widzicie ją tylko Wy.</p>}
            {convo.map((m) => (
              <div key={m.id} className={"bubble" + (m.sender === me!.id ? " mine" : "")}>
                <div className="pre">{m.body}</div>
                <small className="muted">{fmtDateTime(m.created_at)}{m.sender === me!.id && m.read_at ? " · przeczytane" : ""}</small>
              </div>
            ))}
            <div ref={bottom} />
          </div>
          <form className="composer" onSubmit={send}>
            <textarea rows={1} placeholder="Prywatna wiadomość…" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(e); } }} />
            <button className="btn primary icon-send" aria-label="Wyślij"><Icon.send size={18} /><span>Wyślij</span></button>
          </form>
        </div>
      ) : (
        <div className="dm-convo hide-mobile center muted">Wybierz sąsiada z listy.</div>
      )}
    </div>
  );
}
