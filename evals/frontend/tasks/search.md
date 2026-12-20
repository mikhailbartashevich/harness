In solution.tsx export function Directory({api}:{api:Api<unknown>}). Build a searchable member list using the generated client.
Use an input with aria-label Search. Ignore blank queries, trim surrounding whitespace, debounce 200 ms. Send only q on the first page.
Clear old results immediately on input change. Ignore stale responses after a new search or clearing the input, even if cancellation fails.
Show Loading in role=status during a request. Render each name as text inside an li. Show No matches on empty success.
Show a More button when next exists. Send next as cursor. Append in order without duplicate IDs. No duplicate page requests while pending.
On failure preserve prior pages, show role=alert and a Retry button that repeats the failed page. Do not retry automatically.
