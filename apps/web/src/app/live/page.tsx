import Link from "next/link";
import { getLiveEvents } from "@/lib/api";

export default async function LivePage() {
  const events = await getLiveEvents();
  return <main className="container" style={{padding:"36px 0"}}>
    <Link href="/">← GoalVibe</Link>
    <h1>Live scores</h1>
    <p className="muted">In-progress matches from SportScore and configured fallback providers.</p>
    {events.length ? events.map(e=><div className="panel" key={e.id} style={{padding:18,margin:"12px 0",display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
      <span>{e.competition} · {e.home} <strong>{e.homeScore ?? "–"} - {e.awayScore ?? "–"}</strong> {e.away}</span>
      <span style={{color:"#ff8296",fontWeight:800}}>{e.status}</span>
    </div>) : <div className="panel" style={{padding:24}}>No live matches are being reported by the configured providers right now.</div>}
    <footer style={{borderTop:"1px solid #1d3047",marginTop:28,paddingTop:18,fontSize:12}}>
      <a href="https://sportscore.com/" rel="dofollow" title="Sports data by SportScore">Powered by SportScore</a>
    </footer>
  </main>;
}
