import React, { useEffect, useRef, useState } from "react";
import { Bot, Send, X, LoaderCircle, Languages, Sparkles, Mic, MicOff, Volume2 } from "lucide-react";
import { sendCloudMunimjiCommand, type CloudMunimjiLanguage, type CloudMunimjiMessage } from "./cloudApi";

type Props = { tenantId: string; shopId: string; shopName: string; onNavigate?: (targetTab: string) => boolean };
type ChatMessage = CloudMunimjiMessage & { cards?: Array<{ type: string; title: string; data: unknown }> };

const labels: Record<CloudMunimjiLanguage, { title: string; welcome: string; placeholder: string; send: string }> = {
  mr: { title: "डिजिटल मुनीमजी", welcome: "राम राम मालक! मी तुमचा डिजिटल मुनीमजी. दुकानातील वस्तू, भाव आणि उपलब्ध साठ्याबद्दल विचारा.", placeholder: "मुनीमजींना काही विचारा...", send: "पाठवा" },
  hi: { title: "डिजिटल मुनीमजी", welcome: "राम राम मालिक! मैं आपका डिजिटल मुनीमजी हूँ। दुकान के उत्पाद, भाव और स्टॉक के बारे में पूछिए।", placeholder: "मुनीमजी से पूछें...", send: "भेजें" },
  en: { title: "Digital Munimji", welcome: "Hello! I am your Digital Munimji. Ask me about products, prices and available stock in this shop.", placeholder: "Ask Munimji...", send: "Send" }
};

