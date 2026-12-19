import Link from "next/link";
export default async function SportPage({params}:{params:Promise<{sport:string}>}) {
 const {sport}=await params; const name=sport.replaceAll("-"," ");
 return <main className="container" style={{padding:"36px 0"}}><Link href="/">← GoalVibe</Link><h1 style={{textTransform:"capitalize"}}>{name}</h1><p className="muted">Fixtures, live events, results and competitions for {name}. Data appears when an eligible provider is configured.</p><div className="panel" style={{padding:22}}>Sport catalogue and event endpoints are being connected in the backend integration phase.</div></main>;
}