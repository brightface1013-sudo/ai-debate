import { useState, useRef, useEffect, useCallback } from "react";

const N8N_URL = "https://n8n.don991.com/webhook/ai-debate";

const AI = {
  claude:  { name: "Claude",  color: "#F97316", light: "rgba(249,115,22,0.1)",  border: "rgba(249,115,22,0.25)" },
  gpt:     { name: "GPT-4",  color: "#22C55E", light: "rgba(34,197,94,0.1)",   border: "rgba(34,197,94,0.25)"  },
  gemini:  { name: "Gemini", color: "#38BDF8", light: "rgba(56,189,248,0.1)",  border: "rgba(56,189,248,0.25)" },
};

function ts() {
  return new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function buildReport(lines, rounds, final, question, startTime) {
  const sep = "─".repeat(56);
  let r = `AI 회의 토론 시스템 — 회의록\n생성: ${new Date().toLocaleString("ko-KR")}\n${sep}\n\n`;
  r += `【회의 시작】 ${startTime}\n\n【회의 내용】\n`;
  r += lines.map(l => `[${l.time}] ${l.text}`).join("\n");
  r += `\n\n${sep}\n【AI 토론 질문】\n${question}\n\n`;
  rounds.forEach(rd => {
    r += `${sep}\n[라운드 ${rd.round}]  ${rd.consensus ? "✅ 만장일치" : `❌ 미합의 ${rd.majorityCount}:${3 - rd.majorityCount}`}\n\n`;
    ["claude","gpt","gemini"].forEach(ai => {
      const d = rd[ai]; if (!d) return;
      r += `▸ ${AI[ai].name}  입장:${d.position}  동의:${d.agreed ? "예" : "아니오"}\n  ${d.reasoning}\n  → ${d.summary || ""}\n\n`;
    });
  });
  if (final) {
    r += `${sep}\n【최종 결론】\n방식: ${final.type === "consensus" ? "만장일치" : "과반수"}\n`;
    r += `입장: ${final.position}\n라운드: ${final.totalRounds}\n`;
    if (final.conclusion) r += `요약: ${final.conclusion}\n`;
  }
  return r;
}

export default function App() {
  const [keys, setKeys]             = useState({ claude:"", openai:"", gemini:"" });
  const [tab, setTab]               = useState("meeting");
  const [listening, setListening]   = useState(false);
  const [lines, setLines]           = useState([]);
  const [interim, setInterim]       = useState("");
  const [debating, setDebating]     = useState(false);
  const [rounds, setRounds]         = useState([]);
  const [finalResult, setFinalResult] = useState(null);
  const [debateQ, setDebateQ]       = useState("");
  const [err, setErr]               = useState("");
  const [loadMsg, setLoadMsg]       = useState("");
  const [sideOpen, setSideOpen]     = useState(true);
  const recogRef    = useRef(null);
  const startRef    = useRef("");
  const txRef       = useRef(null);
  const debateRef   = useRef(null);

  const MSGS = [
    "Claude가 논거를 분석하는 중…",
    "GPT-4가 데이터를 종합하는 중…",
    "Gemini가 반박을 구성하는 중…",
    "합의점을 탐색하는 중…",
    "토론이 심화되고 있습니다…",
  ];

  useEffect(() => {
    if (!debating) return;
    let i = 0; setLoadMsg(MSGS[0]);
    const iv = setInterval(() => { i = (i+1)%MSGS.length; setLoadMsg(MSGS[i]); }, 2500);
    return () => clearInterval(iv);
  }, [debating]);

  useEffect(() => { txRef.current?.scrollTo({ top: txRef.current.scrollHeight, behavior:"smooth" }); }, [lines, interim]);
  useEffect(() => { debateRef.current?.scrollTo({ top: debateRef.current.scrollHeight, behavior:"smooth" }); }, [rounds]);

  const startListen = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { alert("Chrome 브라우저를 사용해주세요."); return; }
    const r = new SR();
    r.lang = "ko-KR"; r.continuous = true; r.interimResults = true;
    r.onresult = e => {
      let fin = "", itr = "";
      for (let i = e.resultIndex; i < e.results.length; i++)
        e.results[i].isFinal ? fin += e.results[i][0].transcript : itr += e.results[i][0].transcript;
      if (fin.trim()) { setLines(p => [...p, { time: ts(), text: fin.trim() }]); setInterim(""); }
      else setInterim(itr);
    };
    r.onerror = e => { if (e.error !== "no-speech") console.error(e.error); };
    r.onend   = () => { if (recogRef.current) r.start(); };
    recogRef.current = r;
    r.start();
    if (!startRef.current) startRef.current = ts();
    setListening(true);
  }, []);

  const stopListen = useCallback(() => {
    recogRef.current?.stop();
    recogRef.current = null;
    setListening(false); setInterim("");
  }, []);

  const startDebate = async () => {
    if (!lines.length) { setErr("회의 내용이 없습니다. 먼저 녹음하세요."); return; }
    if (!keys.claude || !keys.openai || !keys.gemini) { setErr("API 키 3개를 모두 입력하세요."); return; }
    const q = `다음 회의 내용을 바탕으로 최적의 의사결정 방향을 논리적으로 토론하시오.\n\n[회의 내용]\n${lines.map(l=>`[${l.time}] ${l.text}`).join("\n")}`;
    setDebateQ(q); setErr(""); setDebating(true); setRounds([]); setFinalResult(null); setTab("debate");
    try {
      const res = await fetch(N8N_URL, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ question:q, claudeKey:keys.claude, openaiKey:keys.openai, geminiKey:keys.gemini }),
      });
      if (!res.ok) throw new Error(`서버 오류 ${res.status}`);
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "토론 오류");
      setRounds(data.rounds || []);
      setFinalResult(data.finalResult);
      setTab("result");
    } catch(e) { setErr(e.message); setTab("meeting"); }
    finally { setDebating(false); }
  };

  const download = () => {
    const txt = buildReport(lines, rounds, finalResult, debateQ, startRef.current);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type:"text/plain;charset=utf-8" }));
    a.download = `회의록_${new Date().toISOString().slice(0,10)}.txt`;
    a.click();
  };

  const reset = () => {
    stopListen(); setLines([]); setInterim(""); setRounds([]); setFinalResult(null);
    setDebateQ(""); setErr(""); setTab("meeting"); startRef.current = "";
  };

  const keysOk = keys.claude && keys.openai && keys.gemini;

  return (
    <div style={c.root}>
      <style>{css}</style>

      {/* ── TOP BAR ── */}
      <div style={c.topBar}>
        <button style={c.hamburger} onClick={() => setSideOpen(p=>!p)}>☰</button>
        <div style={c.brand}>
          <span style={c.brandIcon}>🎙</span>
          <span style={c.brandName}>AI 회의 토론 시스템</span>
        </div>
        <div style={c.tabs}>
          {[
            { id:"meeting", label:`회의 내용${lines.length ? ` (${lines.length})` : ""}` },
            { id:"debate",  label:"AI 토론" },
            { id:"result",  label:"최종 결론" },
          ].map(t => (
            <button key={t.id} style={{ ...c.tab, ...(tab===t.id ? c.tabOn : {}) }} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div style={c.body}>

        {/* ── SIDEBAR ── */}
        <aside style={{ ...c.side, ...(sideOpen ? {} : c.sideHidden) }}>

          {/* API Keys */}
          <div style={c.section}>
            <div style={c.sectionTitle}>API 키</div>
            {[
              { k:"claude", aiKey:"claude", ai:"claude", label:"Claude", ph:"sk-ant-" },
              { k:"openai", ai:"gpt",    label:"GPT-4",   ph:"sk-…" },
              { k:"gemini", ai:"gemini", label:"Gemini",  ph:"AIza…" },
            ].map(({ k, ai, label, ph }) => (
              <div key={k} style={c.keyRow}>
                <div style={{ ...c.dot, background: AI[ai].color }} />
                <input
                  type="password"
                  placeholder={`${label}`}
                  value={keys[k]}
                  onChange={e => setKeys({ ...keys, [k]: e.target.value })}
                  style={{ ...c.keyInput, borderColor: keys[k] ? AI[ai].border : "rgba(255,255,255,0.08)" }}
                />
              </div>
            ))}
            {keysOk && <div style={c.keysOk}>✓ API 키 준비 완료</div>}
          </div>

          {/* Mic */}
          <div style={c.section}>
            <div style={c.sectionTitle}>녹음</div>
            <button
              style={{ ...c.micBtn, ...(listening ? c.micBtnOn : {}) }}
              onClick={listening ? stopListen : startListen}
            >
              {listening
                ? <><span className="recDot" />녹음 중지</>
                : <>🎤 녹음 시작</>
              }
            </button>
            {listening && <div style={c.micHint}>회의 내용을 듣는 중…</div>}
          </div>

          {/* Debate */}
          <div style={c.section}>
            <div style={c.sectionTitle}>AI 토론</div>
            <button
              style={{ ...c.debateBtn, opacity: (keysOk && lines.length && !debating) ? 1 : 0.4 }}
              disabled={!keysOk || !lines.length || debating}
              onClick={startDebate}
            >
              {debating ? "⏳ 토론 진행 중…" : "⚡ AI 토론 시작"}
            </button>
            {err && <div style={c.errBox}>{err}</div>}
          </div>

          {/* Actions */}
          <div style={{ ...c.section, marginTop:"auto" }}>
            {(rounds.length > 0 || finalResult) && (
              <button style={c.dlBtn} onClick={download}>📄 회의록 다운로드</button>
            )}
            <button style={c.resetBtn} onClick={reset}>↺ 초기화</button>
            <div style={c.privacyNote}>🔒 API 키는 n8n 서버에서만 처리됩니다</div>
          </div>
        </aside>

        {/* ── CONTENT ── */}
        <main style={c.main}>

          {/* MEETING TAB */}
          {tab === "meeting" && (
            <div style={c.panel} className="fadeIn">
              {!lines.length && !interim ? (
                <div style={c.empty}>
                  <div style={c.emptyIcon}>🎤</div>
                  <div style={c.emptyTitle}>녹음 시작 버튼을 눌러주세요</div>
                  <div style={c.emptySub}>Chrome 브라우저에서 마이크 권한을 허용해야 합니다</div>
                </div>
              ) : (
                <div style={c.txWrap} ref={txRef}>
                  {lines.map((l, i) => (
                    <div key={i} style={c.txLine} className="txLine">
                      <span style={c.txTime}>{l.time}</span>
                      <span style={c.txText}>{l.text}</span>
                    </div>
                  ))}
                  {interim && (
                    <div style={{ ...c.txLine, opacity: 0.4 }}>
                      <span style={c.txTime}>{ts()}</span>
                      <span style={{ ...c.txText, fontStyle:"italic" }}>{interim}…</span>
                    </div>
                  )}
                  {listening && (
                    <div style={c.waveRow}>
                      <div className="wave" /><div className="wave" /><div className="wave" /><div className="wave" />
                      <span style={c.waveTxt}>듣는 중</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* DEBATE TAB */}
          {tab === "debate" && (
            <div style={c.panel} className="fadeIn">
              {debating ? (
                <div style={c.loadWrap}>
                  <div style={c.loadCard}>
                    <div style={c.floatRow}>
                      {["🟠","🟢","🔵"].map((e,i) => (
                        <span key={i} className="floatE" style={{ animationDelay:`${i*0.3}s` }}>{e}</span>
                      ))}
                    </div>
                    <div style={c.loadTitle}>AI 토론 진행 중</div>
                    <div style={c.loadMsg}>{loadMsg}</div>
                    <div style={c.loadBars}>
                      {[0,1,2].map(i => <div key={i} className="lBar" style={{ animationDelay:`${i*0.16}s` }} />)}
                    </div>
                  </div>
                </div>
              ) : !rounds.length ? (
                <div style={c.empty}>
                  <div style={c.emptyIcon}>⚡</div>
                  <div style={c.emptyTitle}>회의 녹음 후 AI 토론 시작 버튼을 누르세요</div>
                </div>
              ) : (
                <div style={c.scrollWrap} ref={debateRef}>
                  {rounds.map((rd, ri) => (
                    <div key={ri} style={c.roundBlock} className="fadeIn">
                      <div style={c.roundHead}>
                        <div style={c.roundBadge}>라운드 {rd.round}</div>
                        <div style={{
                          ...c.consBadge,
                          background: rd.consensus ? "rgba(34,197,94,0.1)" : "rgba(239,68,68,0.1)",
                          color: rd.consensus ? "#22C55E" : "#EF4444",
                          border: `1px solid ${rd.consensus ? "rgba(34,197,94,0.3)" : "rgba(239,68,68,0.3)"}`,
                        }}>
                          {rd.consensus ? "✅ 만장일치" : `❌ 미합의 ${rd.majorityCount}:${3-rd.majorityCount}`}
                        </div>
                      </div>
                      <div style={c.aiGrid}>
                        {["claude","gpt","gemini"].map(ai => {
                          const cfg = AI[ai]; const d = rd[ai]; if (!d) return null;
                          return (
                            <div key={ai} style={{ ...c.aiCard, background: cfg.light, border:`1px solid ${cfg.border}` }}>
                              <div style={c.aiHead}>
                                <span style={{ ...c.aiDot, background: cfg.color }} />
                                <span style={{ ...c.aiName, color: cfg.color }}>{cfg.name}</span>
                                <span style={{ ...c.posBadge, background: cfg.color+"20", color: cfg.color }}>
                                  입장 {d.position}
                                </span>
                              </div>
                              <p style={c.reasoning}>{d.reasoning}</p>
                              {d.summary && <div style={{ ...c.summaryLine, borderColor: cfg.border }}>💡 {d.summary}</div>}
                              <div style={{ ...c.agreedTag, color: d.agreed ? "#22C55E" : "#F59E0B" }}>
                                {d.agreed ? "✓ 동의" : "↺ 재고"}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* RESULT TAB */}
          {tab === "result" && (
            <div style={c.panel} className="fadeIn">
              {!finalResult ? (
                <div style={c.empty}>
                  <div style={c.emptyIcon}>✅</div>
                  <div style={c.emptyTitle}>토론 완료 후 최종 결론이 표시됩니다</div>
                </div>
              ) : (
                <div style={c.scrollWrap}>
                  {/* 최종 결론 카드 */}
                  <div style={c.finalCard}>
                    <div style={c.finalTop}>
                      <div style={c.finalEmoji}>{finalResult.type === "consensus" ? "🎯" : "⚖️"}</div>
                      <div style={c.finalTitle}>{finalResult.type === "consensus" ? "만장일치 합의 도달" : "과반수 결론"}</div>
                      <div style={c.finalSub}>총 {finalResult.totalRounds}라운드 · {finalResult.type === "consensus" ? "만장일치" : "과반수"} 결정</div>
                    </div>

                    <div style={c.finalRows}>
                      <div style={c.finalRow}>
                        <span style={c.finalLabel}>채택된 입장</span>
                        <span style={c.finalVal}>입장 {finalResult.position}</span>
                      </div>
                      {finalResult.majorityAIs && (
                        <div style={c.finalRow}>
                          <span style={c.finalLabel}>채택 측</span>
                          <span style={c.finalVal}>{finalResult.majorityAIs.join(", ")}</span>
                        </div>
                      )}
                      {finalResult.minorityAIs?.length > 0 && (
                        <div style={c.finalRow}>
                          <span style={c.finalLabel}>반대 측</span>
                          <span style={{ ...c.finalVal, color:"#EF4444" }}>{finalResult.minorityAIs.join(", ")}</span>
                        </div>
                      )}
                    </div>

                    {finalResult.conclusion && (
                      <div style={c.conclusionBox}>{finalResult.conclusion}</div>
                    )}

                    <button style={c.dlBtnBig} onClick={download}>
                      📄 회의록 + 토론 결과 다운로드
                    </button>
                  </div>

                  {/* 라운드 요약 */}
                  <div style={c.roundSummary}>
                    <div style={c.summaryTitle}>라운드별 요약</div>
                    {rounds.map((rd, i) => (
                      <div key={i} style={c.summaryRow}>
                        <span style={c.summaryR}>R{rd.round}</span>
                        <span style={{ color: rd.consensus ? "#22C55E" : "#EF4444", fontSize:13 }}>
                          {rd.consensus ? "합의" : `미합의 ${rd.majorityCount}:${3-rd.majorityCount}`}
                        </span>
                        <span style={c.summaryDetail}>
                          Claude:{rd.claude?.position} · GPT:{rd.gpt?.position} · Gemini:{rd.gemini?.position}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

const c = {
  root: { display:"flex", flexDirection:"column", height:"100vh", background:"#080C14", color:"#DDE6F5",
    fontFamily:"'Noto Sans KR', sans-serif", overflow:"hidden" },

  topBar: { display:"flex", alignItems:"center", gap:16, padding:"0 20px", height:54,
    background:"#0D1220", borderBottom:"1px solid rgba(255,255,255,0.07)", flexShrink:0, zIndex:10 },
  hamburger: { background:"none", border:"none", color:"rgba(255,255,255,0.5)", fontSize:20, cursor:"pointer", padding:4 },
  brand: { display:"flex", alignItems:"center", gap:10, marginRight:"auto" },
  brandIcon: { fontSize:22 },
  brandName: { fontWeight:800, fontSize:15, letterSpacing:"-0.02em" },
  tabs: { display:"flex", gap:4 },
  tab: { padding:"6px 16px", borderRadius:8, border:"none", background:"transparent",
    color:"rgba(255,255,255,0.35)", cursor:"pointer", fontSize:13, fontWeight:600, transition:"all 0.15s" },
  tabOn: { background:"rgba(99,102,241,0.15)", color:"#818CF8" },

  body: { display:"flex", flex:1, overflow:"hidden" },

  side: { width:256, minWidth:256, background:"#0D1220", borderRight:"1px solid rgba(255,255,255,0.07)",
    display:"flex", flexDirection:"column", padding:"16px", gap:16, overflowY:"auto",
    transition:"width 0.2s, min-width 0.2s, padding 0.2s" },
  sideHidden: { width:0, minWidth:0, padding:0, overflow:"hidden" },

  section: { display:"flex", flexDirection:"column", gap:8 },
  sectionTitle: { fontSize:10, fontWeight:700, color:"rgba(255,255,255,0.3)",
    textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:2 },

  keyRow: { display:"flex", alignItems:"center", gap:8 },
  dot: { width:7, height:7, borderRadius:"50%", flexShrink:0 },
  keyInput: { flex:1, padding:"8px 10px", background:"rgba(255,255,255,0.04)", border:"1px solid",
    borderRadius:8, color:"#DDE6F5", fontSize:12, outline:"none", minWidth:0 },
  keysOk: { fontSize:11, color:"#22C55E", textAlign:"center" },

  micBtn: { padding:"11px", borderRadius:10, border:"1px solid rgba(255,255,255,0.1)",
    background:"rgba(255,255,255,0.04)", color:"#DDE6F5", cursor:"pointer", fontSize:13,
    fontWeight:600, display:"flex", alignItems:"center", justifyContent:"center", gap:8 },
  micBtnOn: { background:"rgba(239,68,68,0.1)", border:"1px solid rgba(239,68,68,0.3)", color:"#EF4444" },
  micHint: { fontSize:11, color:"rgba(255,255,255,0.35)", textAlign:"center" },

  debateBtn: { padding:"12px", borderRadius:10, border:"none",
    background:"linear-gradient(135deg,#3B82F6,#6366F1)", color:"#fff",
    fontSize:13, fontWeight:700, cursor:"pointer", transition:"opacity 0.2s" },
  errBox: { fontSize:11, color:"#EF4444", background:"rgba(239,68,68,0.08)",
    border:"1px solid rgba(239,68,68,0.2)", borderRadius:8, padding:"7px 10px", lineHeight:1.5 },

  dlBtn: { padding:"9px", borderRadius:8, border:"1px solid rgba(99,102,241,0.3)",
    background:"rgba(99,102,241,0.1)", color:"#818CF8", cursor:"pointer", fontSize:12, fontWeight:600 },
  resetBtn: { padding:"8px", borderRadius:8, border:"1px solid rgba(255,255,255,0.07)",
    background:"transparent", color:"rgba(255,255,255,0.35)", cursor:"pointer", fontSize:12 },
  privacyNote: { fontSize:10, color:"rgba(255,255,255,0.2)", textAlign:"center", lineHeight:1.6 },

  main: { flex:1, display:"flex", flexDirection:"column", overflow:"hidden" },
  panel: { flex:1, overflow:"hidden", display:"flex", flexDirection:"column" },

  empty: { flex:1, display:"flex", flexDirection:"column", alignItems:"center",
    justifyContent:"center", gap:12, padding:40 },
  emptyIcon: { fontSize:44, opacity:0.35 },
  emptyTitle: { fontSize:15, color:"rgba(255,255,255,0.35)", textAlign:"center" },
  emptySub: { fontSize:12, color:"rgba(255,255,255,0.2)", textAlign:"center" },

  txWrap: { flex:1, overflowY:"auto", padding:"20px 24px", display:"flex", flexDirection:"column", gap:10 },
  txLine: { display:"flex", gap:12, alignItems:"flex-start" },
  txTime: { fontSize:11, color:"rgba(255,255,255,0.22)", whiteSpace:"nowrap", paddingTop:3, minWidth:72 },
  txText: { fontSize:15, lineHeight:1.75, color:"#C8D8EE" },
  waveRow: { display:"flex", alignItems:"center", gap:5, paddingTop:8 },
  waveTxt: { fontSize:11, color:"rgba(255,255,255,0.25)", marginLeft:6 },

  loadWrap: { flex:1, display:"flex", alignItems:"center", justifyContent:"center" },
  loadCard: { textAlign:"center", padding:"52px 40px", background:"rgba(255,255,255,0.03)",
    border:"1px solid rgba(255,255,255,0.07)", borderRadius:22, maxWidth:340 },
  floatRow: { display:"flex", justifyContent:"center", gap:14, marginBottom:22, fontSize:28 },
  loadTitle: { fontSize:19, fontWeight:700, marginBottom:10 },
  loadMsg: { fontSize:13, color:"rgba(255,255,255,0.38)", lineHeight:1.6, minHeight:40 },
  loadBars: { display:"flex", justifyContent:"center", gap:6, marginTop:18 },

  scrollWrap: { flex:1, overflowY:"auto", padding:"20px 24px", display:"flex", flexDirection:"column", gap:28 },
  roundBlock: {},
  roundHead: { display:"flex", alignItems:"center", gap:10, marginBottom:12 },
  roundBadge: { padding:"3px 12px", borderRadius:20, background:"rgba(99,102,241,0.15)",
    border:"1px solid rgba(99,102,241,0.3)", color:"#818CF8", fontSize:12, fontWeight:700 },
  consBadge: { padding:"3px 12px", borderRadius:20, fontSize:12, fontWeight:600 },
  aiGrid: { display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12 },
  aiCard: { borderRadius:14, padding:16 },
  aiHead: { display:"flex", alignItems:"center", gap:7, marginBottom:10 },
  aiDot: { width:7, height:7, borderRadius:"50%" },
  aiName: { fontWeight:700, fontSize:13 },
  posBadge: { marginLeft:"auto", padding:"2px 9px", borderRadius:10, fontSize:11, fontWeight:700 },
  reasoning: { fontSize:12, lineHeight:1.7, color:"rgba(255,255,255,0.65)", marginBottom:8 },
  summaryLine: { fontSize:11, color:"rgba(255,255,255,0.4)", borderTop:"1px solid", paddingTop:7,
    marginBottom:7, lineHeight:1.5 },
  agreedTag: { fontSize:11, fontWeight:600 },

  finalCard: { background:"rgba(99,102,241,0.07)", border:"1px solid rgba(99,102,241,0.22)",
    borderRadius:20, padding:"32px 28px" },
  finalTop: { textAlign:"center", marginBottom:24 },
  finalEmoji: { fontSize:40, marginBottom:8 },
  finalTitle: { fontSize:22, fontWeight:900, letterSpacing:"-0.03em",
    background:"linear-gradient(135deg,#fff,rgba(255,255,255,0.5))",
    WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" },
  finalSub: { fontSize:13, color:"rgba(255,255,255,0.3)", marginTop:6 },
  finalRows: { display:"flex", flexDirection:"column", gap:10, marginBottom:16 },
  finalRow: { display:"flex", justifyContent:"space-between", alignItems:"center",
    background:"rgba(255,255,255,0.04)", borderRadius:9, padding:"10px 14px" },
  finalLabel: { fontSize:12, color:"rgba(255,255,255,0.4)" },
  finalVal: { fontSize:16, fontWeight:700, color:"#818CF8" },
  conclusionBox: { textAlign:"center", fontSize:13, color:"rgba(255,255,255,0.45)",
    fontStyle:"italic", lineHeight:1.7, padding:"10px 0 16px" },
  dlBtnBig: { width:"100%", padding:"13px", borderRadius:11,
    border:"1px solid rgba(99,102,241,0.35)", background:"rgba(99,102,241,0.12)",
    color:"#818CF8", fontSize:14, fontWeight:700, cursor:"pointer" },

  roundSummary: { background:"rgba(255,255,255,0.02)", border:"1px solid rgba(255,255,255,0.06)",
    borderRadius:14, padding:"18px 22px" },
  summaryTitle: { fontSize:10, fontWeight:700, color:"rgba(255,255,255,0.3)",
    textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:12 },
  summaryRow: { display:"flex", alignItems:"center", gap:14, padding:"8px 0",
    borderBottom:"1px solid rgba(255,255,255,0.04)", fontSize:13 },
  summaryR: { width:26, fontWeight:700, color:"#818CF8" },
  summaryDetail: { marginLeft:"auto", fontSize:11, color:"rgba(255,255,255,0.25)" },
};

const css = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #080C14; overflow: hidden; }

.fadeIn { animation: fi 0.35s ease forwards; }
@keyframes fi { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }

.txLine { animation: fi 0.25s ease forwards; }

.recDot { display:inline-block; width:8px; height:8px; border-radius:50%;
  background:#EF4444; animation: blink 1s ease-in-out infinite; }
@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.15} }

.wave { width:3px; height:14px; border-radius:3px; background:rgba(56,189,248,0.7);
  animation: wave 0.9s ease-in-out infinite; }
.wave:nth-child(2) { animation-delay:0.15s; height:20px; }
.wave:nth-child(3) { animation-delay:0.3s; }
.wave:nth-child(4) { animation-delay:0.45s; height:10px; }
@keyframes wave { 0%,100%{transform:scaleY(0.3);opacity:0.3} 50%{transform:scaleY(1);opacity:1} }

.floatE { display:inline-block; animation: floatY 1.3s ease-in-out infinite; }
@keyframes floatY { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }

.lBar { width:4px; height:20px; border-radius:4px; background:rgba(99,102,241,0.7);
  animation: pulse 0.85s ease-in-out infinite; }
@keyframes pulse { 0%,100%{transform:scaleY(0.3);opacity:0.3} 50%{transform:scaleY(1);opacity:1} }

input:focus { box-shadow: 0 0 0 2px rgba(99,102,241,0.2) !important; }
::-webkit-scrollbar { width:4px; }
::-webkit-scrollbar-track { background:transparent; }
::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.1); border-radius:4px; }

@media (max-width:700px) {
  .aiGrid { grid-template-columns: 1fr !important; }
}
`;
