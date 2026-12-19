import Link from "next/link";
import { Activity, ShieldCheck, Users, Boxes, Globe, KeyRound, ScrollText, Settings, Radio, BookOpen } from "lucide-react";

const sections = [
  { title: "Platform overview", description: "Service health, live data freshness and operational alerts.", href: "/admin", icon: Activity, status: "Overview" },
  { title: "Sports & providers", description: "Sports catalogue, provider routing, fallback order and coverage.", href: "/admin/providers", icon: Radio, status: "Provider controls" },
  { title: "Users & access", description: "Accounts, roles, suspensions, MFA enrolment and active sessions.", href: "/admin/users", icon: Users, status: "Access management" },
  { title: "Applications", description: "Register client apps, platform versions and application status.", href: "/admin/applications", icon: Boxes, status: "Registry" },
  { title: "Websites", description: "Manage registered sites, allowed origins and integration settings.", href: "/admin/websites", icon: Globe, status: "Registry" },
  { title: "API clients", description: "Issue and revoke API credentials, scopes, quotas and usage limits.", href: "/admin/api-clients", icon: KeyRound, status: "API access" },
  { title: "Audit centre", description: "Search administrative events, actor, target, timestamp and outcome.", href: "/admin/audit", icon: ScrollText, status: "Audit trail" },
  { title: "Modules & settings", description: "Enable platform modules and configure feature availability.", href: "/admin/modules", icon: Settings, status: "Configuration" },
  { title: "API reference", description: "Read the public API guide, authentication and endpoint catalogue.", href: "/api-docs", icon: BookOpen, status: "Documentation" }
];

export default function AdminPage() {
  return <main className="container" style={{ padding: "34px 0 64px" }}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap"}}>
      <div><Link href="/" className="muted">← Public website</Link><p style={{color:"#75a9ff",fontSize:12,fontWeight:700,letterSpacing:2,margin:"24px 0 8px"}}>GOALVIBE • PLATFORM OPERATIONS</p><h1 style={{fontSize:"clamp(28px,4vw,42px)",margin:"0 0 8px"}}>Control Room</h1><p className="muted" style={{margin:0}}>Central workspace for platform operations and administration.</p></div>
      <div className="panel" style={{padding:"12px 16px",display:"flex",alignItems:"center",gap:10}}><ShieldCheck size={19} color="#f5bd4f"/><div><strong style={{display:"block",fontSize:13}}>Security gate</strong><span className="muted" style={{fontSize:11}}>Privileged actions remain protected</span></div></div>
    </div>
    <div className="panel" style={{marginTop:24,padding:18,borderColor:"#705b2c",background:"rgba(83,61,20,.18)"}}>
      <strong style={{color:"#ffd479"}}>Deployment notice</strong><p className="muted" style={{fontSize:13,lineHeight:1.65,margin:"7px 0 0"}}>This is the dashboard navigation and workspace foundation. Live management actions must be enabled only after secure administrator sessions, MFA, granular backend permissions and persistent audit storage are deployed. Do not treat visual controls as proof that a management operation is active.</p>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(245px,1fr))",gap:14,marginTop:22}}>
      {sections.map(({title,description,href,icon:Icon,status})=><Link key={title} href={href} className="panel" style={{padding:20,display:"block",transition:"border-color .2s"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{width:40,height:40,borderRadius:12,background:"rgba(54,124,246,.14)",display:"grid",placeItems:"center",color:"#80adff"}}><Icon size={20}/></span><span className="pill">{status}</span></div>
        <h2 style={{fontSize:17,margin:"17px 0 7px"}}>{title}</h2><p className="muted" style={{fontSize:13,lineHeight:1.6,margin:0}}>{description}</p>
      </Link>)}
    </div>
    <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:22}}><Link className="pill" href="/dashboard">Open user dashboard →</Link><Link className="pill" href="/api-docs">Developer API reference →</Link></div>
  </main>;
}