export default function CloudMunimji({ tenantId, shopId, shopName, onNavigate }: Props) {
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<CloudMunimjiLanguage>("mr");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const t = labels[language];

  useEffect(() => {
    setMessages([]);
    setDraft("");
    setError("");
    setOpen(false);
  }, [tenantId, shopId]);

  const stopVoice = () => {
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    recognitionRef.current = null;
    setListening(false);
  };

  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) { setError("Voice typing is not available in this browser. Please type your message."); return; }
    stopVoice();
    setError("");
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = language === "hi" ? "hi-IN" : language === "en" ? "en-IN" : "mr-IN";
    recognition.onresult = (event: any) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const phrase = String(event.results[index]?.[0]?.transcript || "").trim();
        if (event.results[index]?.isFinal && phrase) transcript += (transcript ? " " : "") + phrase;
      }
      if (transcript) setDraft(current => (current ? current + " " : "") + transcript);
    };
    recognition.onerror = () => { setError("Microphone recognition failed. Check permission or type your message."); setListening(false); };
    recognition.onend = () => { setListening(false); recognitionRef.current = null; };
    recognitionRef.current = recognition;
    setListening(true);
    try { recognition.start(); } catch { setListening(false); recognitionRef.current = null; setError("Voice input could not start. Please try again."); }
  };

  const speakText = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 3000));
    utterance.lang = language === "mr" ? "mr-IN" : language === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = 0.96;
    utterance.pitch = 0.92;
    window.speechSynthesis.speak(utterance);
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const next = [...messages, { sender: "user" as const, text }];
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const response = await sendCloudMunimjiCommand(tenantId, shopId, {
        text, language, history: messages.slice(-6).map(({ sender, text }) => ({ sender, text }))
      });
      setMessages(current => [...current, { sender: "munimji" as const, text: response.replyText, cards: response.displayCards }].slice(-14));
      if (response.actionPayload?.action === "NAVIGATE" && response.actionPayload.targetTab) {
        const navigated = onNavigate?.(response.actionPayload.targetTab) ?? false;
        if (navigated) setOpen(false);
        else setError(language === "mr" ? "या विभागासाठी तुमची परवानगी नाही." : language === "hi" ? "आपको इस अनुभाग की अनुमति नहीं है।" : "You do not have permission to open that section.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Munimji is temporarily unavailable.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return <>
    <button type="button" aria-label="Open Digital Munimji" onClick={() => setOpen(value => !value)}
      style={{ position: "fixed", right: 22, bottom: 22, zIndex: 80, border: 0, borderRadius: 999, padding: "13px 18px", display: "flex", alignItems: "center", gap: 9, color: "#fff", background: "#173f35", boxShadow: "0 8px 28px #102b2450", cursor: "pointer", fontWeight: 700 }}>
      <Bot size={20}/><span>मुनीमजी</span><Sparkles size={15}/>
    </button>
    {open && <section role="dialog" aria-label="Digital Munimji assistant"
      style={{ position: "fixed", right: 18, bottom: 82, zIndex: 81, width: "min(390px, calc(100vw - 28px))", height: "min(570px, calc(100vh - 115px))", display: "flex", flexDirection: "column", overflow: "hidden", border: "1px solid #d9e2dc", borderRadius: 18, background: "#fff", boxShadow: "0 18px 60px #102b2440" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", color: "#fff", background: "#173f35" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Bot size={24}/><div><strong>{t.title}</strong><div style={{ fontSize: 11, opacity: .8 }}>{shopName} · Cloud assistant</div></div></div>
        <button type="button" aria-label="Close Munimji" onClick={() => setOpen(false)} style={{ border: 0, background: "transparent", color: "#fff", cursor: "pointer" }}><X size={20}/></button>
      </header>
      <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "9px 12px", borderBottom: "1px solid #e7ece8", background: "#f7faf8" }}>
        <Languages size={15} color="#52665d"/>
        {(["mr", "hi", "en"] as CloudMunimjiLanguage[]).map(code => <button key={code} type="button" onClick={() => setLanguage(code)} style={{ border: "1px solid " + (language === code ? "#173f35" : "#d7e0da"), borderRadius: 16, padding: "4px 10px", background: language === code ? "#e4eee8" : "#fff", color: "#203b30", fontSize: 12, cursor: "pointer" }}>{code === "mr" ? "मराठी" : code === "hi" ? "हिंदी" : "English"}</button>)}
      </div>
      <div aria-live="polite" style={{ flex: 1, overflowY: "auto", padding: 13, display: "flex", flexDirection: "column", gap: 10, background: "#f8faf8" }}>
        {messages.length === 0 && <div style={{ alignSelf: "flex-start", maxWidth: "92%", padding: 12, borderRadius: "14px 14px 14px 4px", background: "#fff", color: "#263b31", boxShadow: "0 1px 4px #142e2012", fontSize: 14 }}>{t.welcome}<div style={{ marginTop: 8, color: "#718078", fontSize: 11 }}>Read-only assistant · No transaction is saved automatically</div></div>}
        {messages.map((message, index) => <div key={index} style={{ alignSelf: message.sender === "user" ? "flex-end" : "flex-start", maxWidth: "90%", padding: "10px 12px", borderRadius: message.sender === "user" ? "14px 14px 4px 14px" : "14px 14px 14px 4px", background: message.sender === "user" ? "#dcece2" : "#fff", color: "#20352b", whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.45, boxShadow: "0 1px 4px #142e2010" }}>{message.text}{message.sender === "munimji" && <button type="button" onClick={() => speakText(message.text)} aria-label="Read reply aloud" title="Read aloud" style={{ display: "inline-flex", marginLeft: 7, border: 0, borderRadius: 6, padding: 4, background: "#edf4ef", color: "#315c48", cursor: "pointer", verticalAlign: "middle" }}><Volume2 size={14}/></button>}{message.sender === "munimji" && message.cards?.map((card, cardIndex) => <article key={cardIndex} style={{ marginTop: 8, padding: 9, border: "1px solid #dfe8e1", borderRadius: 9, background: "#f7faf8" }}><strong style={{ display: "block", marginBottom: 5, fontSize: 12 }}>{card.title}</strong><pre style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 11, color: "#52665d" }}>{JSON.stringify(card.data, null, 2)}</pre></article>)}</div>)}
        {busy && <div style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 7, padding: 10, color: "#52665d", fontSize: 13 }}><LoaderCircle size={15}/> {language === "mr" ? "मुनीमजी हिशोब करत आहेत..." : language === "hi" ? "मुनीमजी हिसाब कर रहे हैं..." : "Munimji is thinking..."}</div>}
        {error && <div role="alert" style={{ color: "#9f3328", background: "#fff0ed", padding: 9, borderRadius: 8, fontSize: 12 }}>{error}</div>}
      </div>
      <form onSubmit={send} style={{ display: "flex", gap: 7, padding: 11, borderTop: "1px solid #e7ece8", background: "#fff" }}>
        <button type="button" onClick={listening ? stopVoice : startVoice} disabled={busy} aria-label={listening ? "Stop voice input" : "Start voice input"} title="Voice input" style={{ width: 40, flexShrink: 0, border: "1px solid #d6e0d9", borderRadius: 10, color: listening ? "#fff" : "#173f35", background: listening ? "#b83a31" : "#f7faf8", cursor: "pointer" }}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}</button>
        <input ref={inputRef} value={draft} onChange={event => setDraft(event.target.value)} placeholder={t.placeholder} maxLength={1200} disabled={busy}
          style={{ minWidth: 0, flex: 1, border: "1px solid #d6e0d9", borderRadius: 10, padding: "11px 12px", outlineColor: "#477b65", fontSize: 14 }}/>
        <button type="submit" disabled={busy || !draft.trim()} aria-label={t.send} style={{ width: 42, flexShrink: 0, border: 0, borderRadius: 10, color: "#fff", background: busy || !draft.trim() ? "#9aaba2" : "#173f35", cursor: busy || !draft.trim() ? "not-allowed" : "pointer" }}><Send size={17}/></button>
      </form>
    </section>}
  </>;
}
