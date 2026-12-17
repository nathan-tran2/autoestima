import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { guestSignals } from "../lib/store";
import { Empty, ListingModal, LoadMore, Masonry, MasonrySkeleton, Pin } from "./ui";

const fp = (c) => `${c.manufacturer}|${c.model}|${c.year}|${c.price}|${c.odometer}`;

function useFeed(fetchPage, deps) {
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const state = useRef({ page: 0, items: [], seen: new Set(), gen: 0 });

  const more = useCallback(async () => {
    const s = state.current;
    const gen = s.gen;
    setBusy(true);
    try {
      const { items: got, done: end, extra } = await fetchPage(s.page, s.items);
      if (gen !== state.current.gen) return; // filters changed while loading
      const fresh = got.filter((c) => !s.seen.has(c.id) && !s.seen.has(fp(c)));
      fresh.forEach((c) => s.seen.add(c.id) && s.seen.add(fp(c)));
      s.items = [...s.items, ...fresh];
      s.page += 1;
      setItems(s.items);
      if (extra) extra();
      if (end || (!fresh.length && got.length)) setDone(true);
    } catch (e) {
      setError(e.message);
      setDone(true);
    } finally {
      if (gen === state.current.gen) setBusy(false);
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    state.current = { page: 0, items: [], seen: new Set(), gen: state.current.gen + 1 };
    setItems(null);
    setDone(false);
    setError("");
    setBusy(false);
    more();
  }, [more]);

  return { items, busy, done, error, more };
}

function Grid({ feed, user, reasons, empty }) {
  const [open, setOpen] = useState(null);
  if (feed.error && !feed.items?.length) return <div className="banner banner-error">{feed.error}</div>;
  if (!feed.items) return <MasonrySkeleton />;
  if (!feed.items.length) return <Empty>{empty || "Nothing here yet."}</Empty>;
  return (
    <>
      <Masonry items={feed.items} render={(c) => <Pin key={c.id} car={c} user={user} onOpen={setOpen} reason={reasons ? c.reasons?.[0] : null} />} />
      <LoadMore onMore={feed.more} busy={feed.busy} done={feed.done} />
      <ListingModal car={open} user={user} onClose={() => setOpen(null)} onOpen={setOpen} />
    </>
  );
}

// Personal feed: questionnaire answers + likes + views, served by /recommendations.
export function RecFeed({ user, onProfile, pageSize = 24 }) {
  const feed = useFeed(
    async (_page, shown) => {
      const ids = shown.map((c) => c.id);
      const body = user ? { limit: pageSize, exclude_ids: ids } : (() => {
        const g = guestSignals();
        return { limit: pageSize, events: g.events, prefs: g.prefs, exclude_ids: [...g.exclude_ids, ...ids] };
      })();
      const r = await api("/recommendations", { method: "POST", body });
      return { items: r.items, done: r.items.length < pageSize / 2, extra: () => onProfile?.(r.profile) };
    },
    [user?.id]
  );
  return <Grid feed={feed} user={user} reasons />;
}

// Any /catalog query, paged as you scroll (Shop, Best deals, seller pages).
export function CatalogFeed({ user, params, pageSize = 24, empty, onTotal }) {
  const key = JSON.stringify(params);
  const feed = useFeed(
    async (page) => {
      const r = await api("/catalog", { params: { ...params, page, page_size: pageSize } });
      return { items: r.items, done: (page + 1) * pageSize >= r.total, extra: () => onTotal?.(r.total) };
    },
    [key]
  );
  return <Grid feed={feed} user={user} empty={empty} />;
}

// A fixed list (Saved, Recently viewed).
export function StaticFeed({ user, items, empty }) {
  const feed = { items, busy: false, done: true, error: "", more: () => {} };
  return <Grid feed={feed} user={user} empty={empty} />;
}
