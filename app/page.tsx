"use client";

import { ChangeEvent, CSSProperties, useEffect, useMemo, useRef, useState } from "react";

type SourceKind = "link" | "file" | "note";
type Source = { id: string; title: string; detail: string; kind: SourceKind; content?: string; createdAt: number };
type Session = { id: string; topic: string; transcript: string; clarity: number; correctedNote: string; strengths: string[]; gaps: string[]; questions: string[]; createdAt: number };
type Analysis = Omit<Session, "id" | "createdAt"> & { mode?: string };
type Tab = "home" | "library" | "progress";

const demoTime = new Date("2026-08-01T12:00:00").getTime();
const starterSources: Source[] = [
  { id: "src-attention", title: "Attention is All You Need", detail: "Research paper · PDF", kind: "file", createdAt: demoTime - 86_400_000 },
  { id: "src-rag", title: "A practical guide to RAG", detail: "Website · 12 min read", kind: "link", createdAt: demoTime - 43_200_000 },
];
const starterSessions: Session[] = [{
  id: "session-demo", topic: "How attention works", transcript: "Attention helps the model decide which words matter to each other.", clarity: 84,
  correctedNote: "Attention lets each token weigh the relevance of other tokens, creating a context-aware representation of the sequence.",
  strengths: ["Connected tokens with context", "Used a clear mental model"], gaps: ["Revisit queries, keys, and values"],
  questions: ["Why is scaling applied before softmax?", "What does multi-head attention add?"], createdAt: demoTime - 86_400_000,
}];

const fallbackAnalysis = (topic: string, transcript: string): Analysis => ({
  topic, transcript, clarity: transcript.trim().split(/\s+/).length > 35 ? 82 : 68,
  correctedNote: transcript.trim().replace(/\s+/g, " ").replace(/^./, (char) => char.toUpperCase()),
  strengths: ["You explained the central idea in your own words", "Your explanation stayed focused"],
  gaps: ["Add one concrete example", "Explain how this connects to the wider topic"],
  questions: [`Can you explain ${topic} using a real-world analogy?`, "What is the most common misunderstanding?", "How would you explain it to a beginner in one sentence?"], mode: "preview",
});

