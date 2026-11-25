import { useState, type FormEvent } from "react";

export function CommunitySearch({
  onSearch,
}: {
  onSearch: (query: string) => void;
}) {
  const [query, setQuery] = useState("");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onSearch(trimmed);
  }

  return (
    <form className="cx-search" role="search" onSubmit={onSubmit}>
      <label className="cx-search__label" htmlFor="cx-community-search">
        Search The Wire
      </label>
      <div className="cx-search__row">
        <input
          id="cx-community-search"
          type="search"
          value={query}
          placeholder="Search posts, members, or #hashtags…"
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit">Search</button>
      </div>
    </form>
  );
}
