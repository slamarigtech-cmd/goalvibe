import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GoalVibe | Live Scores, Fixtures & Sports Statistics",
  description: "Follow live scores, fixtures, results, competitions and sports statistics on GoalVibe.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://goalvibe.com.ng")
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}