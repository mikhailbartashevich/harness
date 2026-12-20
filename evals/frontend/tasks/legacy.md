Modify the existing Members component in solution.tsx. Preserve filtering, opening by ID, empty state and existing callers.
Add an optional onArchive:(id:string)=>Promise<void>. When present show an Archive button per member with accessible name "Archive NAME".
Only disable that row's archive button pending resolution. Ignore repeat clicks. Opening rows still works.
Hide only the successfully archived ID. Handle concurrent, out-of-order results keyed by ID, even across filtering and reorder.
Show a role=alert containing the failed member's name on rejection. Allow retry. Clear that row's error on retry.
Keep other row errors intact. Keep the query after success. All buttons must be safe inside a form.
