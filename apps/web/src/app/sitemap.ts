import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://goalvibe.com.ng";
  return ["","/live","/competitions","/sports/football","/sports/basketball","/sports/tennis","/sports/cricket"].map(path => ({ url: `${base}${path}`, changeFrequency: "hourly", priority: path === "" ? 1 : 0.7 }));
}