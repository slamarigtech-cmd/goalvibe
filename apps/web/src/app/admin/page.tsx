import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, ShieldCheck, Users, Boxes, Globe, KeyRound, ScrollText, Settings, Radio, BookOpen, ArrowUpRight, Server, Gauge, Database } from "lucide-react";

const sections = [
  { title:"Platform overview",description:"Service health, live data freshness and operational alerts.",href:"/admin",icon:Activity,status:"Overview",accent:"#63b6ff" },
  { title:"Sports & providers",description:"Choose one provider or configure up to two ordered backups.",href:"/admin/providers",icon:Radio,status:"Live data",accent:"#5fe0ce" },
  { title:"Sports operations",description:"Manage sports catalogue, event corrections and coverage.",href:"/admin/sports",icon:Globe,status:"Coverage",accent:"#a88cff" },
  { title:"Users & access",description:"Accounts, roles, suspensions, MFA enrolment and active sessions.",href:"/admin/users",icon:Users,status:"Identity",accent:"#e5b86b" },
  { title:"Applications",description:"Register client apps, platform versions and application status.",href:"/admin/applications",icon:Boxes,status:"Registry",accent:"#77d59a" },
  { title:"Websites",description:"Manage registered sites, allowed origins and integration settings.",href:"/admin/websites",icon:Globe,status:"Registry",accent:"#7fc8f2" },
  { title:"API clients",description:"Issue and revoke API credentials, scopes, quotas and usage limits.",href:"/admin/api-clients",icon:KeyRound,status:"API access",accent:"#e5a7d1" },
  { title:"Audit centre",description:"Review administrative events, actors, targets and outcomes.",href:"/admin/audit",icon:ScrollText,status:"Security",accent:"#e4bd72" },
  { title:"Modules & settings",description:"Configure modules, feature availability and platform controls.",href:"/admin/modules",icon:Settings,status:"Configuration",accent:"#9baeff" },
  { title:"API reference",description:"Read the public API guide, authentication and endpoint catalogue.",href:"/api-docs",icon:BookOpen,status:"Documentation",accent:"#8bd4c7" }
];

export default function AdminPage() {
  return <main className="container" style={{padding:"30px 0 72px",maxWidth:1200}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:18,flexWrap:"wrap"}}>
      <div><Link href="/" className="muted">← Public website</Link><div style={{display:"flex",alignItems:"center",gap:8,color:"#80c8ff",fontSize:11,fontWeight:800,letterSpacing:2,marginTop:24}}><ShieldCheck size={15}/> GOALVIBE • PLATFORM OPERATIONS</div><h1 style={{fontSize:"clamp(32px,4vw,48px)",letterSpacing:-1.5,margin:"8px 0 7px"}}>Admin Control Room</h1><p className="muted" style={{margin:0,maxWidth:650,lineHeight:1.65}}>A central command workspace for sports data, platform access, applications, APIs and operational security.</p></div>
      <div className="panel" style={{padding:"14px 17px",display:"flex",alignItems:"center",gap:11,borderColor:"rgba(87,197,162,.32)",background:"linear-gradient(140deg,rgba(15,68,65,.34),rgba(8,24,42,.8))"}}><span style={{width:9,height:9,borderRadius:20,background:"#5fe0ae",boxShadow:"0 0 12px rgba(95,224,174,.7)"}}/><div><strong style={{display:"block",fontSize:13}}>Admin workspace</strong><span className="muted" style={{fontSize:11}}>Protected operations</span></div></div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:25}}>
      <Metric icon={<Server size={17}/>} label="Platform" value="GoalVibe" detail="Sports data platform"/>
      <Metric icon={<Database size={17}/>} label="Data operations" value="Provider routing" detail="Single or multi-source"/>
      <Metric icon={<Gauge size={17}/>} label="Control areas" value="10 modules" detail="Centralised workspace"/>
      <Metric icon={<ShieldCheck size={17}/>} label="Access" value="Protected" detail="Privileged actions gated"/>
    </div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:12,flexWrap:"wrap",margin:"30px 0 14px"}}><div><h2 style={{fontSize:21,margin:"0 0 4px"}}>Management modules</h2><p className="muted" style={{fontSize:13,margin:0}}>Open a workspace to manage a platform area.</p></div><span className="muted" style={{fontSize:11}}>CONTROL PANEL / ADMIN</span></div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(245px,1fr))",gap:14}}>
      {sections.map(({title,description,href,icon:Icon,status,accent})=><Link key={title} href={href} className="panel" style={{padding:19,display:"block",textDecoration:"none",borderColor:"#263f5e",background:"linear-gradient(150deg,rgba(15,34,60,.94),rgba(7,18,35,.96))",transition:"transform .18s,border-color .18s"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}><span style={{width:42,height:42,borderRadius:13,background:`${accent}18`,display:"grid",placeItems:"center",color:accent,border:`1px solid ${accent}35`}}><Icon size={20}/></span><span style={{fontSize:10,fontWeight:800,letterSpacing:.7,color:"#a7bbd4",padding:"5px 8px",borderRadius:20,background:"rgba(130,160,195,.1)"}}>{status}</span></div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginTop:16}}><h3 style={{fontSize:16,margin:0,color:"#f3f7ff"}}>{title}</h3><ArrowUpRight size={16} color="#819ab8"/></div><p className="muted" style={{fontSize:12,lineHeight:1.65,margin:"7px 0 0"}}>{description}</p>
      </Link>)}
    </div>
    <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:22}}><Link className="pill" href="/dashboard">Open user dashboard →</Link><Link className="pill" href="/api-docs">Developer API reference →</Link></div>
  </main>;
}

function Metric({icon,label,value,detail}:{icon:ReactNode;label:string;value:string;detail:string}) {
  return <div className="panel" style={{padding:15,display:"flex",alignItems:"center",gap:12,borderColor:"#29425f",background:"linear-gradient(145deg,rgba(17,39,68,.86),rgba(7,19,37,.94))"}}><span style={{width:38,height:38,borderRadius:12,display:"grid",placeItems:"center",background:"rgba(72,145,239,.14)",color:"#91c5ff"}}>{icon}</span><div><div className="muted" style={{fontSize:10}}>{label}</div><strong style={{display:"block",fontSize:15,marginTop:2}}>{value}</strong><span className="muted" style={{fontSize:10}}>{detail}</span></div></div>;
}
