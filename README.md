# Book Nook Reading Recommender

Book Nook is a book recommender agent for readers who want specific book suggestions and a reading list they can manage right on the website. We wanted more unique book recommendations as we continue to get the same popular book recommendations. With Book Nook, users ca ask for recommendations in the prompt box, such as “I liked Project Hail Mary; I want something shorter and funnier,” or use one of the suggested prompts. BookNook searches the Open Library catalog, filters books already on your list, and proposes candidates. You select and approve books before anything is saved.

The interface follows the supplied chatbot reference: centered chat card, scrollable message area, New Chat control, and composer at the bottom. The agent uses a bounded ReAct pattern with a lightweight rule-based planner, so it needs no model key. It works best when prompts name a genre, mood, length, or example book.

We are hosting it on Vercel, https://book-recommender-pearl.vercel.app/. 

# Project Write-Up


## Setup
### Run locally

Requirements: Node.js 22.x and npm, plus internet access for Open Library.

```sh
npm install
npm run dev
```

Open http://localhost:3000. No API keys or model settings are required. To create a production build locally, run `npm run build` then `npm start`.

The original command-line prototype is available with Python 3.10+ via `python3 reading_agent.py`. The deployed web app uses the Next.js implementation described below.

## Usage

Type a recommendation request in the chat box. Click on **My list** to see or remove saved books and **New chat** to clear the conversation while keeping the list.

Example Inputs and Outputs:

```text
You: Recommend two short mystery novels I haven't read.
BookNook: I used your mystery preferences and found 2 possible reads. Pick any you want to save; nothing is added until you approve it.
Agent activity: search_books(...) → check_duplicates → recommendations
You select books, choose Review & approve, then choose Approve & save.
```

```text
You: Find me a cozy fantasy book
BookNook: I used your fantasy preferences and found 4 possible reads. Pick any you want to save; nothing is added until you approve it.
Agent activity: search_books(...) → check_duplicates → recommendations
You select books, choose Review & approve, then choose Approve & save.
```

Catalog results vary dependent on each time you click to generate new book recommendations. To see the approval safeguard, select one or more suggestion cards and then press **Cancel** in the approval dialog; none are saved. Approve only by pressing **Approve & save** in that separate dialog.

## Pattern and tools

The agent follows a bounded ReAct loop. It starts by planning a catalog query, then calling the search tool, observes compact results, checks them against list state, and tries refined queries when more candidates are useful. It runs no more than six searches. Open **Agent activity** under a response to see the tool trace. We chose ReAct. This is because book discovery is iterative: a first search often returns too many already-read or off-target titles, so the agent benefits from observing results and refining its query. We also bounded it at six searches to keep responses fast and prevents runaway API calls.

| Tool | What it does | When used |
| --- | --- | --- |
| `searchBooks(query)` in `/api/chat` | Queries Open Library and returns compact title, author, year, subjects, page count, and work key fields. | During recommendation search. |
| `check_duplicates` in `/api/chat` | Compares normalized titles and work keys against the list supplied for this request. | After each search; repeats are omitted. |
| Browser list manager | Reads/writes the browser's BookNook reading-list entry and removes selected titles. | Only after approval or explicit removal. |

## Context management

The `/api/chat` route receives the current request and compact records for the books on the user's list (title, author, subjects and work key). There are limits on length and count for these things. A rule-based planner builds catalog queries from the current request only, and the reading list is not apart of those queries. Search results show title, author, year, up to four subjects, page count and work key. For safety, raw API responses and full descriptions are never returned to the browser. After searching, the route filters out books already on the list (by work key and normalized title) and logs each step in the tool activity. The UI does not send prior chat history, so each request is handled independently. The route returns a short taste/mood label (ie. "mystery" or "humor") for display. The full conversation is kept only in the current page state.

We pass only the current request and compact list records because that is all the tools need. We don't use chat history and full API responses to stop any fees and to avoid sending unnecessary information. The full conversation is kept only in page state as it is needed to display the chat but not to find books.

### Risks identified
- **Unintended writes:** the agent saving books the user didn't want → staged selection plus separate approval dialog.
- **Duplicate recommendations** → duplicate check for reading listby work key and normalized title.
- **Bad or incomplete catalog data** → work-key validation and compact field filtering.
- **Runaway or malformed requests** → 500-character input limit and six-search cap.

## Safeguards and limitations

- Search requests must be non-empty and at most 500 characters; catalog results are limited to 10 per call.
- Search planning is capped at six iterations.
- Suggested books require a valid Open Library work key. Duplicate detection runs before proposing.
- Selecting cards only stages them in memory. The separate approval dialog is the only control that saves them; canceling clears the staged selection. A vague “add all” request cannot write by itself.
- Browser storage is only written by approval and explicit remove actions; malformed stored JSON is cleared on load.
- No credentials are needed or stored.

Known limitations: query interpretation uses simple keyword rules rather than an LLM, and taste does not carry across separate chats. Catalog metadata can be incomplete or inconsistent, and page counts are edition dependent. Browser lists are local to one browser and have no account sync or server backup. In the future, we could possibly connect it to a Goodreads shelf. Open Library availability affects recommendations.

## Test cases

### Success: recommendations and duplicate filtering

- **Input:** `Recommend two short mystery novels I haven't read.`
- **Expected:** Tool activity appears, results are checked against browser list state, already-listed works are omitted, and suggestions appear. Nothing is saved unless books are selected and approved.
- **Observed behavior:** The agent ran a catalog search (shown as "Agent activity · 1 catalog searches") and returned 2 book suggestions as selectable cards, each showing title, author, year, page count and subjects. The user can pick any of the suggestions with "Select" to add to their reading list, and the list only changes after they approve it.

```text
Agent activity · 1 catalog searches
search_books(query="mystery", limit=10)
check_duplicates -> 10 new, 0 already listed
```

### Safeguard: cancel a proposed addition

- **Input:** Select one or more suggestions, press **Review & approve**, then press **Cancel**.
- **Expected:** No book is added to browser storage. Saving requires the distinct **Approve & save** action.
- **Observed behavior:** The save handler is only connected to **Approve & save**; Cancel clears the staged selection without writing to localStorage.

## Contributions

- **Name:** Emily Walsh — entered prompt into codex, researched API keys, project write-up, fixed UI
- **Name:** Sofia Ong — brainstormed project idea with Claude, researched API keys, project write-up, fixed UI