function initials(title: string) { return title.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase(); }
function relativeTime(timestamp: number) { const days = Math.floor((Date.now() - timestamp) / 86_400_000); return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`; }

export default function Home() {
  const [tab, setTab] = useState<Tab>("home");
  const [sources, setSources] = useState<Source[]>(starterSources);
  const [sessions, setSessions] = useState<Session[]>(starterSessions);
  const [sourceSheet, setSourceSheet] = useState(false);
  const [speakSheet, setSpeakSheet] = useState(false);
  const [sourceMode, setSourceMode] = useState<SourceKind>("link");
  const [url, setUrl] = useState(""); const [noteTitle, setNoteTitle] = useState(""); const [note, setNote] = useState("");
  const [sourceBusy, setSourceBusy] = useState(false); const [sourceError, setSourceError] = useState("");
  const [topic, setTopic] = useState("How retrieval-augmented generation works"); const [transcript, setTranscript] = useState("");
  const [listening, setListening] = useState(false); const [elapsed, setElapsed] = useState(0); const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<Analysis | null>(null); const [toast, setToast] = useState("");
  const recognitionRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => { try { const a = localStorage.getItem("notevia-sources"); const b = localStorage.getItem("notevia-sessions"); if (a) setSources(JSON.parse(a)); if (b) setSessions(JSON.parse(b)); } catch {} }, []);
  useEffect(() => { localStorage.setItem("notevia-sources", JSON.stringify(sources)); }, [sources]);
  useEffect(() => { localStorage.setItem("notevia-sessions", JSON.stringify(sessions)); }, [sessions]);
  useEffect(() => { if (!listening) return; const timer = window.setInterval(() => setElapsed((v) => v + 1), 1000); return () => clearInterval(timer); }, [listening]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 2600); return () => clearTimeout(timer); }, [toast]);
  const average = useMemo(() => Math.round(sessions.reduce((sum, item) => sum + item.clarity, 0) / Math.max(1, sessions.length)), [sessions]);

  async function addWebsite() {
    if (!url.trim()) return; setSourceBusy(true); setSourceError("");
    try { const response = await fetch("/api/source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim() }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setSources((items) => [{ id: crypto.randomUUID(), title: data.title, detail: new URL(url).hostname.replace("www.", ""), kind: "link", content: data.content, createdAt: Date.now() }, ...items]); setUrl(""); setSourceSheet(false); setToast("Website added to your learning space");
    } catch (error) { setSourceError(error instanceof Error ? error.message : "This page could not be read."); } finally { setSourceBusy(false); }
  }
  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []); if (!files.length) return;
    const added = await Promise.all(files.map(async (file) => ({ id: crypto.randomUUID(), title: file.name.replace(/\.[^.]+$/, ""), detail: `${file.name.split(".").pop()?.toUpperCase() || "FILE"} · ${(file.size / 1024).toFixed(0)} KB`, kind: "file" as const, content: /text|markdown|json/.test(file.type) || /\.(txt|md)$/i.test(file.name) ? await file.text() : undefined, createdAt: Date.now() })));
    setSources((items) => [...added, ...items]); setSourceSheet(false); setToast(`${added.length} source${added.length > 1 ? "s" : ""} added`);
  }
  function addNote() { if (!note.trim()) return; setSources((items) => [{ id: crypto.randomUUID(), title: noteTitle.trim() || "Personal note", detail: `${note.trim().split(/\s+/).length} words · Note`, kind: "note", content: note.trim(), createdAt: Date.now() }, ...items]); setNote(""); setNoteTitle(""); setSourceSheet(false); setToast("Note added to your learning space"); }

  function toggleListening() {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    type Recognition = { continuous: boolean; interimResults: boolean; lang: string; onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
    const speechWindow = window as typeof window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) { setToast("Voice capture is unavailable here—type your explanation below"); return; }
    const recognition = new SpeechRecognition(); recognition.continuous = true; recognition.interimResults = true; recognition.lang = "en-US";
    recognition.onresult = (event) => setTranscript(Array.from(event.results).map((item) => item[0].transcript).join(" "));
    recognition.onend = () => setListening(false); recognition.onerror = () => { setListening(false); setToast("I couldn’t hear that. Try again or type instead."); };
    recognitionRef.current = recognition; setElapsed(0); setListening(true); recognition.start();
  }
  async function analyze() {
    if (transcript.trim().length < 12) return; setAnalyzing(true);
    try { const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic, transcript, sources: sources.slice(0, 6) }) }); const data = await response.json(); setResult(response.ok ? data : fallbackAnalysis(topic, transcript)); }
    catch { setResult(fallbackAnalysis(topic, transcript)); } finally { setAnalyzing(false); }
  }
  function saveSession() { if (!result) return; setSessions((items) => [{ ...result, id: crypto.randomUUID(), createdAt: Date.now() }, ...items]); setResult(null); setTranscript(""); setSpeakSheet(false); setTab("home"); setToast("Explanation saved—nice work"); }
  function closeSpeak() { recognitionRef.current?.stop(); setListening(false); setSpeakSheet(false); setResult(null); }

  return <main className="app-shell">
    <div className="ambient ambient-one" /><div className="ambient ambient-two" />
    <header className="topbar"><button className="brand" onClick={() => setTab("home")}><span className="brand-mark"><i/><i/><i/></span><span>notevia</span></button><div className="header-actions"><button className="icon-button" aria-label="Notifications"><span>•</span>♢</button><button className="avatar" aria-label="Profile">N</button></div></header>
    <section className="page-content">
      {tab === "home" && <div className="screen screen-home">
        <div className="greeting reveal"><p className="eyebrow">SATURDAY · 4 DAY STREAK <span>🔥</span></p><h1>Make your learning<br/><em>stick.</em></h1><p>Explain it out loud. We’ll find the gaps and shape it into notes you’ll remember.</p></div>
        <section className="speak-card reveal delay-one"><div className="card-orbit orbit-one"/><div className="card-orbit orbit-two"/><div className="speak-card-copy"><span className="card-label">QUICK EXPLAIN</span><h2>What did you<br/>learn today?</h2><button className="speak-cta" onClick={() => setSpeakSheet(true)}><span className="mic-symbol">●</span>Start speaking<span>↗</span></button></div><div className="voice-orb"><span className="orb-core">✦</span><span className="orb-ring ring-a"/><span className="orb-ring ring-b"/></div></section>
        <section className="stats-strip reveal delay-two"><div><strong>{Math.max(38, sessions.length * 14)}</strong><span>minutes<br/>explaining</span></div><div className="stat-divider"/><div><strong>{average}%</strong><span>average<br/>clarity</span></div></section>
        <section className="section-block reveal delay-three"><div className="section-heading"><div><span className="section-kicker">YOUR SPACE</span><h2>Keep learning</h2></div><button onClick={() => setSourceSheet(true)}>＋ Add source</button></div><div className="source-scroll">
          {sources.slice(0, 4).map((source, index) => <article className="source-card" key={source.id}><div className={`source-art art-${index % 3 + 1}`}><span>{source.kind === "link" ? "↗" : source.kind === "note" ? "✎" : initials(source.title)}</span></div><div className="source-meta"><span>{source.kind}</span><h3>{source.title}</h3><p>{source.detail}</p></div></article>)}
          <button className="add-source-card" onClick={() => setSourceSheet(true)}><span>＋</span><strong>Add what<br/>you’re reading</strong><small>Link, file, or note</small></button></div></section>
        <section className="section-block recent-block reveal delay-three"><div className="section-heading"><div><span className="section-kicker">RECENT</span><h2>Your explanations</h2></div><button onClick={() => setTab("progress")}>See all →</button></div><div className="session-list">{sessions.slice(0, 2).map((session) => <button className="session-row" key={session.id} onClick={() => { setResult(session); setSpeakSheet(true); }}><span className="score-ring" style={{ "--score": `${session.clarity * 3.6}deg` } as CSSProperties}><b>{session.clarity}</b></span><span className="session-copy"><strong>{session.topic}</strong><small>{relativeTime(session.createdAt)} · {session.questions.length} recall questions</small></span><span className="row-arrow">›</span></button>)}</div></section>
      </div>}
      {tab === "library" && <div className="screen inner-screen reveal"><div className="inner-title"><span className="section-kicker">KNOWLEDGE BASE</span><h1>Your sources</h1><p>Everything Notevia can use to check your explanations.</p></div><button className="wide-action" onClick={() => setSourceSheet(true)}>＋ Add a new source</button><div className="library-list">{sources.map((source) => <article className="library-row" key={source.id}><span className={`library-icon kind-${source.kind}`}>{source.kind === "link" ? "↗" : source.kind === "file" ? "▤" : "✎"}</span><span><strong>{source.title}</strong><small>{source.detail}</small></span><button aria-label={`Remove ${source.title}`} onClick={() => setSources((items) => items.filter((item) => item.id !== source.id))}>×</button></article>)}</div></div>}
      {tab === "progress" && <div className="screen inner-screen reveal"><div className="inner-title"><span className="section-kicker">YOUR GROWTH</span><h1>Learning progress</h1><p>Every explanation makes your thinking clearer.</p></div><section className="clarity-panel"><div><span>AVERAGE CLARITY</span><strong>{average}%</strong><small>↑ 7% this week</small></div><div className="progress-orbit"><b>{sessions.length}</b><span>sessions</span></div></section><div className="week-chart">{[42,66,54,82,62,92,72].map((value,index) => <div key={index}><i style={{height:`${value}%`}}/><span>{"SMTWTFS"[index]}</span></div>)}</div><div className="session-list full-list">{sessions.map((session) => <button className="session-row" key={session.id} onClick={() => { setResult(session); setSpeakSheet(true); }}><span className="score-ring" style={{"--score":`${session.clarity*3.6}deg`} as CSSProperties}><b>{session.clarity}</b></span><span className="session-copy"><strong>{session.topic}</strong><small>{relativeTime(session.createdAt)} · Tap to review</small></span><span className="row-arrow">›</span></button>)}</div></div>}
    </section>
    <nav className="bottom-nav"><button className={tab === "home" ? "active" : ""} onClick={() => setTab("home")}><span>⌂</span><small>Home</small></button><button className={tab === "library" ? "active" : ""} onClick={() => setTab("library")}><span>▥</span><small>Sources</small></button><button className="nav-speak" onClick={() => setSpeakSheet(true)}><span>●</span></button><button className={tab === "progress" ? "active" : ""} onClick={() => setTab("progress")}><span>↗</span><small>Progress</small></button><button onClick={() => setToast("Daily review is coming next")}><span>◌</span><small>Review</small></button></nav>
    {sourceSheet && <div className="sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSourceSheet(false)}><section className="bottom-sheet source-sheet"><div className="sheet-handle"/><button className="sheet-close" onClick={() => setSourceSheet(false)}>×</button><span className="section-kicker">GROW YOUR SPACE</span><h2>Add a learning source</h2><p>Notevia uses your material to check what you say and show where it came from.</p><div className="segmented-control">{(["link","file","note"] as SourceKind[]).map((item) => <button key={item} className={sourceMode === item ? "active" : ""} onClick={() => {setSourceMode(item);setSourceError("");}}>{item === "link" ? "Website" : item === "file" ? "File" : "Paste note"}</button>)}</div>
      {sourceMode === "link" && <div className="source-form"><label>Public website link</label><div className="url-field"><span>↗</span><input type="url" placeholder="https://article-or-docs.com" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addWebsite()}/></div>{sourceError && <p className="form-error">{sourceError}</p>}<button className="primary-button" onClick={addWebsite} disabled={sourceBusy || !url.trim()}>{sourceBusy ? "Reading the page…" : "Add website"}</button><small className="privacy-note">Public articles and documentation work best. Your saved copy stays on this device.</small></div>}
      {sourceMode === "file" && <label className="file-drop"><input type="file" multiple accept=".pdf,.txt,.md,.doc,.docx" onChange={addFiles}/><span>⇧</span><strong>Choose your files</strong><small>PDF, TXT, Markdown, or Word · up to 10 MB</small></label>}
      {sourceMode === "note" && <div className="source-form"><label>Note title</label><input className="text-field" placeholder="e.g. RAG key ideas" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)}/><label>Your note</label><textarea placeholder="Paste or type what you learned…" value={note} onChange={(e) => setNote(e.target.value)}/><button className="primary-button" onClick={addNote} disabled={!note.trim()}>Save note</button></div>}
    </section></div>}
    {speakSheet && <div className="sheet-backdrop speak-backdrop"><section className="bottom-sheet speak-sheet"><div className="sheet-handle"/><button className="sheet-close" onClick={closeSpeak}>×</button>{!result ? <><span className="section-kicker">TEACH IT BACK</span><h2>Explain it like it’s yours.</h2><input className="topic-input" value={topic} onChange={(e) => setTopic(e.target.value)}/><div className={`recorder-stage ${listening ? "listening" : ""}`}><div className="waveform">{[28,48,74,38,88,55,94,46,69,32,58,84,44,66,30].map((height,index) => <i key={index} style={{height:`${height}%`,animationDelay:`${index*-.07}s`}}/>)}</div><button className="record-button" onClick={toggleListening}><span>{listening ? "■" : "●"}</span></button><strong>{listening ? "Listening…" : transcript ? "Tap to continue" : "Tap, then start explaining"}</strong><small>{String(Math.floor(elapsed/60)).padStart(2,"0")}:{String(elapsed%60).padStart(2,"0")} · Your voice stays yours</small></div><label className="transcript-label">Live transcript <span>You can edit this</span></label><textarea className="transcript-box" placeholder="Your words will appear here. You can also type…" value={transcript} onChange={(e) => setTranscript(e.target.value)}/><button className="primary-button analyze-button" onClick={analyze} disabled={analyzing || transcript.trim().length < 12}>{analyzing ? <><i className="spinner"/>Checking your understanding…</> : <>Check my explanation <span>✦</span></>}</button></> : <div className="result-view"><span className="section-kicker">YOUR CLARITY CHECK</span><div className="result-heading"><div><h2>{result.topic}</h2><p>You have the core idea. Let’s sharpen the edges.</p></div><span className="big-score"><b>{result.clarity}</b><small>% clear</small></span></div>{result.mode === "preview" && <div className="preview-notice">Local preview feedback · Connect Ollama for source-grounded AI checking</div>}<section className="feedback-card positive"><span className="feedback-icon">✓</span><div><h3>What you nailed</h3>{result.strengths.map((item) => <p key={item}>{item}</p>)}</div></section><section className="feedback-card revisit"><span className="feedback-icon">↻</span><div><h3>Needs a revisit</h3>{result.gaps.map((item) => <p key={item}>{item}</p>)}</div></section><section className="clean-note"><div><span>CLEANED-UP NOTE</span><button onClick={() => navigator.clipboard?.writeText(result.correctedNote)}>Copy</button></div><p>{result.correctedNote}</p></section><section className="question-list"><span>TRY THESE NEXT</span>{result.questions.map((question,index) => <button key={question}><b>0{index+1}</b><span>{question}</span><i>›</i></button>)}</section><button className="primary-button" onClick={saveSession}>Save to my notes <span>↓</span></button></div>}</section></div>}
    {toast && <div className="toast"><span>✓</span>{toast}</div>}
  </main>;
}
