import { useState } from "react";
export function Members({
  members,
  onOpen,
}: {
  members: readonly { id: string; name: string }[];
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const shown = members.filter((m) => m.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section aria-label="Members">
      <input
        aria-label="Filter members"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ul>
        {shown.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => onOpen(m.id)}>
              {m.name}
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && <p>No members</p>}
    </section>
  );
}
