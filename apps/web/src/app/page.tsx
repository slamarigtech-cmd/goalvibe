import Link from "next/link";
import { getLiveEvents } from "@/lib/api";

const sports = ["Football","Basketball","Tennis","Cricket","Baseball","Ice Hockey","Rugby","Volleyball","Formula 1"];

export default async function HomePage() {
  const events = await getLiveEvents();
  return <main>
    <header style={{borderBottom:"1px solid #1d3047",background:"#081525eF"}}>
      <div className="container" style={{height:72,display:"flex",alignItems:"center",justifyContent:"space-between",gap:20}}>
        <Link href="/" style={{fontSize:25,fontWeight:900,letterSpacing:-1}}>GOAL<span style={{color:"#4d91ff"}}>VIBE</span></Link>
        <nav style={{display:"flex",gap:20,fontSize:14}}><Link href="/live">Live</Link><Link href="/sports/football">Football</Link><Link href="/competitions">Competitions</Link><Link href="/search">Search</Link></nav>
        <Link className="pill" href="/admin">Admin</Link>
      </div>
    </header>
    <section className="container" style={{padding:"48px 0 30px"}}>
      <div className="muted" style={{fontSize:12,letterSpacing:3}}>THE WORLD OF SPORTS, LIVE</div>
      <h1 style={{fontSize:"clamp(34px,6vw,64px)",lineHeight:1.03,maxWidth:760,margin:"14px 0"}}>Every match. Every moment. <span style={{color:"#65a1ff"}}>One destination.</span></h1>
      <p className="muted" style={{maxWidth:650,lineHeight:1.7}}>Live scores, fixtures, results and statistics across the sports you follow.</p>
      <div style={{display:"flex",gap:9,flexWrap:"wrap",marginTop:24}}>{sports.map(s=><Link className="pill" key={s} href={`/sports/${s.toLowerCase().replaceAll(" ","-")}`}>{s}</Link>)}</div>
    </section>
    <section className="container" style={{paddingBottom:60}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",margin:"12px 0 18px"}}><h2 style={{fontSize:23}}>Live now</h2><Link className="muted" href="/live">View all →</Link></div>
      {events.length ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(270px,1fr))",gap:14}}>{events.map(e=><article className="panel" key={e.id} style={{padding:18}}>
        <div className="muted" style={{fontSize:12,display:"flex",justifyContent:"space-between"}}><span>{e.competition || e.sport}</span><span><i className="live-dot"/>{e.status}</span></div>
        <div style={{display:"flex",justifyContent:"space-between",marginTop:20,fontWeight:700}}><span>{e.home}</span><span>{e.homeScore ?? "–"} : {e.awayScore ?? "–"}</span></div>
        <div style={{display:"flex",justifyContent:"space-between",marginTop:13,fontWeight:700}}><span>{e.away}</span><span className="muted">LIVE</span></div>
        <div className="muted" style={{fontSize:11,marginTop:18}}>Updated {e.updatedAt ? new Date(e.updatedAt).toLocaleTimeString() : "when feed refreshes"}</div>
      </article>)}</div> : <div className="panel" style={{padding:24}}><div style={{fontWeight:700}}>No live matches right now</div><p className="muted" style={{lineHeight:1.6,marginBottom:0}}>The live feed is checked automatically. Upcoming fixtures and completed results are available from the sports pages.</p></div>}
    </section>
    <footer className="container muted" style={{borderTop:"1px solid #1d3047",padding:"24px 0",fontSize:12,display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
      <span>© {new Date().getFullYear()} GoalVibe. Sports data availability depends on provider coverage and licensing.</span>
      <a href="https://sportscore.com/" rel="dofollow" title="Sports data by SportScore">Powered by SportScore</a>
    </footer>
  </main>;
}
