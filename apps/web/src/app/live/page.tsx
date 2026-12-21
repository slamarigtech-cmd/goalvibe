import Link from "next/link";
import { getLiveEvents } from "@/lib/api";
import { LiveEventsGrid } from "../LiveEventsGrid";

export default async function LivePage() {
  const events = await getLiveEvents();
  return <main className="container" style={{padding:"36px 0"}}>
    <Link href="/">← GoalVibe</Link>
    <h1>Live scores</h1>
    <p className="muted">In-progress matches from configured multi-provider feeds.</p>
    <div style={{marginTop:24}}>
      <LiveEventsGrid events={events} />
    </div>
    <footer style={{borderTop:"1px solid #1d3047",marginTop:28,paddingTop:18,fontSize:12}}>
      <span>Powered by GoalVibe Engine</span>
    </footer>
  </main>;
}
