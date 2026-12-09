import { Icon } from "../lib/icons";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../lib/auth";
import { fmtDateTime, supabase } from "../lib/supabase";

export const CHANNELS = [
  { id: "ogolny", label: "Ogólny" },
  { id: "remonty", label: "Remonty i usterki" },
  { id: "teren", label: "Ogród, parking, śmieci" },
  { id: "luzne", label: "Luźne rozmowy" },
];

export default function Chat() {
  const { me, name, isStaff } = useAuth();
  const [channel, setChannel] = useState("ogolny");
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    supabase.from("messages").select("*").eq("channel", channel).order("created_at", { ascending: false }).limit(200)
      .then(({ data }) => active && setMsgs((data ?? []).reverse()));
    const sub = supabase.channel("chat-" + channel)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `channel=eq.${channel}` }, (p) => {
        if (p.eventType === "INSERT") setMsgs((m) => (m.some((x) => x.id === (p.new as any).id) ? m : [...m, p.new]));
        if (p.eventType === "DELETE") setMsgs((m) => m.filter((x) => x.id !== (p.old as any).id));
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(sub); };
  }, [channel]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    const { data } = await supabase.from("messages").insert({ channel, body, author: me!.id }).select().single();
    if (data) setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data]));
  };
  const del = async (id: number) => {
    if (!confirm("Usunąć wiadomość?")) return;
    await supabase.from("messages").delete().eq("id", id);
    setMsgs((m) => m.filter((x) => x.id !== id));
  };

  return (
    <div className="page chat-page">
      <div className="chips">
        {CHANNELS.map((c) => (
          <button key={c.id} className={"chip" + (c.id === channel ? " on" : "")} onClick={() => setChannel(c.id)}># {c.label}</button>
        ))}
      </div>
      <div className="chat card">
        {msgs.length === 0 && <p className="muted center">Napisz pierwszą wiadomość.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={"bubble" + (m.author === me?.id ? " mine" : "")}>
            {m.author !== me?.id && <small className="who">{name(m.author)}</small>}
            <div className="pre">{m.body}</div>
            <small className="muted">
              {fmtDateTime(m.created_at)}
              {(m.author === me?.id || isStaff) && <button className="link tiny" onClick={() => del(m.id)}>usuń</button>}
            </small>
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <form className="composer" onSubmit={send}>
        <textarea rows={1} placeholder="Wiadomość do wszystkich…" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(e); } }} />
        <button className="btn primary icon-send" aria-label="Wyślij"><Icon.send size={18} /><span>Wyślij</span></button>
      </form>
    </div>
  );
}
