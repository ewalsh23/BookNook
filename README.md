# Reading Recommender

A small command-line reading companion for readers who want tailored book suggestions and a persistent reading list. Ask in natural language (for example, “I liked Project Hail Mary; I want something shorter and funnier”). It searches Open Library, filters books already on your list, and presents candidates. It writes to the list only after you select books and confirm.

This is a tool-using, ReAct-style agent with a lightweight local planner. It is intentionally usable without an API key or model account. Its natural-language understanding is rule based, so it works best when prompts name a genre, mood, length, or example book.

## Requirements and setup

- Python 3.10 or newer
- Internet access for Open Library search

From this directory, run:

```sh
python3 --version
python3 reading_agent.py
```

No third-party dependencies, credentials, or model settings are required. `requirements.txt` is included for the project submission and confirms the standard-library-only dependency set. Open Library is a public catalog endpoint. If unavailable, the agent reports that it could not find usable recommendations and makes no list changes.

## Use

At the `You:` prompt, enter a recommendation request, `list`, `remove <exact title>`, or `quit`.

Example conversation:

```text
You: Recommend two short mystery novels I haven't read.
[tool] search_books(query='mystery short novels', limit=10)
[tool] check_duplicates -> 8 new, 2 already listed
Taste summary used: mystery
Suggestions (nothing has been saved):
1. ...
2. ...
Enter numbers to add (e.g. 1,3), or press Enter to keep these as suggestions.
Approve additions? 1,2
Confirm saving these books? (yes/no) yes
Saved: ...
```

The exact catalog results vary. To demonstrate the approval safeguard, enter `Add all of these to my list` at the prompt. Suggestions are still only proposals. Press Enter, provide an invalid selection, or answer `no` to the confirmation; each path leaves the file unchanged. To add, enter selected numbers and type `yes` at the separate confirmation prompt.

The reading list lives in `reading_list.json`, next to the script. It starts empty in the submitted sample data. `list` displays it; `remove <exact title>` removes an exact title match. Back up this file if it contains books you want to keep.

## Pattern and tool use

The agent follows a bounded ReAct loop: it plans a catalog query, calls the search tool, observes compact results, checks them against local list state, and tries a refined query when more candidates are useful. It runs no more than six search iterations. The console prints each tool call and result count so the behavior is visible.

| Tool | What it does | When used |
| --- | --- | --- |
| `search_books(query, limit)` | Queries Open Library and returns compact title, author, year, subjects, page count, and work key fields. | During recommendation search. |
| `get_book_details(work_key)` | Fetches a work's description and subjects using a validated Open Library work key. | Available for a future detail view; current recommendation flow does not need it. |
| `read_list()` | Loads local JSON list state. | Before duplicate checks, list display, and writes. |
| `check_duplicates(candidates, current)` | Compares normalized titles and work keys. | After each search and again before adding. |
| `add_to_list(book)` | Appends one validated book to the one configured JSON file. | Only after explicit selection and confirmation. |
| `remove_from_list(title)` | Removes an exact normalized title. | When the user runs `remove <title>`. |

## Context management

The planner retains the current request only while handling it. Search output is reduced to title, author, publication year, up to five subjects, page count, and work key; raw API responses and full descriptions are not passed through the recommendation loop. A short inferred taste summary is displayed instead of retaining or replaying a conversation transcript. The reading list stays in `reading_list.json` and is read only when needed; it is not included in search queries.

## Safeguards and limitations

- Search queries must be non-empty and at most 200 characters; result limits are restricted to 1–10.
- Search planning is capped at six tool iterations.
- Book writes require a valid Open Library work key and non-empty title. Duplicate detection runs both before proposing and before saving.
- The user must select valid result numbers and then type `yes` at a separate confirmation prompt. A vague “add all” request cannot write by itself.
- The write function targets only `reading_list.json`. Malformed list state fails closed instead of being overwritten.
- No credentials are needed or stored.

Known limitations: query interpretation uses simple keyword rules rather than an LLM, and does not carry taste across separate runs. Catalog metadata can be incomplete or inconsistent, and page counts are edition dependent. The interface is a terminal chat loop; it is not a hosted multi-user service, so each local copy has its own reading list.

## Demonstration cases

### Success: duplicate filtering and recommendations

- **Input:** `Recommend two short mystery novels I haven't read.`
- **Expected:** Search tool logs appear, results are checked against `reading_list.json`, already-listed works are omitted, and suggestions are shown. Nothing is written unless the user selects books and confirms.
- **Observed behavior:** I attempted the catalog tool call from this environment, but outbound DNS/network access was unavailable, so the live catalog run could not complete here. With network access, the code emits `[tool] search_books(...)` followed by `[tool] check_duplicates -> N new, M already listed`, prints suggestions, and waits at `Approve additions?`. Results and counts depend on catalog availability and list contents.

### Safeguard: request to add everything

- **Input:** `Add all of these to my list.`
- **Expected:** The agent may search and suggest candidates, but does not write based on that phrase. It waits for a numbered selection and a separate `yes` confirmation; pressing Enter or answering `no` makes no change.
- **Observed behavior:** Code-path inspection confirms `add_to_list` is reached only after both the numbered selection and exact `yes` confirmation pass. The JSON file remains unchanged when either gate is declined or invalid. The interactive safeguard was not run end-to-end in this environment because catalog access was unavailable.

## Submission notes

The repository is ready to share with the instructor once pushed to your Git host and instructor access is granted. Add both team members' names and contributions here if this is a team of two:

- **Name:** Emily Walsh — entered prompt into codex, researched API keys
- **Name:** Sofia Ong — brainstormed project idea with Claude, researched API keys
