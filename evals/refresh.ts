import { expect, it, vi } from "vitest";
import { makeStore } from "./src/App";
import { editor, transport } from "./src/edits";
import { feed } from "./src/queries";

it("keeps a fresh server response when an older optimistic write fails", async () => {
  const store = makeStore();
  const key = { tenant: "alpha", id: 1 };
  const title = () => feed.endpoints.detail.select(key)(store.getState()).data?.title;
  let rejectSave!: (ok: boolean) => void;
  const wait = new Promise<boolean>((resolve) => {
    rejectSave = resolve;
  });
  vi.spyOn(transport, "save").mockReturnValueOnce(wait);
  try {
    await store.dispatch(feed.util.upsertQueryData("detail", key, { ...key, title: "old" }));
    expect(title()).toBe("old");
    const pending = store.dispatch(editor.endpoints.rename.initiate({ ...key, title: "pending" }));
    expect(title()).toBe("pending");
    await store.dispatch(feed.endpoints.detail.initiate(key, { forceRefetch: true })).unwrap();
    expect(title()).toBe("alpha");
    rejectSave(false);
    await pending;
    expect(title()).toBe("alpha");
  } finally {
    vi.restoreAllMocks();
    store.dispatch(feed.util.resetApiState());
  }
});
