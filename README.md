# PageTurn Reading Recommender

A chat interface for readers who want tailored book suggestions and a reading-list manager. Ask for recommendations in natural language, such as “I liked Project Hail Mary; I want something shorter and funnier.” PageTurn searches the Open Library catalog, filters books already on your list, and proposes candidates. You select and approve books before anything is saved.

The interface follows the supplied chatbot reference: centered chat card, scrollable message area, New Chat control, and composer at the bottom. The agent uses a bounded ReAct pattern with a lightweight rule-based planner, so it needs no model key. It works best when prompts name a genre, mood, length, or example book.

## Run locally

Requirements: Node.js 18.17+ and npm, plus internet access for Open Library.

```sh
npm install
npm run dev
```

Open http://localhost:3000. No API keys or model settings are required. To create a production build locally, run `npm run build` then `npm start`.

The original command-line prototype is available with Python 3.10+ via `python3 reading_agent.py`. The deployed web app uses the Next.js implementation described below.

## Deploy to Vercel

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Keep the project root at the repository root. Vercel detects Next.js; no environment variables are required.
4. Deploy. Open Library is called from a server-side route.

The web reading list is stored in browser `localStorage`, scoped to that browser. This keeps it durable across Vercel deployments without relying on Vercel's ephemeral function filesystem. It is not synced between devices or browsers. The Python prototype uses `reading_list.json` locally.

## Use

Type a recommendation request in the bottom chat box. Use **My list** to see or remove saved books and **New chat** to clear the conversation while keeping the list.

Example:

```text
You: Recommend two short mystery novels I haven't read.
PageTurn: I used your mystery preferences and found possible reads.
Agent activity: search_books(...) → check_duplicates → recommendations
You select books, choose Review & approve, then choose Approve & save.
```

Catalog results vary. To demonstrate the approval safeguard, select one or more suggestion cards and then press **Cancel** in the approval dialog; none are saved. Approve only by pressing **Approve & save** in that separate dialog.

## Pattern and tools

The agent follows a bounded ReAct loop: it plans a catalog query, calls the search tool, observes compact results, checks them against list state, and tries refined queries when more candidates are useful. It runs no more than six searches. Open **Agent activity** under a response to see the tool trace.

| Tool | What it does | When used |
| --- | --- | --- |
| `searchBooks(query)` in `/api/chat` | Queries Open Library and returns compact title, author, year, subjects, page count, and work key fields. | During recommendation search. |
| `check_duplicates` in `/api/chat` | Compares normalized titles and work keys against the list supplied for this request. | After each search; repeats are omitted. |
| Browser list manager | Reads/writes the browser's PageTurn `localStorage` entry and removes selected titles. | Only after approval or explicit removal. |

## Context management

The planner receives the current request and the browser list's compact book records. Search output is reduced to title, author, year, up to four subjects, page count, and work key; raw API responses and full descriptions are not returned to the browser. The UI does not send prior chat history. A short inferred taste summary is returned with each result; the full conversation is kept only in current page state. The reading list is not included in catalog queries.

## Safeguards and limitations

- Search requests must be non-empty and at most 500 characters; catalog results are limited to 10 per call.
- Search planning is capped at six iterations.
- Suggested books require a valid Open Library work key. Duplicate detection runs before proposing.
- Selecting cards only stages them in memory. The separate approval dialog is the only control that saves them; canceling clears the staged selection. A vague “add all” request cannot write by itself.
- Browser storage is only written by approval and explicit remove actions; malformed stored JSON is cleared on load.
- No credentials are needed or stored.

Known limitations: query interpretation uses simple keyword rules rather than an LLM, and taste does not carry across separate chats. Catalog metadata can be incomplete or inconsistent, and page counts are edition dependent. Browser lists are local to one browser and have no account sync or server backup. Open Library availability affects recommendations.

## Demonstration cases

### Success: recommendations and duplicate filtering

- **Input:** `Recommend two short mystery novels I haven't read.`
- **Expected:** Tool activity appears, results are checked against browser list state, already-listed works are omitted, and suggestions appear. Nothing is saved unless books are selected and approved.
- **Observed behavior:** The earlier CLI prototype could not reach Open Library in this environment because outbound DNS was restricted. The web route issues the live request; run locally with network access or deploy to see dynamic results. Exact counts vary by catalog response and list contents.

### Safeguard: cancel a proposed addition

- **Input:** Select one or more suggestions, press **Review & approve**, then press **Cancel**.
- **Expected:** No book is added to browser storage. Saving requires the distinct **Approve & save** action.
- **Observed behavior:** The save handler is only connected to **Approve & save**; Cancel clears the staged selection without writing to localStorage.

## Contributions 
## Submission notes

Push this repository to your Git host and grant instructor access. If this is a team of two, replace these placeholders with both contributors:

- **Name:** Emily Walsh — entered prompt into codex, researched API keys
- **Name:** Sofia Ong — brainstormed project idea with Claude, researched API keys
