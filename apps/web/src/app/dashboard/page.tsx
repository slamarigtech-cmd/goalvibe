import Link from "next/link";
import { Activity, Bell, Bookmark, CalendarDays, CircleUserRound, KeyRound, Shield, Star } from "lucide-react";

const quickLinks = [
  ["Live scores","Follow matches in progress","/live",Activity],
  ["Fixtures & results","Browse upcoming and completed games","/sports",CalendarDays],
  ["Followed teams","Keep your favourite clubs close","/teams",Star],
  ["Saved matches","Your bookmarked fixtures","/dashboard/saved",Bookmark]
] as const;

export default function DashboardPage() {
  return <main className="container" style={{padding:"34px 0 64px"}}>
    <Link href="/" className="muted">← GoalVibe home</Link>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap",marginTop:24}}>
      <div><p style={{color:"#75a9ff",fontSize:12,fontWeight:700,letterSpacing:2,margin:"0 0 8px"}}>YOUR GOALVIBE</p><h1 style={{fontSize:"clamp(28px,4vw,40px)",margin:"0 0 8px"}}>User dashboard</h1><p className="muted" style={{margin:0}}>Your sports activity and account workspace.</p></div>
      <div className="panel" style={{padding:"12px 15px",display:"flex",alignItems:"center",gap:9}}><CircleUserRound size={20}/><span style={{fontSize:13}}>Guest workspace</span></div>
    </div>
    <div className="panel" style={{padding:18,marginTop:22}}>
      <div style={{display:"flex",alignItems:"center",gap:10}}><Shield size={19} color="#f5bd4f"/><strong>Sign-in required for personal data</strong></div>
      <p className="muted" style={{fontSize:13,lineHeight:1.65,margin:"8px 0 0"}}>This page currently provides the user dashboard layout. Personal profile details, followed teams, saved matches, notification preferences and API credentials will appear after account authentication and persistent user storage are connected. No private account data is being fabricated here.</p>
      <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:14}}><Link href="/login" className="pill">Sign in</Link><Link href="/register" className="pill">Create account</Link></div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14,marginTop:20}}>
      {quickLinks.map(([title,desc,href,Icon])=><Link key={title} href={href} className="panel" style={{padding:19,display:"block"}}><Icon size={21} color="#80adff"/><h2 style={{fontSize:16,margin:"14px 0 6px"}}>{title}</h2><p className="muted" style={{fontSize:13,margin:0,lineHeight:1.5}}>{desc}</p></Link>)}
    </div>
    <h2 style={{fontSize:19,marginTop:30}}>Account & preferences</h2>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
      <section className="panel" style={{padding:18}}><CircleUserRound size={19}/><h3 style={{fontSize:15}}>Profile</h3><p className="muted" style={{fontSize:12}}>Name, email and account settings.</p><span className="pill">Authentication integration pending</span></section>
      <section className="panel" style={{padding:18}}><Bell size={19}/><h3 style={{fontSize:15}}>Notifications</h3><p className="muted" style={{fontSize:12}}>Match alerts, goals and team updates.</p><span className="pill">Preferences integration pending</span></section>
      <section className="panel" style={{padding:18}}><KeyRound size={19}/><h3 style={{fontSize:15}}>Developer access</h3><p className="muted" style={{fontSize:12}}>API keys, usage and documentation.</p><Link href="/api-docs" className="pill">Read API docs</Link></section>
    </div>
  </main>;
}
