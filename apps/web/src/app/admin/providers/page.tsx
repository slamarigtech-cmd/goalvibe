"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

const API=(process.env.NEXT_PUBLIC_API_BASE_URL||"https://goalvibe.onrender.com").replace(/\/$/,"");
type Provider={enabled:boolean;role:string};
type Config={primary:string;backups:string[];providers:Record<string,Provider>;updatedAt:string|null};
const labels:Record<string,string>={"sportscore":"SportScore","sportapi":"SportAPI.ai","espn":"ESPN","api-football":"API-Football","highlightly":"Highlightly","allsportsapi":"AllSportsAPI","football-data":"Football-Data.org","thesportsdb":"TheSportsDB","youtube":"YouTube","worldcup26":"World Cup 2026"};

export default function ProviderAdminPage(){
 const[email,setEmail]=useState("");const[password,setPassword]=useState("");const[token,setToken]=useState("");const[config,setConfig]=useState<Config|null>(null);const[busy,setBusy]=useState(false);const[error,setError]=useState("");const[message,setMessage]=useState("");
 const request=useCallback(async(path:string,init:RequestInit={})=>{const r=await fetch(API+path,{...init,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(init.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||"Request failed");return d;},[token]);
 const refresh=useCallback(async()=>{const d=await request("/admin/providers");setConfig(d);},[request]);
 useEffect(()=>{if(token)refresh().catch(e=>setError(e.message));},[token,refresh]);
 async function login(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await fetch(API+"/auth/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});const d=await r.json();if(!r.ok||!d.token)throw new Error(d.message||"Administrator sign-in failed.");setToken(d.token);setPassword("");setMessage("Signed in. Provider settings are loaded from the backend.");}catch(e){setError(e instanceof Error?e.message:"Sign-in failed.");}finally{setBusy(false);}}
 async function change(id:string,enabled:boolean,role:string){setBusy(true);setError("");setMessage("");try{await request("/admin/providers/"+encodeURIComponent(id),{method:"PUT",body:JSON.stringify({enabled,role})});await refresh();setMessage(labels[id]+" settings saved.");}catch(e){setError(e instanceof Error?e.message:"Provider update failed.");}finally{setBusy(false);}}
 async function choosePrimary(id:string){setBusy(true);setError("");setMessage("");try{const backups=(config?.backups||[]).filter(x=>x!==id);if(config?.primary&&config.primary!==id&&!backups.includes(config.primary))backups.unshift(config.primary);await request("/admin/providers/order",{method:"PUT",body:JSON.stringify({primary:id,backups})});await refresh();setMessage("Provider priority updated.");}catch(e){setError(e instanceof Error?e.message:"Could not update provider order.");}finally{setBusy(false);}}
 return <main className="container" style={{padding:"32px 0 64px"}}><Link href="/admin" className="muted">← Control Room</Link><p style={{color:"#75a9ff",fontSize:12,fontWeight:700,letterSpacing:2,margin:"24px 0 8px"}}>AUTOMATIC SPORTS INGESTION</p><h1 style={{fontSize:"clamp(27px,4vw,38px)",margin:"0 0 8px"}}>Provider operations</h1><p className="muted">Control the automatic sports data sources, enable or disable integrations and set provider priority.</p>
 {message&&<p className="panel" style={{padding:12,color:"#8de0b2"}}>{message}</p>}{error&&<p className="panel" style={{padding:12,color:"#ff9d9d"}}>{error}</p>}
 {!token?<form onSubmit={login} className="panel" style={{padding:20,maxWidth:520,marginTop:20,display:"grid",gap:12}}><h2 style={{margin:0,fontSize:18}}>Administrator sign-in</h2><label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} style={field}/></label><label>Password<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} style={field}/></label><button className="pill" type="submit" disabled={busy}>{busy?"Signing in…":"Sign in"}</button></form>:<>
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,marginTop:22}}><div><strong>Primary provider:</strong> {labels[config?.primary||""]||config?.primary||"Loading…"}</div><button className="pill" onClick={()=>{setToken("");setConfig(null);}}>Sign out</button></div>
 <div className="panel" style={{padding:16,marginTop:14}}><p className="muted" style={{fontSize:12,marginTop:0}}>A source must be configured with valid server-side credentials and support the requested sport before it can return data. Disabling a provider removes it from automatic ingestion; manual admin events remain available.</p>
 {config&&Object.entries(config.providers).map(([id,p])=><div key={id} style={{display:"grid",gridTemplateColumns:"minmax(130px,1fr) minmax(100px,140px) auto",alignItems:"center",gap:12,padding:"13px 0",borderTop:"1px solid #1d3047"}}><div><strong>{labels[id]||id}</strong><small style={{display:"block",color:"#8198b5"}}>{p.role.replace("_"," ")}</small></div><label style={{fontSize:13}}><input type="checkbox" checked={p.enabled} disabled={busy} onChange={e=>change(id,e.target.checked,p.role)}/> Enabled</label><button className="pill" disabled={busy||!p.enabled||config.primary===id} onClick={()=>choosePrimary(id)}>Make primary</button></div>)}
 </div><p className="muted" style={{fontSize:12}}>Last configuration update: {config?.updatedAt?new Date(config.updatedAt).toLocaleString():"Not recorded"}.</p>
 </>}
 </main>;
}
const field:React.CSSProperties={display:"block",width:"100%",marginTop:6,padding:"10px 11px",borderRadius:9,border:"1px solid #29415f",background:"#09182d",color:"#f4f8ff",font:"inherit"};
