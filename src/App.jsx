import { useState, useEffect, useRef } from "react";

// ─── CONSTANTS ───────────────────────────────────────────────────────────────
const CATEGORIES = [
  { name: "Science & Nature", id: 17, emoji: "🔬" },
  { name: "History",          id: 23, emoji: "📜" },
  { name: "Geography",        id: 22, emoji: "🌍" },
  { name: "Pop Culture",      id: 26, emoji: "🎬" },
  { name: "Sports",           id: 21, emoji: "⚽" },
  { name: "Technology",       id: 18, emoji: "💻" },
];
const TODAY = new Date().toISOString().split("T")[0];

// ─── STORAGE ─────────────────────────────────────────────────────────────────
const storage = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function decodeHTML(str) {
  const txt = document.createElement("textarea");
  txt.innerHTML = str;
  return txt.value;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── SUB-COMPONENTS ───────────────────────────────────────────────────────────
const AD = ({ label, h = 60 }) => (
  <div style={{ width:"100%", height:h, background:"rgba(255,255,255,0.03)", border:"1px dashed rgba(255,255,255,0.12)", borderRadius:10, display:"flex", alignItems:"center", justifyContent:"center", color:"rgba(255,255,255,0.25)", fontSize:11, letterSpacing:"0.12em", fontFamily:"'Space Mono',monospace", textTransform:"uppercase" }}>
    📢 {label}
  </div>
);

const Dots = () => (
  <div style={{ display:"flex", gap:8, justifyContent:"center", padding:"24px 0" }}>
    {[0,1,2].map(i=>(
      <div key={i} style={{ width:10, height:10, borderRadius:"50%", background:"#00FFB2", animation:`db 0.8s ease ${i*0.15}s infinite alternate` }}/>
    ))}
    <style>{`@keyframes db{from{opacity:.2;transform:scale(.8)}to{opacity:1;transform:scale(1.3)}}`}</style>
  </div>
);

const Ring = ({ val, max, size=60 }) => {
  const r=24, circ=2*Math.PI*r, prog=(val/max)*circ;
  return (
    <svg width={size} height={size} viewBox="0 0 60 60">
      <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4"/>
      <circle cx="30" cy="30" r={r} fill="none" stroke="#00FFB2" strokeWidth="4"
        strokeDasharray={`${prog} ${circ}`} strokeLinecap="round" transform="rotate(-90 30 30)"
        style={{transition:"stroke-dasharray .4s ease"}}/>
      <text x="30" y="35" textAnchor="middle" fill="#fff" fontSize="13" fontFamily="'Space Mono',monospace" fontWeight="bold">{val}</text>
    </svg>
  );
};

function buildShareText(name, score, category, isDaily) {
  const pct = Math.round((score/10)*100);
  const bar = "█".repeat(score) + "░".repeat(10-score);
  return `⚡ QuizBlitz${isDaily?" Daily Challenge":""}\n\n${name} scored ${score}/10 in ${category}!\n${bar} ${pct}%\n\n🎮 Play at quizblitz.vercel.app`;
}

function useMidnightCountdown() {
  const [timeStr, setTimeStr] = useState("");
  useEffect(()=>{
    const tick = () => {
      const now = new Date();
      const midnight = new Date(now); midnight.setHours(24,0,0,0);
      const diff = midnight - now;
      const h = String(Math.floor(diff/3600000)).padStart(2,"0");
      const m = String(Math.floor((diff%3600000)/60000)).padStart(2,"0");
      const s = String(Math.floor((diff%60000)/1000)).padStart(2,"0");
      setTimeStr(`${h}:${m}:${s}`);
    };
    tick(); const id = setInterval(tick,1000); return ()=>clearInterval(id);
  },[]);
  return timeStr;
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen]           = useState("home");
  const [mode, setMode]               = useState(null);
  const [category, setCategory]       = useState(null);
  const [questions, setQuestions]     = useState([]);
  const [current, setCurrent]         = useState(0);
  const [selected, setSelected]       = useState(null);
  const [score, setScore]             = useState(0);
  const [answers, setAnswers]         = useState([]);
  const [timeLeft, setTimeLeft]       = useState(15);
  const [streak, setStreak]           = useState(()=>storage.get("streak")||0);
  const [nameInput, setNameInput]     = useState(()=>storage.get("playerName")||"");
  const [leaderboard, setLeaderboard] = useState(()=>storage.get("leaderboard")||[
    {name:"TriviaMaster",score:9,category:"Science & Nature",date:TODAY,daily:false},
    {name:"QuizKing",score:8,category:"History",date:TODAY,daily:false},
    {name:"BrainBox",score:10,category:"Technology",date:TODAY,daily:true},
  ]);
  const [dailyDone, setDailyDone]   = useState(()=>storage.get("dailyDate")===TODAY);
  const [dailyScore, setDailyScore] = useState(()=>storage.get("dailyScore")||null);
  const [error, setError]           = useState(null);
  const [shareMsg, setShareMsg]     = useState(null);
  const [copied, setCopied]         = useState(false);
  const [animIn, setAnimIn]         = useState(false);
  const timerRef = useRef(null);
  const midnight = useMidnightCountdown();

  useEffect(()=>{ setAnimIn(false); const t=setTimeout(()=>setAnimIn(true),30); return()=>clearTimeout(t); },[screen]);

  const hasAnswered = selected !== null;

  useEffect(()=>{
    if(screen!=="quiz"||hasAnswered) return;
    if(timeLeft===0){ handleAnswer(null); return; }
    timerRef.current=setTimeout(()=>setTimeLeft(t=>t-1),1000);
    return()=>clearTimeout(timerRef.current);
  },[screen,timeLeft,hasAnswered]);

  // ── fetch from Open Trivia DB (100% free, no key needed) ──
  const fetchQuestions = async (cat, isDaily=false) => {
    setScreen("loading"); setError(null);
    try {
      // For daily mode use category 9 (General Knowledge), otherwise use selected category id
      const catId = isDaily ? 9 : cat.id;
      const url = `https://opentdb.com/api.php?amount=10&category=${catId}&type=multiple`;
      const res = await fetch(url);
      const data = await res.json();
      if(data.response_code !== 0) throw new Error("No questions returned");

      // Format questions to match our app structure
      const formatted = data.results.map(q => {
        const correct = decodeHTML(q.correct_answer);
        const allOptions = shuffle([correct, ...q.incorrect_answers.map(decodeHTML)]);
        const labels = ["A","B","C","D"];
        const answerLabel = labels[allOptions.indexOf(correct)];
        return {
          question: decodeHTML(q.question),
          options: allOptions.map((opt, i) => `${labels[i]}. ${opt}`),
          answer: answerLabel,
        };
      });

      setQuestions(formatted); setCurrent(0); setScore(0); setAnswers([]);
      setSelected(null); setTimeLeft(15); setScreen("quiz");
    } catch(e) {
      setError("Couldn't load questions — please check your internet and retry.");
      setScreen(isDaily?"home":"category");
    }
  };

  const handleAnswer = (choice) => {
    clearTimeout(timerRef.current);
    const q = questions[current];
    const isCorrect = choice === q.answer;
    setSelected(choice||"TIMEOUT");
    if(isCorrect){ const ns=streak+1; setStreak(ns); storage.set("streak",ns); setScore(s=>s+1); }
    else { setStreak(0); storage.set("streak",0); }
    const newAnswers = [...answers, {question:q.question, selected:choice, correct:q.answer, isCorrect}];
    setAnswers(newAnswers);
    setTimeout(()=>{
      if(current+1<questions.length){ setCurrent(c=>c+1); setSelected(null); setTimeLeft(15); }
      else {
        const finalScore = newAnswers.filter(a=>a.isCorrect).length;
        if(mode==="daily"){ setDailyDone(true); setDailyScore(finalScore); storage.set("dailyDate",TODAY); storage.set("dailyScore",finalScore); }
        storage.set("lastPlayed",TODAY);
        setScreen("result");
      }
    },1200);
  };

  const submitScore = () => {
    const name = nameInput.trim()||"Anonymous";
    storage.set("playerName",name);
    const finalScore = answers.filter(a=>a.isCorrect).length;
    const catName = mode==="daily"?"General Knowledge":category.name;
    const entry = {name, score:finalScore, category:catName, date:TODAY, daily:mode==="daily"};
    const updated = [...leaderboard, entry].sort((a,b)=>b.score-a.score).slice(0,20);
    setLeaderboard(updated); storage.set("leaderboard",updated);
    setShareMsg(buildShareText(name, finalScore, catName, mode==="daily"));
    setScreen("leaderboard");
  };

  const handleShare = async () => {
    if(navigator.share){ try{ await navigator.share({title:"QuizBlitz",text:shareMsg}); return; }catch{} }
    try{ await navigator.clipboard.writeText(shareMsg); setCopied(true); setTimeout(()=>setCopied(false),2500); }catch{}
  };

  const S = {
    wrap: { minHeight:"100vh", background:"#07090F", color:"#fff", fontFamily:"'Space Mono',monospace", display:"flex", flexDirection:"column", alignItems:"center", paddingBottom:48, overflow:"hidden", opacity:animIn?1:0, transform:animIn?"translateY(0)":"translateY(12px)", transition:"opacity .35s ease,transform .35s ease" },
    glow: { position:"fixed", top:-200, left:"50%", transform:"translateX(-50%)", width:500, height:500, background:"radial-gradient(circle,rgba(0,255,178,.09) 0%,transparent 70%)", pointerEvents:"none", zIndex:0 },
    hdr: { width:"100%", maxWidth:440, padding:"16px 20px 14px", display:"flex", justifyContent:"space-between", alignItems:"center", borderBottom:"1px solid rgba(255,255,255,.06)", position:"relative", zIndex:1 },
    logo: { fontSize:13, fontWeight:700, letterSpacing:".18em", color:"#00FFB2", textTransform:"uppercase" },
    box: { width:"100%", maxWidth:440, padding:"0 20px", position:"relative", zIndex:1 },
    h1: { fontSize:42, fontFamily:"'Bebas Neue',cursive", letterSpacing:".03em", lineHeight:1, background:"linear-gradient(135deg,#fff 0%,#00FFB2 100%)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" },
    card: { background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", borderRadius:16, padding:"18px 20px", marginBottom:12, cursor:"pointer", display:"flex", alignItems:"center", gap:14, transition:"all .2s ease" },
    btn: { width:"100%", background:"linear-gradient(135deg,#00FFB2,#00C887)", border:"none", borderRadius:12, padding:"15px", color:"#07090F", fontSize:14, fontWeight:700, fontFamily:"'Space Mono',monospace", cursor:"pointer", letterSpacing:".08em", textTransform:"uppercase" },
    ghost: { width:"100%", background:"transparent", border:"1px solid rgba(255,255,255,.14)", borderRadius:12, padding:"13px", color:"rgba(255,255,255,.55)", fontSize:13, fontFamily:"'Space Mono',monospace", cursor:"pointer" },
    input: { width:"100%", background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,255,255,.12)", borderRadius:10, padding:"13px 16px", color:"#fff", fontSize:13, fontFamily:"'Space Mono',monospace", boxSizing:"border-box", outline:"none" },
    optBtn: (st) => ({ width:"100%", background:st==="correct"?"rgba(0,255,178,.15)":st==="wrong"?"rgba(255,68,68,.15)":"rgba(255,255,255,.04)", border:`1px solid ${st==="correct"?"rgba(0,255,178,.6)":st==="wrong"?"rgba(255,68,68,.5)":"rgba(255,255,255,.1)"}`, borderRadius:12, padding:"14px 16px", color:"#fff", fontSize:13, cursor:hasAnswered?"default":"pointer", textAlign:"left", fontFamily:"'Space Mono',monospace", display:"flex", alignItems:"center", gap:12, transition:"all .15s ease", marginBottom:10 }),
    badge: (gold=false) => ({ background:`rgba(${gold?"255,184,0":"0,255,178"},.1)`, border:`1px solid rgba(${gold?"255,184,0":"0,255,178"},.3)`, borderRadius:20, padding:"4px 12px", fontSize:11, color:gold?"#FFB800":"#00FFB2" }),
  };

  const optState = (label) => {
    if(!hasAnswered) return null;
    const q=questions[current];
    if(label===q?.answer) return "correct";
    if(label===selected&&label!==q?.answer) return "wrong";
    return "dim";
  };
  const timerColor = timeLeft<=5?"#FF4444":timeLeft<=10?"#FFB800":"#00FFB2";
  const finalScore = answers.filter(a=>a.isCorrect).length;
  const pct = Math.round((finalScore/10)*100);
  const grade = pct>=90?"🏆 Legendary":pct>=70?"🌟 Great Job":pct>=50?"👍 Not Bad":"📚 Keep Practicing";

  // ═══ HOME ═══
  if(screen==="home") return (
    <div style={S.wrap}>
      <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Bebas+Neue&display=swap" rel="stylesheet"/>
      <div style={S.glow}/>
      <div style={S.hdr}>
        <span style={S.logo}>⚡ QuizBlitz</span>
        <span style={S.badge(true)}>🔥 {streak} streak</span>
      </div>
      <div style={{...S.box, paddingTop:24}}>
        <AD label="Banner Ad — 320×50 AdSense" h={52}/>
        <div style={{ margin:"24px 0 16px", background:"linear-gradient(135deg,rgba(0,255,178,.1),rgba(0,200,135,.05))", border:"1px solid rgba(0,255,178,.3)", borderRadius:20, padding:"22px 20px", position:"relative", overflow:"hidden" }}>
          <div style={{ position:"absolute", right:-20, top:-20, fontSize:80, opacity:.07 }}>📅</div>
          <div style={{ fontSize:11, color:"#00FFB2", letterSpacing:".15em", marginBottom:6 }}>DAILY CHALLENGE · {TODAY}</div>
          <h2 style={{ fontFamily:"'Bebas Neue',cursive", fontSize:28, margin:"0 0 4px", color:"#fff" }}>
            {dailyDone?`You scored ${dailyScore}/10 today!`:"Today's Quiz is Live!"}
          </h2>
          <p style={{ fontSize:12, color:"rgba(255,255,255,.45)", margin:"0 0 16px" }}>
            {dailyDone?`Next challenge in ${midnight} ⏳`:"General Knowledge — compete against everyone!"}
          </p>
          {!dailyDone
            ? <button style={S.btn} onClick={()=>{ setMode("daily"); setCategory(null); fetchQuestions(null,true); }}>Play Daily Challenge →</button>
            : <div style={{ display:"flex", gap:10 }}>
                <button style={{...S.ghost,flex:1}} onClick={()=>setScreen("leaderboard")}>🏆 Leaderboard</button>
                <button style={{...S.ghost,flex:1}} onClick={()=>{ setMode("practice"); setScreen("category"); }}>Practice</button>
              </div>
          }
        </div>
        <p style={{ fontSize:11, color:"rgba(255,255,255,.3)", letterSpacing:".1em", margin:"20px 0 10px", textTransform:"uppercase" }}>Or practice any category</p>
        <button style={S.ghost} onClick={()=>{ setMode("practice"); setScreen("category"); }}>🎮 Practice Mode — Pick a Category</button>
        <button style={{...S.ghost,marginTop:10}} onClick={()=>setScreen("leaderboard")}>🏆 View Leaderboard</button>
        <div style={{ marginTop:20, display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:10, textAlign:"center" }}>
          {[["10","Questions"],["15s","Per Q"],["6","Topics"]].map(([v,l])=>(
            <div key={l} style={{ background:"rgba(255,255,255,.04)", borderRadius:12, padding:"14px 6px" }}>
              <div style={{ fontSize:22, fontWeight:700, color:"#00FFB2", fontFamily:"'Bebas Neue',cursive" }}>{v}</div>
              <div style={{ fontSize:10, color:"rgba(255,255,255,.35)", letterSpacing:".08em" }}>{l}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop:16 }}><AD label="Bottom Banner Ad" h={52}/></div>
      </div>
    </div>
  );

  // ═══ CATEGORY ═══
  if(screen==="category") return (
    <div style={S.wrap}>
      <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Bebas+Neue&display=swap" rel="stylesheet"/>
      <div style={S.glow}/>
      <div style={S.hdr}>
        <button onClick={()=>setScreen("home")} style={{ background:"none", border:"none", color:"rgba(255,255,255,.5)", cursor:"pointer", fontFamily:"'Space Mono',monospace", fontSize:12 }}>← Back</button>
        <span style={S.logo}>⚡ QuizBlitz</span>
        <span style={{ width:60 }}/>
      </div>
      <div style={{...S.box, paddingTop:28}}>
        <h2 style={{...S.h1, fontSize:34, marginBottom:4}}>Choose Category</h2>
        <p style={{ fontSize:11, color:"rgba(255,255,255,.3)", letterSpacing:".1em", marginBottom:20 }}>THOUSANDS OF REAL TRIVIA QUESTIONS</p>
        {error&&<div style={{ background:"rgba(255,68,68,.1)", border:"1px solid rgba(255,68,68,.3)", borderRadius:10, padding:12, marginBottom:14, fontSize:12, color:"#FF8888" }}>{error}</div>}
        {CATEGORIES.map(cat=>(
          <div key={cat.id} style={S.card}
            onMouseEnter={e=>{e.currentTarget.style.background="rgba(0,255,178,.06)";e.currentTarget.style.borderColor="rgba(0,255,178,.25)";}}
            onMouseLeave={e=>{e.currentTarget.style.background="rgba(255,255,255,.04)";e.currentTarget.style.borderColor="rgba(255,255,255,.08)";}}
            onClick={()=>{ setCategory(cat); fetchQuestions(cat,false); }}>
            <span style={{ fontSize:28 }}>{cat.emoji}</span>
            <div><div style={{ fontWeight:700, fontSize:14 }}>{cat.name}</div><div style={{ fontSize:11, color:"rgba(255,255,255,.35)", marginTop:2 }}>10 questions · free trivia database</div></div>
            <span style={{ marginLeft:"auto", color:"rgba(255,255,255,.3)", fontSize:18 }}>›</span>
          </div>
        ))}
        <div style={{ marginTop:8 }}><AD label="Interstitial Ad Zone" h={52}/></div>
      </div>
    </div>
  );

  // ═══ LOADING ═══
  if(screen==="loading") return (
    <div style={{...S.wrap, justifyContent:"center"}}>
      <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Bebas+Neue&display=swap" rel="stylesheet"/>
      <div style={S.glow}/>
      <div style={{ textAlign:"center" }}>
        <div style={{ fontSize:56, marginBottom:16 }}>{mode==="daily"?"📅":category?.emoji||"🎯"}</div>
        <h2 style={{ fontFamily:"'Bebas Neue',cursive", fontSize:30, marginBottom:6 }}>Loading Questions…</h2>
        <p style={{ fontSize:11, color:"rgba(255,255,255,.35)", letterSpacing:".1em" }}>FETCHING YOUR QUIZ</p>
        <Dots/>
      </div>
    </div>
  );

  // ═══ QUIZ ═══
  if(screen==="quiz"&&questions.length>0) {
    const q=questions[current];
    return (
      <div style={S.wrap}>
        <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Bebas+Neue&display=swap" rel="stylesheet"/>
        <div style={S.glow}/>
        <div style={S.hdr}>
          <span style={{ fontSize:11, color:"rgba(255,255,255,.4)" }}>{mode==="daily"?"📅 DAILY":category?.name}</span>
          <span style={S.logo}>⚡ QuizBlitz</span>
          <span style={{ fontSize:11, color:"rgba(255,255,255,.4)" }}>{current+1}/10</span>
        </div>
        <div style={{...S.box, paddingTop:18}}>
          <div style={{ height:3, background:"rgba(255,255,255,.07)", borderRadius:2, marginBottom:18 }}>
            <div style={{ height:"100%", width:`${(current/10)*100}%`, background:"#00FFB2", borderRadius:2, transition:"width .3s ease" }}/>
          </div>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:18 }}>
            <div style={{ textAlign:"center" }}>
              <div style={{ fontSize:30, fontFamily:"'Bebas Neue',cursive", color:timerColor, transition:"color .3s", lineHeight:1 }}>{timeLeft}</div>
              <div style={{ fontSize:10, color:"rgba(255,255,255,.3)", letterSpacing:".1em" }}>SECS</div>
            </div>
            <Ring val={score} max={10}/>
            <div style={{ textAlign:"center" }}>
              <div style={{ fontSize:28, fontFamily:"'Bebas Neue',cursive", color:"#FFB800", lineHeight:1 }}>🔥{streak}</div>
              <div style={{ fontSize:10, color:"rgba(255,255,255,.3)", letterSpacing:".1em" }}>STREAK</div>
            </div>
          </div>
          <div style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", borderRadius:16, padding:"18px", marginBottom:18, minHeight:88 }}>
            <p style={{ fontSize:14, lineHeight:1.65, margin:0 }}>{q.question}</p>
          </div>
          {q.options.map((opt,i)=>{
            const lbl=["A","B","C","D"][i];
            const st=optState(lbl);
            return (
              <button key={lbl} style={S.optBtn(st)} onClick={()=>!hasAnswered&&handleAnswer(lbl)} disabled={hasAnswered}>
                <span style={{ background:st==="correct"?"#00FFB2":st==="wrong"?"#FF4444":"rgba(255,255,255,.1)", color:st==="correct"?"#07090F":"#fff", borderRadius:6, padding:"2px 8px", fontSize:11, fontWeight:700, minWidth:24, textAlign:"center" }}>{lbl}</span>
                <span style={{ fontSize:13 }}>{opt.substring(3)}</span>
                {st==="correct"&&<span style={{ marginLeft:"auto", color:"#00FFB2" }}>✓</span>}
                {st==="wrong"&&<span style={{ marginLeft:"auto", color:"#FF4444" }}>✗</span>}
              </button>
            );
          })}
          <div style={{ marginTop:10 }}><AD label="In-Game Banner Ad" h={50}/></div>
        </div>
      </div>
    );
  }

  // ═══ RESULT ═══
  if(screen==="result") return (
    <div style={S.wrap}>
      <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Bebas+Neue&display=swap" rel="stylesheet"/>
      <div style={S.glow}/>
      <div style={S.hdr}>
        <span style={S.logo}>⚡ QuizBlitz</span>
        <span style={S.badge()}>{mode==="daily"?"📅 Daily":category?.name}</span>
      </div>
      <div style={{...S.box, paddingTop:24, textAlign:"center"}}>
        <AD label="Post-Game Rewarded Ad Zone — Best CPM" h={60}/>
        <div style={{ margin:"28px 0 20px" }}>
          <div style={{ fontSize:70, fontFamily:"'Bebas Neue',cursive", background:"linear-gradient(135deg,#fff,#00FFB2)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent", lineHeight:1 }}>{finalScore}/10</div>
          <div style={{ fontSize:24, margin:"6px 0 2px" }}>{grade}</div>
          <div style={{ fontSize:12, color:"rgba(255,255,255,.4)" }}>{pct}% correct</div>
          {mode==="daily"&&<div style={{ marginTop:10, background:"rgba(0,255,178,.08)", border:"1px solid rgba(0,255,178,.2)", borderRadius:10, padding:"8px 16px", display:"inline-block", fontSize:12, color:"#00FFB2" }}>📅 Daily Complete! Next in {midnight}</div>}
        </div>
        <div style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.1)", borderRadius:14, padding:"16px", marginBottom:20, textAlign:"left" }}>
          <div style={{ fontSize:10, color:"rgba(255,255,255,.35)", letterSpacing:".12em", marginBottom:10 }}>SHARE YOUR SCORE</div>
          <pre style={{ fontFamily:"'Space Mono',monospace", fontSize:12, color:"rgba(255,255,255,.8)", margin:0, whiteSpace:"pre-wrap", lineHeight:1.7 }}>
            {buildShareText(nameInput||"You", finalScore, mode==="daily"?"General Knowledge":category?.name, mode==="daily")}
          </pre>
          <button style={{...S.btn, marginTop:14, background:copied?"rgba(0,255,178,.15)":"linear-gradient(135deg,#00FFB2,#00C887)", color:copied?"#00FFB2":"#07090F", border:copied?"1px solid rgba(0,255,178,.4)":"none"}} onClick={handleShare}>
            {copied?"✓ Copied to Clipboard!":"📤 Share Score"}
          </button>
        </div>
        <div style={{ textAlign:"left", marginBottom:20 }}>
          <div style={{ fontSize:10, color:"rgba(255,255,255,.35)", letterSpacing:".12em", marginBottom:12 }}>ANSWER REVIEW</div>
          {answers.map((a,i)=>(
            <div key={i} style={{ display:"flex", gap:10, alignItems:"flex-start", marginBottom:10, fontSize:12 }}>
              <span style={{ color:a.isCorrect?"#00FFB2":"#FF4444", fontSize:14, marginTop:1 }}>{a.isCorrect?"✓":"✗"}</span>
              <span style={{ color:"rgba(255,255,255,.6)", lineHeight:1.5 }}>{a.question}</span>
            </div>
          ))}
        </div>
        <div style={{ marginBottom:12 }}>
          <input value={nameInput} onChange={e=>setNameInput(e.target.value)} placeholder="Your name for leaderboard…" style={S.input}/>
        </div>
        <button style={S.btn} onClick={submitScore}>Submit to Leaderboard 🏆</button>
        <button style={{...S.ghost,marginTop:10}} onClick={()=>{ setMode("practice"); setScreen("category"); }}>Play Again</button>
        <button style={{...S.ghost,marginTop:10}} onClick={()=>setScreen("home")}>← Home</button>
      </div>
    </div>
  );

  // ═══ LEADERBOARD ═══
  if(screen==="leaderboard") return (
    <div style={S.wrap}>
      <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Bebas+Neue&display=swap" rel="stylesheet"/>
      <div style={S.glow}/>
      <div style={S.hdr}>
        <button onClick={()=>setScreen("home")} style={{ background:"none", border:"none", color:"rgba(255,255,255,.5)", cursor:"pointer", fontFamily:"'Space Mono',monospace", fontSize:12 }}>← Back</button>
        <span style={S.logo}>⚡ QuizBlitz</span>
        <span style={{ width:60 }}/>
      </div>
      <div style={{...S.box, paddingTop:28}}>
        <h2 style={{...S.h1, fontSize:36, marginBottom:4}}>🏆 Leaderboard</h2>
        <p style={{ fontSize:11, color:"rgba(255,255,255,.3)", letterSpacing:".1em", marginBottom:20 }}>TOP PLAYERS</p>
        <AD label="Leaderboard Banner Ad" h={52}/>
        <div style={{ marginTop:16 }}>
          {leaderboard.map((e,i)=>(
            <div key={i} style={{ display:"flex", alignItems:"center", gap:14, padding:"14px 16px", background:i===0?"rgba(0,255,178,.07)":"rgba(255,255,255,.03)", border:`1px solid ${i===0?"rgba(0,255,178,.2)":"rgba(255,255,255,.06)"}`, borderRadius:12, marginBottom:10 }}>
              <span style={{ fontSize:20, minWidth:28, textAlign:"center" }}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":`${i+1}.`}</span>
              <div style={{ flex:1 }}>
                <div style={{ fontWeight:700, fontSize:13, display:"flex", alignItems:"center", gap:6 }}>
                  {e.name}
                  {e.daily&&<span style={{ fontSize:10, color:"#00FFB2", background:"rgba(0,255,178,.1)", borderRadius:4, padding:"1px 6px" }}>DAILY</span>}
                </div>
                <div style={{ fontSize:10, color:"rgba(255,255,255,.3)" }}>{e.category} · {e.date}</div>
              </div>
              <div style={{ fontFamily:"'Bebas Neue',cursive", fontSize:26, color:i===0?"#00FFB2":"#fff" }}>{e.score}/10</div>
            </div>
          ))}
        </div>
        {shareMsg&&(
          <div style={{ marginTop:16, background:"rgba(0,255,178,.06)", border:"1px solid rgba(0,255,178,.2)", borderRadius:12, padding:16 }}>
            <div style={{ fontSize:11, color:"#00FFB2", letterSpacing:".1em", marginBottom:10 }}>SHARE YOUR RESULT</div>
            <button style={{...S.btn, background:copied?"rgba(0,255,178,.15)":"linear-gradient(135deg,#00FFB2,#00C887)", color:copied?"#00FFB2":"#07090F", border:copied?"1px solid rgba(0,255,178,.4)":"none"}} onClick={handleShare}>
              {copied?"✓ Copied!":"📤 Share My Score"}
            </button>
          </div>
        )}
        <button style={{...S.btn,marginTop:16}} onClick={()=>{ setMode("practice"); setScreen("category"); }}>Play Again →</button>
      </div>
    </div>
  );

  return null;
}
