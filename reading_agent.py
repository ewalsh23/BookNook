"""Reading recommender CLI. Uses Open Library and a locally scoped JSON list."""
from __future__ import annotations

import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

LIST_PATH = Path(__file__).with_name("reading_list.json")
MAX_ITERATIONS = 6


def validate_query(query: str) -> str:
    query = " ".join(query.split())
    if not query or len(query) > 200:
        raise ValueError("Search query must contain 1–200 characters.")
    return query


def search_books(query: str, limit: int = 10) -> list[dict[str, Any]]:
    """Tool: search Open Library; return only compact fields used by the agent."""
    query, limit = validate_query(query), int(limit)
    if not 1 <= limit <= 10:
        raise ValueError("Result limit must be between 1 and 10.")
    params = urllib.parse.urlencode({"q": query, "limit": limit,
                                    "fields": "key,title,author_name,first_publish_year,subject,number_of_pages_median"})
    request = urllib.request.Request("https://openlibrary.org/search.json?" + params,
                                     headers={"User-Agent": "ReadingRecommender/1.0 (educational project)"})
    with urllib.request.urlopen(request, timeout=12) as response:
        docs = json.load(response).get("docs", [])
    return [{"key": d.get("key", ""), "title": d.get("title", "Unknown title"),
             "author": (d.get("author_name") or ["Unknown author"])[0],
             "year": d.get("first_publish_year"),
             "subjects": (d.get("subject") or [])[:5],
             "pages": d.get("number_of_pages_median")}
            for d in docs[:limit]]


def get_book_details(work_key: str) -> dict[str, Any]:
    """Tool: fetch additional details for one validated Open Library work key."""
    if not re.fullmatch(r"/works/OL\d+W", work_key):
        raise ValueError("Invalid Open Library work key.")
    req = urllib.request.Request("https://openlibrary.org" + work_key + ".json",
                                 headers={"User-Agent": "ReadingRecommender/1.0"})
    with urllib.request.urlopen(req, timeout=12) as response:
        data = json.load(response)
    return {"description": data.get("description", "") if isinstance(data.get("description"), str)
            else (data.get("description") or {}).get("value", ""),
            "subjects": (data.get("subjects") or [])[:8]}


