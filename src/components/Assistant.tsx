import { useEffect, useRef, useState } from "react";
import { Icon } from "../lib/icons";
import { callFn } from "../lib/supabase";

type Msg = { role: "user" | "assistant"; content: string; actions?: { label: string; ok: boolean; error?: string }[]; error?: boolean };

const SUGGESTIONS = [
  "Dodaj przegląd kominiarski na 20 stycznia z automatycznymi wycenami",
  "Jakie sprawy są teraz otwarte?",
  "Ile jest w funduszu remontowym?",
  "Zgłoś usterkę: nie świeci lampa przy wejściu do 3B",
];
const KEY = "fiolkowa-assistant";

export default function Assistant() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; }
  });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch { /* */ }
    bottom.current?.scrollIntoView({ block: "end" });
  }, [msgs, open]);

  const send = async (content: string) => {
    content = content.trim();
    if (!content || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content }];
    setMsgs(next); setText(""); setBusy(true);
    try {
      const r = await callFn("assistant", { messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })) });
      setMsgs([...next, { role: "assistant", content: r.reply || "Gotowe.", actions: r.actions }]);
      if (r.actions?.some((a: any) => a.ok)) window.dispatchEvent(new Event("fiolkowa:changed"));
    } catch (e: any) {
      setMsgs([...next, { role: "assistant", content: e.message, error: true }]);
    }
    setBusy(false);
  };

  return (
    <>
      <button className={"ai-fab" + (open ? " hidden" : "")} onClick={() => setOpen(true)} aria-label="Otwórz asystenta">
        <Icon.assistant size={24} />
      </button>
      {open && (
        <div className="ai-panel" role="dialog" aria-label="Asystent">
          <div className="ai-head">
            <div className="row"><span className="ai-avatar"><Icon.auto size={16} /></span><div><b>Asystent Fiołkowej</b><small>Zrobi to za Ciebie w aplikacji</small></div></div>
            <div className="row">
              {msgs.length > 0 && <button className="icon-btn" aria-label="Nowa rozmowa" title="Nowa rozmowa" onClick={() => setMsgs([])}><Icon.refresh size={16} /></button>}
              <button className="icon-btn" aria-label="Zamknij" onClick={() => setOpen(false)}><Icon.close size={16} /></button>
            </div>
          </div>
          <div className="ai-body">
            {msgs.length === 0 && (
              <div className="ai-empty">
                <p>Napisz, co mam zrobić — dodam wydarzenie, zgłoszę usterkę, sprawdzę fundusz albo wyślę wiadomość.</p>
                {SUGGESTIONS.map((s) => <button key={s} className="ai-suggest" onClick={() => send(s)}>{s}</button>)}
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={"bubble" + (m.role === "user" ? " mine" : "") + (m.error ? " err" : "")}>
                <div className="pre">{m.content}</div>
                {m.actions?.length ? (
                  <div className="ai-actions">
                    {m.actions.map((a, j) => (
                      <span key={j} className={"tag " + (a.ok ? "done" : "fail")}>{a.ok ? <Icon.check size={12} /> : <Icon.close size={12} />} {a.ok ? a.label : a.error}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {busy && <div className="bubble typing"><span /><span /><span /></div>}
            <div ref={bottom} />
          </div>
          <form className="composer ai-compose" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <textarea rows={1} placeholder="Np. przesuń zebranie na piątek 18:00" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} />
            <button className="btn primary icon-send" disabled={busy} aria-label="Wyślij"><Icon.send size={18} /></button>
          </form>
        </div>
      )}
    </>
  );
}
