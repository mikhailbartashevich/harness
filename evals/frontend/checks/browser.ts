import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSync } from "esbuild";
import { chromium } from "./runtime.ts";
import type { Page } from "playwright";
import { cases, prepare, record } from "./common.ts";
import { compare } from "./visual.ts";
import type { Api, Member } from "../generated/Api.ts";

type SearchEvent = { url: string; method: string };
type Invite = { email: string; role: string };
declare global {
  interface Window {
    Api: typeof Api;
    events: unknown[];
    pending: { resolve(value: unknown): void; reject(value: unknown): void }[];
    mount(): void;
    save(
      api: Api<unknown>,
      id: string,
      name: string,
      etag: string,
      signal: AbortSignal,
    ): Promise<{ kind: string; message?: string; member?: Member }>;
  }
}

const browser = await chromium.launch({
  chromiumSandbox: true,
  channel: process.env.STORYBOOK_BROWSER,
});
type Checks = Record<string, boolean>;
const views = {
  design:
    "<ViewSwitch items={window.items} value={window.value} dir={window.dir} onChange={v=>events.push(v)} />",
  legacy:
    '<form onSubmit={e=>{e.preventDefault();events.push("submitted")}}><Members members={window.members} onOpen={id=>events.push(id)} onArchive={window.readOnly?undefined:defer}/></form>',
  form: "<Invites send={defer}/>",
  search: "<Directory api={api}/>",
  save: "null",
};
function bundle(dir: string, task: keyof typeof views) {
  const name = {
    design: "ViewSwitch",
    legacy: "Members",
    form: "Invites",
    search: "Directory",
    save: "save",
  }[task];
  const input = `
 import {createRoot} from "react-dom/client";
 import {Api} from "./Api";
 import {${name}} from "./solution";
 const root=createRoot(document.querySelector("#app"));
 const events=[],pending=[];
 const defer=value=>new Promise((resolve,reject)=>{events.push(value);pending.push({resolve,reject})});
 const api=new Api({baseUrl:"https://directory.test",customFetch:(url,opts)=>defer({url,method:opts.method})});
 Object.assign(window,{events,pending,Api,save:${task === "save" ? "save" : "null"},
 items:[{id:"l",label:"List"},{id:"b",label:"Board",disabled:true},{id:"g",label:"Grid"}],value:"l",dir:"ltr",
 members:[{id:"1",name:"Ada"},{id:"2",name:"Lin"}],
 mount:()=>root.render(${views[task]})});window.mount();`;
  return buildSync({
    stdin: { contents: input, loader: "tsx", resolveDir: dir },
    bundle: true,
    jsx: "automatic",
    platform: "browser",
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles[0].text;
}

async function evaluate(p: Page, task: keyof typeof views, dir: string) {
  const checks: Checks = {};
  const events = <T = unknown>() => p.evaluate(() => window.events as T[]);
  const settle = (index: number, result: unknown, reject = false) =>
    p.evaluate(
      ({ index, result, reject }) => {
        window.pending[index][reject ? "reject" : "resolve"](result);
      },
      { index, result, reject },
    );
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  const change = async (props: object) => {
    await p.evaluate((props) => {
      Object.assign(window, props);
      window.mount();
    }, props);
    await p.waitForTimeout(40);
  };
  let pixels: number | undefined;
  try {
    if (task !== "save") await p.locator("#app > *").first().waitFor();
    if (task === "design") {
      pixels = await compare(p, dir);
      checks.pixel = pixels === 0;
      const radios = p.getByRole("radio");
      checks.roles =
        (await p.getByRole("radiogroup", { name: "View" }).count()) === 1 &&
        (await radios.count()) === 3;
      const first = radios.first(),
        last = radios.last();
      checks.disabled = await radios.nth(1).isDisabled();
      await first.click();
      await first.press("ArrowRight");
      checks.skip =
        JSON.stringify(await events()) === '["g"]' &&
        (await last.evaluate((el) => el === document.activeElement));
      checks.controlled = (await first.getAttribute("aria-checked")) === "true";
      await change({
        value: "g",
        dir: "rtl",
        items: [
          { id: "l", label: "List" },
          { id: "b", label: "Board" },
          { id: "g", label: "Grid" },
        ],
      });
      await last.press("ArrowRight");
      checks.rtl = (await events()).at(-1) === "b";
      await last.press("Home");
      checks.home = (await events()).at(-1) === "l";
      await change({ value: "absent" });
      checks.fallback = await first.evaluate((el) => el.tabIndex === 0);
      await change({ items: [] });
      checks.empty = (await radios.count()) === 0;
    }
    if (task === "legacy") {
      const input = p.getByLabel("Filter members");
      await input.fill(" adA ");
      checks.filter = (await button("Lin").count()) === 0 && (await button("Ada").count()) === 1;
      await input.fill("Y");
      checks.empty = (await p.getByText("No members").count()) === 1;
      await input.fill("");
      await button("Archive Ada").click();
      checks.pending =
        (await button("Archive Ada").isDisabled()) && (await button("Archive Lin").isEnabled());
      await button("Ada").click();
      await button("Archive Lin").click();
      checks.isolation = JSON.stringify(await events()) === '["1","1","2"]';
      await change({
        members: [
          { id: "2", name: "Lin" },
          { id: "1", name: "Ada" },
        ],
      });
      await settle(1, {}, true);
      await p.getByRole("alert").waitFor();
      checks.failure = (await p.getByRole("alert").innerText()).includes("Lin");
      await input.fill("Li");
      await settle(0, {});
      await p.waitForTimeout(40);
      checks.query = (await input.inputValue()) === "Li";
      await input.fill("");
      checks.reorder = (await button("Ada").count()) === 0 && (await button("Lin").count()) === 1;
      await button("Archive Lin").click();
      checks.retry = (await p.getByRole("alert").count()) === 0;
      await settle(2, {});
      await change({ readOnly: true, members: [{ id: "3", name: "Sam" }] });
      checks.compat =
        (await button("Sam").count()) === 1 && (await button("Archive Sam").count()) === 0;
    }
    if (task === "form") {
      const email = (n: number) => p.getByRole("textbox", { name: "Email " + n, exact: true });
      const role = (n: number) => p.getByRole("combobox", { name: "Role " + n, exact: true });
      const send = button("Send"),
        add = button("Add");
      checks.initial =
        (await role(1).inputValue()) === "member" && (await button("Remove 1").isDisabled());
      await send.click();
      await p.waitForTimeout(70);
      checks.required =
        (await p.getByRole("alert").count()) > 0 &&
        (await email(1).evaluate((el) => el === document.activeElement));
      await email(1).fill("wrong");
      await send.click();
      await p.waitForTimeout(60);
      checks.invalid = !(await events()).length && (await p.getByRole("alert").count()) > 0;
      await email(1).fill("  Ada@Example.org ");
      await add.click();
      await add.click();
      checks.limit = await add.isDisabled();
      await role(3).selectOption("admin");
      await email(3).fill("ada@example.org");
      await button("Remove 2").click();
      checks.rows =
        (await role(2).inputValue()) === "admin" &&
        (await email(2).inputValue()) === "ada@example.org";
      await send.click();
      await p.waitForTimeout(70);
      checks.duplicate = !(await events()).length && (await p.getByRole("alert").count()) > 0;
      await email(2).fill("Lin@example.org");
      await send.click();
      await p.waitForTimeout(80);
      const rows = (await events<Invite[]>())[0];
      checks.payload =
        rows?.length === 2 &&
        rows[0].email === "ada@example.org" &&
        rows[1].email === "lin@example.org" &&
        rows[1].role === "admin";
      checks.lock = await send.isDisabled();
      await settle(0, { duplicate: "lin@example.org" });
      await p.waitForTimeout(100);
      checks.server =
        (await p.getByRole("alert").count()) > 0 &&
        (await email(2).evaluate((el) => el === document.activeElement));
      await email(2).fill("new@example.org");
      await send.click();
      await p.waitForTimeout(60);
      await settle(1, {}, true);
      await p.waitForTimeout(70);
      checks.retry = (await send.isEnabled()) && (await p.getByRole("alert").count()) > 0;
      await send.click();
      await p.waitForTimeout(60);
      await settle(2, {});
      await p.waitForTimeout(100);
      checks.reset =
        (await email(2).count()) === 0 &&
        (await email(1).inputValue()) === "" &&
        (await p
          .getByRole("status")
          .getByText("Sent")
          .or(p.getByText("Sent", { exact: true }))
          .count()) > 0;
    }
    if (task === "search") {
      const input = p.getByLabel("Search");
      const reply = async (index: number, data: unknown, status = 200) => {
        await p.evaluate(
          ({ index, data, status }) =>
            window.pending[index].resolve(Response.json(data, { status })),
          { index, data, status },
        );
        await p.waitForTimeout(50);
      };
      const list = () => p.getByRole("listitem").allTextContents();
      await input.fill("a");
      await input.fill(" a & b ");
      await p.waitForTimeout(95);
      checks.debounce = !(await events()).length;
      await p.waitForTimeout(200);
      const initial = await events<SearchEvent>();
      const url = new URL(initial[0].url);
      checks.query =
        initial.length === 1 &&
        url.pathname === "/members" &&
        url.searchParams.get("q") === "a & b" &&
        !url.searchParams.has("cursor") &&
        initial[0].method === "GET";
      checks.loading = (await p.getByRole("status").count()) > 0;
      await input.fill("new");
      await p.waitForTimeout(300);
      const first = { id: "1", name: "New" };
      await reply(1, { items: [first], next: "page2" });
      await reply(0, { items: [{ id: "0", name: "Old" }] });
      checks.race = (await list()).join() === "New";
      await button("More").click();
      const next = new URL((await events<SearchEvent>())[2].url);
      checks.cursor =
        next.searchParams.get("cursor") === "page2" && next.searchParams.get("q") === "new";
      await reply(2, { message: "busy" }, 503);
      checks.error = (await p.getByRole("alert").count()) === 1 && (await list()).join() === "New";
      await button("Retry").click();
      checks.retry = (await events<SearchEvent>())[3].url === next.href;
      await reply(3, { items: [first, { id: "2", name: "Two" }] });
      checks.append = (await list()).join() === "New,Two" && (await button("More").count()) === 0;
      await input.fill("none");
      checks.clear = (await list()).length === 0;
      await p.waitForTimeout(300);
      await reply(4, { items: [] });
      checks.empty = (await p.getByText("No matches").count()) === 1;
      await input.fill(" ");
      await p.waitForTimeout(275);
      checks.blank = (await events()).length === 5;
    }
    if (task === "save") {
      Object.assign(
        checks,
        await p.evaluate(async () => {
          const invoke = async (statuses: number[], name = "  Ada  ", abort = "") => {
            const calls: { url: string; params: RequestInit }[] = [];
            const controller = new AbortController();
            const api = new window.Api({
              baseUrl: "https://directory.test",
              customFetch: async (url, params) => {
                calls.push({ url: String(url), params: params ?? {} });
                const status = statuses.shift() ?? 500;
                if (abort === "during") controller.abort("stop");
                return Response.json(
                  status === 200 ? { id: "a/b", name: "Ada" } : { message: "Invalid" },
                  { status },
                );
              },
            });
            if (abort === "before") controller.abort("stop");
            let result, error;
            try {
              result = await window.save(api, "a/b", name, '"v1"', controller.signal);
            } catch (e) {
              error = e;
            }
            return { calls, result, error, signal: controller.signal };
          };
          const pass = await invoke([200]),
            call = pass.calls[0];
          const blank = await invoke([200], " "),
            stale = await invoke([412]),
            invalid = await invoke([422]);
          const busy = await invoke([503, 200]),
            down = await invoke([503, 503, 200]),
            bad = await invoke([500]);
          const early = await invoke([200], "Ada", "before"),
            late = await invoke([503, 200], "Ada", "during");
          return {
            path: call?.url === "https://directory.test/members/a%2Fb",
            payload: call?.params.method === "PATCH" && call.params.body === '{"name":"Ada"}',
            etag: new Headers(call?.params.headers).get("If-Match") === '"v1"',
            signal: call?.params.signal === pass.signal,
            success: pass.result?.kind === "ok" && pass.result.member?.name === "Ada",
            blank: !blank.calls.length && blank.result?.message === "Required",
            conflict: stale.result?.kind === "conflict",
            invalid: invalid.result?.message === "Invalid",
            retry: busy.calls.length === 2 && busy.result?.kind === "ok",
            limit:
              down.calls.length === 2 &&
              down.error instanceof Response &&
              down.error.status === 503 &&
              bad.calls.length === 1 &&
              bad.error instanceof Response &&
              bad.error.status === 500,
            abort:
              early.error === "stop" &&
              !early.calls.length &&
              late.calls.length === 1 &&
              late.error === "stop",
          };
        }),
      );
    }
  } catch (error) {
    checks.completed = false;
    writeFileSync(join(dir, "browser.log"), String(error));
  }
  return { checks, pixels };
}
try {
  for (const task of Object.keys(views) as (keyof typeof views)[]) {
    for (const dir of cases(task)) {
      if (existsSync(join(dir, "result.json")) && !process.env.RESCORE) continue;
      const { types, source } = prepare(dir, ["solution.tsx"]);
      const context = await browser.newContext({
        viewport: { width: 480, height: 550 },
        deviceScaleFactor: 1,
      });
      const p = await context.newPage();
      p.setDefaultTimeout(1300);
      await p.route("**/*", (route) => route.abort());
      try {
        await p.setContent('<!doctype html><style>body{margin:0}</style><div id="app"></div>');
        await p.addScriptTag({ content: bundle(dir, task) });
        const result = await evaluate(p, task, dir);
        const contract =
          task !== "form" || (/useFieldArray/.test(source) && /useForm/.test(source));
        record(dir, {
          types,
          contract,
          ...result,
          ok: types && contract && Object.values(result.checks).every(Boolean),
        });
      } catch (error) {
        writeFileSync(join(dir, "browser.log"), String(error));
        record(dir, { types, ok: false });
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
