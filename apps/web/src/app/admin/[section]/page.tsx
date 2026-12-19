import Link from "next/link";

const sections: Record<string,{title:string;description:string;permission:string;api:string;items:string[]}> = {
 providers:{title:"Provider operations",description:"Monitor configured sports data providers, routing priority and fallback behavior.",permission:"providers.manage",api:"GET /admin/providers · POST /admin/providers · PUT /admin/providers/order",items:["Provider health and availability","Primary and fallback routing","Provider capability and coverage matrix","Rate-limit and failover monitoring"]},
 users:{title:"User & role management",description:"Account lifecycle, role assignment, account status and security sessions.",permission:"users.manage",api:"User administration endpoints are not yet implemented.",items:["Search and inspect user accounts","Create, suspend and restore accounts","Assign granular roles and permissions","Review MFA status and revoke sessions"]},
 applications:{title:"Application registry",description:"Register and manage Android, iOS and other GoalVibe client applications.",permission:"applications.manage",api:"Application CRUD endpoints are not yet implemented.",items:["Application identity and package IDs","Release versions and minimum supported versions","Status, platform and environment","Per-application feature flags"]},
 websites:{title:"Website registry",description:"Manage trusted websites, origins and allowed integrations.",permission:"websites.manage",api:"Website CRUD endpoints are not yet implemented.",items:["Website domain and environment","Allowed origins and callback URLs","Site status and module availability","Integration health"]},
 "api-clients":{title:"API client management",description:"Manage server-to-server API clients, scopes, quotas and credentials.",permission:"api_clients.manage",api:"API-client CRUD and credential lifecycle endpoints are not yet implemented.",items:["Create and revoke API clients","Scope and permission assignment","Daily and monthly quotas","Usage, latency and error analytics"]},
 audit:{title:"Audit centre",description:"Review privileged changes with searchable actor, action, target and outcome fields.",permission:"audit.read",api:"GET /admin/audit-logs",items:["Filter by actor, action, target and date","Inspect before/after change snapshots","Export audit records","Alert on sensitive operations"]},
 modules:{title:"Module configuration",description:"Control platform modules and feature availability.",permission:"settings.manage",api:"GET /admin/modules · PUT /admin/modules/:moduleId",items:["Sports and provider modules","Users, apps, websites and API clients","Notifications and analytics","Content and billing"]}
};

export default async function AdminSectionPage({params}:{params:Promise<{section:string}>}) {
 const {section}=await params;
 const item=sections[section];
 if(!item) return <main className="container" style={{padding:"40px 0"}}><h1>Admin section not found</h1><Link href="/admin">Back to Control Room</Link></main>;
 return <main className="container" style={{padding:"34px 0 60px"}}>
  <Link href="/admin" className="muted">← Control Room</Link>
  <p style={{color:"#75a9ff",fontSize:12,fontWeight:700,letterSpacing:2,margin:"24px 0 8px"}}>GOALVIBE ADMINISTRATION</p>
  <h1 style={{fontSize:"clamp(28px,4vw,40px)",margin:"0 0 8px"}}>{item.title}</h1>
  <p className="muted">{item.description}</p>
  <section className="panel" style={{padding:20,marginTop:20,borderColor:"#705b2c",background:"rgba(83,61,20,.18)"}}>
   <strong style={{color:"#ffd479"}}>Backend integration status: incomplete</strong>
   <p className="muted" style={{fontSize:13,lineHeight:1.65}}>Required permission: <code>{item.permission}</code>. This page documents the intended management workspace; it does not expose mock controls or claim that unfinished CRUD operations are active. Server-side authorization, persistent storage and audit enforcement are release requirements.</p>
   <p style={{fontSize:12,color:"#c7d6e8",marginBottom:0}}>Current API surface: {item.api}</p>
  </section>
  <div className="panel" style={{padding:20,marginTop:16}}><h2 style={{fontSize:17,marginTop:0}}>Workspace capabilities</h2><ul style={{paddingLeft:20,lineHeight:2,color:"#c3d1e2",fontSize:13}}>{item.items.map(x=><li key={x}>{x}</li>)}</ul></div>
 </main>;
}
