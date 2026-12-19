"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

const API = (process.env.NEXT_PUBLIC_API_BASE_URL || "https://goalvibe.onrender.com").replace(/\/$/, "");
type EventRow = { id:string; sport:string; league:string; date:string; homeName:string; awayName:string; homeScore:number|null; awayScore:number|null; statusShort:string; minute?:string; isLive:boolean; isFinished:boolean; isUpcoming:boolean; notes?:string };
const emptyForm = { sport:"football", league:"", date:"", homeName:"", awayName:"", homeScore:"", awayScore:"", status:"NS", minute:"", notes:"" };

export default function ManualSportsAdminPage() {
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");\n  const [otp,setOtp] = useState("");
  const [token,setToken] = useState("");
  const [events,setEvents] = useState<EventRow[]>([]);
  const [form,setForm] = useState(emptyForm);
  const [editing,setEditing] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");

  const request = useCallback(async (path:string, init:RequestInit = {}) => {
    const response = await fetch(API + path, { ...init, headers:{ "Content-Type":"application/json", ...(token ? { Authorization:"Bearer "+token } : {}), ...(init.headers || {}) } });
    const data = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message || data.error || "Request failed ("+response.status+")");
    return data;
  },[token]);

  const loadEvents = useCallback(async () => {
    const data = await request("/admin/sports/events");
    setEvents(data.events || []);
  },[request]);

  useEffect(()=>{ if(token) loadEvents().catch(e=>setError(e.message)); },[token,loadEvents]);

  async function login(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(API+"/auth/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password,otp})});
      const data = await response.json();
      if(!response.ok || !data.token) throw new Error(data.message || "Administrator sign-in failed.");
      setToken(data.token); setPassword(""); setOtp(""); setMessage("Administrator session established in this browser tab.");
    } catch(err) { setError(err instanceof Error ? err.message : "Sign-in failed."); }
    finally { setBusy(false); }
  }

  async function saveEvent(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const payload = { ...form, date:new Date(form.date).toISOString(), homeScore:form.homeScore===""?null:Number(form.homeScore), awayScore:form.awayScore===""?null:Number(form.awayScore), statusShort:form.status };
      await request(editing ? "/admin/sports/events/"+editing : "/admin/sports/events",{method:editing?"PUT":"POST",body:JSON.stringify(payload)});
      setForm(emptyForm); setEditing(null); await loadEvents(); setMessage(editing?"Manual fixture updated.":"Manual fixture created.");
    } catch(err) { setError(err instanceof Error ? err.message : "Could not save fixture."); }
    finally { setBusy(false); }
  }

  function editEvent(row:EventRow) {
    setEditing(row.id);
    setForm({sport:row.sport.toLowerCase(),league:row.league,date:new Date(row.date).toISOString().slice(0,16),homeName:row.homeName,awayName:row.awayName,homeScore:row.homeScore==null?"":String(row.homeScore),awayScore:row.awayScore==null?"":String(row.awayScore),status:row.statusShort,minute:row.minute||"",notes:row.notes||""});
    window.scrollTo({top:0,behavior:"smooth"});
  }

  async function deleteEvent(id:string) {
    if(!window.confirm("Delete this manually managed fixture?")) return;
    setBusy(true); setError(""); setMessage("");
    try { await request("/admin/sports/events/"+id,{method:"DELETE"}); await loadEvents(); setMessage("Manual fixture deleted."); }
    catch(err) { setError(err instanceof Error ? err.message : "Delete failed."); }
    finally { setBusy(false); }
  }

  async function logout() { try { await request("/auth/logout",{method:"POST"}); } catch {} setToken(""); setEvents([]); setEditing(null); setForm(emptyForm); setMessage("Signed out. The in-memory administrator token has been cleared."); }

  return <main className="container" style={{padding:"32px 0 64px"}}>
    <Link href="/admin" className="muted">← Control Room</Link>
    <p style={{color:"#75a9ff",fontSize:12,fontWeight:700,letterSpacing:2,margin:"24px 0 8px"}}>SPORTS DATA OPERATIONS</p>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><h1 style={{fontSize:"clamp(27px,4vw,38px)",margin:"0 0 7px"}}>Manual fixtures & score corrections</h1><p className="muted">Create, update and remove admin-managed sports records. Changes are audited and merged into the public sports feed.</p></div>{token&&<button className="pill" onClick={logout}>Sign out</button>}</div>
    {message&&<p className="panel" style={{padding:12,color:"#8de0b2"}}>{message}</p>}
    {error&&<p className="panel" style={{padding:12,color:"#ff9d9d"}}>{error}</p>}
    {!token ? <form onSubmit={login} className="panel" style={{padding:20,maxWidth:520,marginTop:20,display:"grid",gap:12}}>
      <h2 style={{margin:0,fontSize:18}}>Administrator sign-in</h2><p className="muted" style={{fontSize:13,margin:0}}>The access token stays in memory for this tab and is not written to local storage.</p>
      <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" style={inputStyle}/></label>
      <label>Password<input required type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" style={inputStyle}/></label>\n      <label>Authenticator code<input required inputMode="numeric" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value)} style={inputStyle}/></label>
      <button className="pill" disabled={busy} type="submit">{busy?"Signing in…":"Sign in securely"}</button>
    </form> : <>
      <form onSubmit={saveEvent} className="panel" style={{padding:20,marginTop:20}}>
        <h2 style={{fontSize:18,marginTop:0}}>{editing?"Edit manual fixture":"Add fixture manually"}</h2>
        <div style={gridStyle}>
          <label>Sport<select value={form.sport} onChange={e=>setForm({...form,sport:e.target.value})} style={inputStyle}>{["football","basketball","hockey","tennis","cricket","rugby","baseball","volleyball","handball","other"].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
          <label>Competition / league<input required value={form.league} onChange={e=>setForm({...form,league:e.target.value})} style={inputStyle}/></label>
          <label>Kick-off date & time<input required type="datetime-local" value={form.date} onChange={e=>setForm({...form,date:e.target.value})} style={inputStyle}/></label>
          <label>Match status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})} style={inputStyle}>{["NS","1H","HT","2H","ET","P","FT","AET","PEN","PST","CANC","SUSP","INT"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Home team / player<input required value={form.homeName} onChange={e=>setForm({...form,homeName:e.target.value})} style={inputStyle}/></label>
          <label>Away team / player<input required value={form.awayName} onChange={e=>setForm({...form,awayName:e.target.value})} style={inputStyle}/></label>
          <label>Home score<input type="number" min="0" max="99" value={form.homeScore} onChange={e=>setForm({...form,homeScore:e.target.value})} style={inputStyle}/></label>
          <label>Away score<input type="number" min="0" max="99" value={form.awayScore} onChange={e=>setForm({...form,awayScore:e.target.value})} style={inputStyle}/></label>
          <label>Match minute<input value={form.minute} onChange={e=>setForm({...form,minute:e.target.value})} placeholder="e.g. 67'" style={inputStyle}/></label>
          <label style={{gridColumn:"1 / -1"}}>Admin note<textarea rows={2} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} style={inputStyle}/></label>
        </div>
        <div style={{display:"flex",gap:10,marginTop:16,flexWrap:"wrap"}}><button className="pill" type="submit" disabled={busy}>{busy?"Saving…":editing?"Save changes":"Add fixture"}</button>{editing&&<button className="pill" type="button" onClick={()=>{setEditing(null);setForm(emptyForm)}}>Cancel edit</button>}</div>
      </form>
      <section style={{marginTop:24}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}><h2 style={{fontSize:19}}>Manual events ({events.length})</h2><button className="pill" onClick={()=>loadEvents().catch(e=>setError(e.message))}>Refresh</button></div>
        <div className="panel" style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:650,fontSize:13}}><thead><tr style={{textAlign:"left"}}>{["Fixture","Competition","Kick-off","Score","Status","Actions"].map(x=><th key={x} style={{padding:12}}>{x}</th>)}</tr></thead><tbody>{events.map(row=><tr key={row.id} style={{borderTop:"1px solid #1d3047"}}><td style={{padding:12}}>{row.homeName} – {row.awayName}<small style={{display:"block",color:"#8298b4"}}>{row.sport}</small></td><td style={{padding:12}}>{row.league}</td><td style={{padding:12}}>{new Date(row.date).toLocaleString()}</td><td style={{padding:12}}>{row.homeScore??"–"} : {row.awayScore??"–"}</td><td style={{padding:12}}>{row.statusShort}</td><td style={{padding:12,whiteSpace:"nowrap"}}><button className="pill" onClick={()=>editEvent(row)}>Edit</button> <button className="pill" onClick={()=>deleteEvent(row.id)} disabled={busy}>Delete</button></td></tr>)}</tbody></table>{events.length===0&&<p className="muted" style={{padding:14}}>No manual fixtures have been added.</p>}</div>
      </section>
    </>}
  </main>;
}

const inputStyle:React.CSSProperties={display:"block",width:"100%",marginTop:6,padding:"10px 11px",borderRadius:9,border:"1px solid #29415f",background:"#09182d",color:"#f4f8ff",font:"inherit"};
const gridStyle:React.CSSProperties={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:13};
