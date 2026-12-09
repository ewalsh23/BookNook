import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Book = { key: string; title: string; author: string; year?: number; subjects: string[]; pages?: number };
const MAX_STEPS = 6;

function normalized(s: string) { return s.toLowerCase().replace(/[^a-z0-9]/g, ""); }
function validatePrompt(value: unknown): string {
  if (typeof value !== "string" || value.trim().length < 1 || value.length > 500) throw new Error("Enter a request between 1 and 500 characters.");
  return value.trim();
}
function validateCount(value: unknown): number {
  const n = typeof value === "number" ? Math.floor(value) : 4;
  return Math.min(Math.max(n, 1), 6);
}
function plan(prompt: string): { queries: string[]; taste: string } {
  const p = prompt.toLowerCase();
  const genre = ["mystery", "science fiction", "sci-fi", "fantasy", "romance", "horror", "history"].find((g) => p.includes(g)) ?? "fiction";
  const taste = [p.includes("sci") ? "sci-fi" : "", p.includes("funny") || p.includes("humor") ? "humor" : "", p.includes("mystery") ? "mystery" : ""].filter(Boolean).join(", ") || genre;
  const subject = genre === "sci-fi" ? "science fiction" : genre;
  const queries = [subject];
  if (p.includes("short") || p.includes("under")) queries.push(`${subject} short novels`, `${subject} novella`);
  if (p.includes("funny") || p.includes("humor")) return { queries: queries.map((q) => `${q} humor`).slice(0, MAX_STEPS), taste };
  const liked = prompt.match(/(?:liked|loved|enjoyed)\s+(.+?)(?:,|;|\.|$)/i)?.[1]?.trim();
  if (liked) queries.unshift(`${liked.slice(0, 80)} similar books`);
  return { queries: queries.slice(0, MAX_STEPS), taste };
}

async function searchBooks(query: string): Promise<Book[]> {
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "10");
  url.searchParams.set("fields", "key,title,author_name,first_publish_year,subject,number_of_pages_median");
  const response = await fetch(url, { headers: { "User-Agent": "ReadingRecommender/1.0 (educational project)" }, signal: AbortSignal.timeout(10000), cache: "no-store" });
  if (!response.ok) throw new Error(`Catalog returned ${response.status}`);
  const data = await response.json();
  return (data.docs ?? []).slice(0, 10).map((d: any) => ({
    key: String(d.key ?? ""), title: String(d.title ?? "Unknown title"), author: String(d.author_name?.[0] ?? "Unknown author"),
    year: typeof d.first_publish_year === "number" ? d.first_publish_year : undefined,
    subjects: Array.isArray(d.subject) ? d.subject.slice(0, 4) : [],
    pages: typeof d.number_of_pages_median === "number" ? d.number_of_pages_median : undefined,
  })).filter((b: Book) => /^\/works\/OL\d+W$/.test(b.key));
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const prompt = validatePrompt(body.prompt);
    const count = validateCount(body.count);
    const list: Book[] = Array.isArray(body.readingList) ? body.readingList.slice(0, 200).filter((b: any) =>
      b && typeof b === "object" && typeof b.key === "string" && /^\/works\/OL\d+W$/.test(b.key) && typeof b.title === "string"
    ).map((b: any) => ({ key: b.key, title: b.title.slice(0, 300), author: typeof b.author === "string" ? b.author.slice(0, 200) : "Unknown author", subjects: Array.isArray(b.subjects) ? b.subjects.filter((s: unknown) => typeof s === "string").slice(0, 4) : [] })) : [];
    const { queries, taste } = plan(prompt);
    const knownKeys = new Set(list.map((b) => b.key));
    const knownTitles = new Set(list.map((b) => normalized(b.title ?? "")));
    const candidates = new Map<string, Book>();
    const toolLog: string[] = [];
    for (const query of queries.slice(0, MAX_STEPS)) {
      toolLog.push(`search_books(query="${query}", limit=10)`);
      const found = await searchBooks(query);
      let duplicates = 0;
      for (const book of found) {
        if (knownKeys.has(book.key) || knownTitles.has(normalized(book.title))) duplicates++;
        else candidates.set(book.key, book);
      }
      toolLog.push(`check_duplicates -> ${found.length - duplicates} new, ${duplicates} already listed`);
      if (candidates.size >= count * 3) break;
    }
    const books = [...candidates.values()];
    if (/short|under/i.test(prompt)) books.sort((a, b) => (a.pages ?? 100000) - (b.pages ?? 100000));
    return NextResponse.json({ books: books.slice(0, count), taste, toolLog });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not complete the search.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
