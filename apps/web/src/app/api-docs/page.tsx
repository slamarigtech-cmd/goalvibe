import Link from "next/link";

const endpoints = [
  ["GET","/health","Service health and runtime status."],
  ["GET","/providers/status","Configured provider availability and roles."],
  ["POST","/auth/register","Create a GoalVibe account."],
  ["POST","/auth/login","Authenticate a user account."],
  ["POST","/auth/firebase","Exchange a verified Firebase ID token."],
  ["POST","/auth/admin/login","Administrator password plus TOTP authentication."],
  ["POST","/auth/logout","Revoke the current server-side session."],
  ["GET","/me","Read the authenticated user profile."],
  ["PATCH","/me","Update profile and sports preferences."],
  ["GET","/admin/users","Search and list user accounts (users.read)."],
  ["POST","/admin/users","Create a user account (users.manage)."],
  ["PATCH","/admin/users/:id","Update user role or status (users.manage)."],
  ["GET","/admin/users/:id/sessions","List active user sessions (users.manage)."],
  ["DELETE","/admin/users/:id/sessions","Revoke all active sessions for a user (users.manage)."],
  ["GET","/admin/applications","List registered applications."],
  ["POST","/admin/applications","Register an application."],
  ["PATCH","/admin/applications/:id","Update an application."],
  ["DELETE","/admin/applications/:id","Disable an application."],
  ["GET","/admin/websites","List registered websites."],
  ["POST","/admin/websites","Register a website and allowed origins."],
  ["PATCH","/admin/websites/:id","Update a website."],
  ["DELETE","/admin/websites/:id","Disable a website."],
  ["GET","/admin/api_clients","List API clients."],
  ["POST","/admin/api_clients","Create a scoped API client; secret is returned once."],
  ["PATCH","/admin/api_clients/:id","Update API client scopes or quotas."],
  ["DELETE","/admin/api_clients/:id","Revoke an API client."],
  ["GET","/admin/roles","Read role-to-permission assignments."],
  ["GET","/sports/live","Retrieve normalized automatic and admin-managed sports events."],
  ["GET","/admin/sports/events","List manually managed sports fixtures (administrator)."],
  ["POST","/admin/sports/events","Create a manually managed fixture or correction (administrator)."],
  ["PUT","/admin/sports/events/:eventId","Update a manual fixture or score (administrator)."],
  ["DELETE","/admin/sports/events/:eventId","Soft-delete a manual fixture (administrator)."],
  ["GET","/admin/providers","Read provider configuration (administrator)."],
  ["PUT","/admin/providers/:providerId","Update a provider configuration (administrator)."],
  ["GET","/admin/modules","Read module catalogue and activation settings (administrator)."],
  ["PUT","/admin/modules/:moduleId","Update module configuration (administrator)."],
  ["GET","/admin/audit-logs","Read administrative audit entries (administrator)."]
];