def read_list() -> list[dict[str, Any]]:
    """Tool: read persistent state; malformed state fails closed."""
    if not LIST_PATH.exists():
        return []
    try:
        data = json.loads(LIST_PATH.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            raise ValueError("Reading list must be a JSON array.")
        return data
    except (json.JSONDecodeError, OSError) as exc:
        raise ValueError("Could not safely read reading_list.json") from exc


def check_duplicates(candidates: list[dict[str, Any]], current: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Tool: partition search results by work key and normalized title."""
    known_keys = {b.get("key") for b in current}
    known_titles = {re.sub(r"\W+", "", b.get("title", "").lower()) for b in current}
    fresh, dupes = [], []
    for book in candidates:
        title = re.sub(r"\W+", "", book["title"].lower())
        (dupes if book.get("key") in known_keys or title in known_titles else fresh).append(book)
    return fresh, dupes


def add_to_list(book: dict[str, Any]) -> None:
    """Tool: append one validated book, and only to LIST_PATH."""
    title, key = book.get("title"), book.get("key")
    if not isinstance(title, str) or not title.strip() or not re.fullmatch(r"/works/OL\d+W", str(key)):
        raise ValueError("Book needs a title and valid Open Library work key.")
    items = read_list()
    if check_duplicates([book], items)[1]:
        raise ValueError("That book is already on your reading list.")
    items.append({k: book.get(k) for k in ("key", "title", "author", "year", "subjects", "pages")})
    LIST_PATH.write_text(json.dumps(items, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def remove_from_list(query: str) -> bool:
    """Tool: remove an exact normalized title match from the local list."""
    needle = re.sub(r"\W+", "", validate_query(query).lower())
    items = read_list()
    kept = [b for b in items if re.sub(r"\W+", "", b.get("title", "").lower()) != needle]
    if len(kept) == len(items):
        return False
    LIST_PATH.write_text(json.dumps(kept, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return True


def make_queries(user_text: str) -> tuple[list[str], str]:
    """Small local planner; compact taste state replaces full conversation history."""
    text = user_text.strip()
    lowered = text.lower()
    genre = next((g for g in ("mystery", "science fiction", "sci-fi", "fantasy", "romance", "horror", "history") if g in lowered), "fiction")
    taste = ", ".join(x for x in ("sci-fi" if "sci" in lowered else "", "humor" if any(x in lowered for x in ("funny", "funnier", "humor")) else "", "mystery" if "mystery" in lowered else "") if x) or genre
    subject = {"sci-fi": "science fiction", "science fiction": "science fiction"}.get(genre, genre)
    queries = [subject]
    if "short" in lowered or "under" in lowered:
        queries += [subject + " short novels", subject + " novella"]
    if any(w in lowered for w in ("funny", "funnier", "humor")):
        queries = [q + " humor" for q in queries]
    # A reference title is useful as a related-work search term, but avoid sending the full prompt.
    match = re.search(r"(?:liked|loved|enjoyed)\s+(.+?)(?:,|\. |;|$)", text, re.I)
    if match:
        title = match.group(1).strip(" '\".")[:80]
        queries.insert(0, title + " similar books")
    return queries[:MAX_ITERATIONS], taste


def recommend(user_text: str) -> tuple[list[dict[str, Any]], list[str], str]:
    """ReAct loop: plan/search, observe compact results, refine until enough options."""
    queries, taste = make_queries(user_text)
    current = read_list()
    gathered: dict[str, dict[str, Any]] = {}
    logs = []
    for iteration, query in enumerate(queries[:MAX_ITERATIONS], 1):
        print(f"[tool] search_books(query={query!r}, limit=10)")
        try:
            found = search_books(query, 10)
        except Exception as exc:
            logs.append(f"Search unavailable: {exc}")
            break
        fresh, duplicates = check_duplicates(found, current)
        print(f"[tool] check_duplicates -> {len(fresh)} new, {len(duplicates)} already listed")
        for b in fresh:
            if b.get("key"):
                gathered[b["key"]] = b
        logs.append(f"Iteration {iteration}: {len(found)} results; {len(duplicates)} duplicates.")
        if len(gathered) >= 5:
            break
    books = list(gathered.values())
    if any(word in user_text.lower() for word in ("short", "under")):
        books.sort(key=lambda b: b["pages"] if isinstance(b.get("pages"), int) else 100000)
    return books[:5], logs, taste


def show_book(i: int, b: dict[str, Any]) -> None:
    pages = f", {b['pages']} pages" if b.get("pages") else ""
    year = f", {b['year']}" if b.get("year") else ""
    print(f"{i}. {b['title']} — {b['author']}{year}{pages}")
    if b.get("subjects"):
        print("   Subjects: " + ", ".join(b["subjects"][:3]))


def main() -> None:
    print("Reading Recommender — ask for books, or use: list / remove <title> / quit")
    while True:
        try:
            prompt = input("\nYou: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nGoodbye.")
            return
        if prompt.lower() in {"quit", "exit"}:
            return
        if prompt.lower() in {"list", "show my list"}:
            items = read_list()
            print("Your list is empty." if not items else "Your reading list:")
            for i, b in enumerate(items, 1): show_book(i, b)
            continue
        if prompt.lower().startswith("remove "):
            print("Removed." if remove_from_list(prompt[7:]) else "No exact title match found.")
            continue
        books, logs, taste = recommend(prompt)
        print(f"\nTaste summary used: {taste}")
        for line in logs: print("[agent] " + line)
        if not books:
            print("I couldn't find usable recommendations. Try a genre or a book you liked.")
            continue
        print("\nSuggestions (nothing has been saved):")
        for i, book in enumerate(books, 1): show_book(i, book)
        print("Enter numbers to add (e.g. 1,3), or press Enter to keep these as suggestions.")
        choice = input("Approve additions? ").strip()
        if not choice:
            print("No changes made.")
            continue
        try:
            selected = sorted({int(x.strip()) for x in choice.split(",")})
            if not selected or any(i < 1 or i > len(books) for i in selected):
                raise ValueError
        except ValueError:
            print("Invalid selection. No changes made.")
            continue
        confirm = input("Confirm saving these books? (yes/no) ").strip().lower()
        if confirm != "yes":
            print("No changes made.")
            continue
        for i in selected:
            try:
                add_to_list(books[i - 1])
                print(f"Saved: {books[i - 1]['title']}")
            except ValueError as exc:
                print(f"Skipped {books[i - 1]['title']}: {exc}")


if __name__ == "__main__":
    main()
