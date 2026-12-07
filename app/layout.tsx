import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "PageTurn — Reading Recommender", description: "Find your next favorite book and keep your reading list close." };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