export default function ApiDocsPage() {
 return <main className="container" style={{padding:"34px 0 64px"}}>
  <Link href="/" className="muted">← GoalVibe home</Link>
  <p style={{color:"#75a9ff",fontSize:12,fontWeight:700,letterSpacing:2,margin:"24px 0 8px"}}>DEVELOPERS</p>
  <h1 style={{fontSize:"clamp(28px,4vw,40px)",margin:"0 0 8px"}}>GoalVibe API reference</h1>
  <p className="muted">REST API overview, authentication, endpoints and integration guidance.</p>
  <section className="panel" style={{padding:20,marginTop:20}}><h2 style={{fontSize:18,marginTop:0}}>Base URL</h2><code style={{color:"#9dc0ff",wordBreak:"break-all"}}>https://goalvibe.onrender.com</code><p className="muted" style={{fontSize:13,lineHeight:1.6}}>The current Render service is the backend API. The final public API hostname may change when the custom domain is configured.</p><h3 style={{fontSize:15}}>Authentication</h3><p className="muted" style={{fontSize:13}}>The current backend supports account login and bearer-token authentication. Send the token in the Authorization header for protected routes:</p><pre className="panel" style={{padding:14,overflowX:"auto",fontSize:12}}>{'Authorization: Bearer YOUR_ACCESS_TOKEN\nAccept: application/json'}</pre><p className="muted" style={{fontSize:12}}>Never place provider secrets or private API credentials in browser JavaScript or a mobile app bundle. Administrator access requires TOTP and Redis-backed sessions. API client keys are scoped and rate-limited; never expose administrator credentials or provider secrets to end users.</p></section>
  <h2 style={{fontSize:21,marginTop:28}}>Endpoint catalogue</h2>
  <div className="panel" style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr style={{textAlign:"left",color:"#9fb4cc"}}><th style={{padding:13}}>Method</th><th style={{padding:13}}>Path</th><th style={{padding:13}}>Purpose</th></tr></thead><tbody>{endpoints.map(([method,path,description])=><tr key={method+path} style={{borderTop:"1px solid #1d3047"}}><td style={{padding:13,color:method==="GET"?"#70d8a9":method==="POST"?"#8db5ff":"#f5bd4f",fontWeight:700}}>{method}</td><td style={{padding:13}}><code>{path}</code></td><td style={{padding:13,color:"#91a4bb"}}>{description}</td></tr>)}</tbody></table></div>
  <h2 style={{fontSize:21,marginTop:28}}>Platform security and developer access</h2>
  <div className="panel" style={{padding:20}}>
   <p className="muted" style={{fontSize:13,lineHeight:1.7}}>Account access uses 15-minute bearer access tokens backed by eight-hour Redis sessions. Administrator login requires password plus TOTP. Sign out with POST /auth/logout to revoke the current server-side session. Protected admin operations enforce backend permissions; hiding a dashboard control is not an authorization boundary.</p>
   <p className="muted" style={{fontSize:13,lineHeight:1.7}}>Authentication endpoints also enforce Redis-backed IP rate limits. API client credentials are generated once, stored as SHA-256 hashes, and checked against endpoint scopes and a Redis daily quota. Use the x-api-key header or Authorization: Bearer header. Supported scopes include sports.read, sports.*, fixtures.read, teams.read, players.read, standings.read, events.read, statistics.read, lineups.read, news.read and highlights.read.</p>
   <p className="muted" style={{fontSize:13,lineHeight:1.7}}>Administrative account, registry, session and credential changes require Redis-backed persistence and append audit records. Configure AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET and both Upstash Redis credentials before enabling the secure admin login. See the repository's ADMIN_SECURITY_SETUP.md guide.</p>
  </div>
  <h2 style={{fontSize:21,marginTop:28}}>Automatic ingestion and manual administration</h2>
  <div className="panel" style={{padding:20}}>
   <p className="muted" style={{fontSize:13,lineHeight:1.7}}>The live sports feed combines configured providers including SportScore, ESPN multi-sport feeds, SportAPI.ai and optional football adapters. Provider availability depends on credentials, configuration, upstream coverage and quotas. Provider responses are deduplicated by participants and match date. Manually managed admin records are inserted first and take precedence when the same fixture is returned by an automatic provider.</p>
   <p className="muted" style={{fontSize:13,lineHeight:1.7}}>Manual event writes require administrator authentication and Redis-backed persistent storage. Create, update and delete operations append audit records. The current manual event schema supports football, basketball, hockey, tennis, cricket, rugby, baseball, volleyball and handball; richer sport-specific statistics and event timelines remain separate implementation work.</p>
   <pre className="panel" style={{padding:14,overflowX:"auto",fontSize:12}}>{`POST /admin/sports/events\nAuthorization: Bearer ADMIN_TOKEN\nContent-Type: application/json\n\n{ "sport":"football", "league":"Premier League", "date":"2026-12-20T15:00:00Z", "homeName":"Arsenal", "awayName":"Chelsea", "status":"NS" }`}</pre>
   <Link href="/admin/sports" className="pill">Open manual sports manager →</Link>
  </div>
  <h2 style={{fontSize:21,marginTop:28}}>Sport data capabilities</h2>
  <div className="panel" style={{padding:20}}><p className="muted" style={{fontSize:13,lineHeight:1.7}}>GoalVibe is being expanded toward a provider-neutral sports data API. The target feature set includes fixtures by date, live scores, results, league tables, teams, player profiles, squads, match events, lineups, team statistics, player statistics, top scorers, assists, cards, head-to-head history and multi-sport feeds. Availability depends on the connected provider and competition coverage; unsupported fields must be returned as unavailable rather than invented.</p><p className="muted" style={{fontSize:13,lineHeight:1.7}}>SportAPI.ai documents football fixtures, live scores, standings, teams, players, events, lineups and match statistics, plus basketball and hockey data. Its documentation also describes WebSocket score updates, ETag caching, rate-limit headers and an OpenAPI 3.1 specification. GoalVibe should implement equivalent capabilities through its own normalized API contract, not copy SportAPI branding or imply that every feature is already live.</p><div style={{display:"flex",gap:10,flexWrap:"wrap"}}><a className="pill" href="https://sportapi.ai/docs" target="_blank" rel="noreferrer">SportAPI.ai reference documentation ↗</a><a className="pill" href="https://github.com/slamarigtech-cmd/goalvibe/blob/feat/super-admin-universal-platform/docs/SPORTS_API_CAPABILITY_ROADMAP.md" target="_blank" rel="noreferrer">GoalVibe sports API roadmap ↗</a></div></div>
  <h2 style={{fontSize:21,marginTop:28}}>Integration example</h2>
  <pre className="panel" style={{padding:16,overflowX:"auto",fontSize:12,lineHeight:1.7}}>{'curl -H "Authorization: Bearer YOUR_ACCESS_TOKEN" https://goalvibe.onrender.com/sports/live'}</pre>
  <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:20}}><Link href="/dashboard" className="pill">User dashboard</Link><Link href="/admin" className="pill">Admin control room</Link></div>
 </main>;
}
