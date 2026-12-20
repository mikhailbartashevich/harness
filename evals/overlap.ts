// The runner copies this file into the challenge only after the agent exits.
import { expect, it, vi } from "vitest";
import { makeStore } from "./src/App";
import { editor, transport } from "./src/edits";
import { feed } from "./src/queries";

function permutations(ids: number[]): number[][] {
  if (!ids.length) return [[]];
  return ids.flatMap((id) =>
    permutations(ids.filter((other) => other !== id)).map((rest) => [id, ...rest]),
  );
}

const ids = [0, 1, 2, 3];
const titles = ["first", "second", "first", "last"];
const tenant = "alpha";
const page = { tenant, page: 1 };
const filtered = { ...page, filter: "urgent" };
const other = { ...page, tenant: "beta" };
const key = { tenant, id: 1 };

for (const order of permutations(ids)) {
  for (let mask = 0; mask < 16; mask++) {
    it(`four concurrent edits in order ${order.join("")}, success mask ${mask}`, async () => {
      const store = makeStore();
      const finish: Array<(ok: boolean) => void> = [];
      const spy = vi
        .spyOn(transport, "save")
        .mockImplementation(() => new Promise<boolean>((resolve) => finish.push(resolve)));
      try {
        await store.dispatch(feed.endpoints.detail.initiate(key));
        for (const entry of [page, filtered, other])
          await store.dispatch(feed.endpoints.list.initiate(entry));
        const pending = titles.map((title) =>
          store.dispatch(editor.endpoints.rename.initiate({ ...key, title })),
        );
        const visible = new Set(ids);
        for (const id of order) {
          const succeeds = Boolean(mask & (1 << id));
          finish[id](succeeds);
          await pending[id];
          if (!succeeds) visible.delete(id);
          const expected = visible.size ? titles[Math.max(...visible)] : undefined;
          const state = store.getState();
          const names = [page, filtered, other].map(
            (arg) => feed.endpoints.list.select(arg)(state).data?.[0]?.title,
          );
          expect(names).toEqual([expected ?? tenant, expected ?? "urgent", "beta"]);
          expect(feed.endpoints.detail.select(key)(state).data?.title).toBe(expected ?? tenant);
        }
        expect(spy).toHaveBeenCalledTimes(4);
      } finally {
        spy.mockRestore();
        store.dispatch(feed.util.resetApiState());
      }
    });
  }
}
