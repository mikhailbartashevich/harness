// Contract, context with a single substitution point, bad code, good code.
// Assume fresh variables per scenario. Clean and defective variants never share a call.
export const reviews = [
  [
    "Only the newest query may set results. Cancellation can be ignored.",
    "async function search(q){const token=++epoch; const rows=await fetchPage(q); if(§) setRows(rows)}",
    "token<=epoch",
    "token===epoch",
  ],
  [
    "Clearing query must invalidate in-flight results.",
    "async function search(q){§ const r=await api(q); if(t===generation) show(r)}",
    "if(!q)return show([]);const t=++generation;",
    "const t=++generation;if(!q)return show([]);",
  ],
  [
    "Another request may refresh an entry while a mutation is pending. A rollback must preserve that newer data. All cache replacements get a distinct request ID.",
    "const v=entry.requestId;const before=entry.title;entry.title=input;try{await save(input)}catch{if(§)entry.title=before}",
    "entry.title===input",
    "entry.requestId===v",
  ],
  [
    "Two tenants can have the same item id. No sharing. Both components are unrestricted strings.",
    "const tag=(tenant,id)=>§",
    "tenant+':'+id",
    "JSON.stringify([tenant,id])",
  ],
  [
    "Two stores may dispatch edits with the same id. Their pending operations must remain independent. Store is an object.",
    "const pending=new Map();function record(store,id,v){§}",
    "pending.set(id,{store,v})",
    "if(!pending.has(store))pending.set(store,new Map());pending.get(store).set(id,v)",
  ],
  [
    "Each cached list has its own previous title. Restore them after a failure. No concurrent requests.",
    "const prev=rows.map(r=>r.title);rows.forEach(r=>r.title=title);if(!await save())rows.forEach((r,i)=>r.title=§)",
    "prev[0]",
    "prev[i]",
  ],
  [
    "Strict Mode may run setup, cleanup and setup again before the first result. Only the most recent effect can set data.",
    "const live=useRef(false);useEffect(()=>{§},[key])",
    "live.current=true;load(key).then(d=>{if(live.current)setData(d)});return ()=>{live.current=false}",
    "let active=true;load(key).then(d=>{if(active)setData(d)});return ()=>{active=false}",
  ],
  [
    "Abort pending request on unmount or dependency change. load accepts an AbortSignal and handles abort internally.",
    "useEffect(()=>{const c=new AbortController();load(id,c.signal);return §},[id])",
    "c.abort",
    "()=>c.abort()",
  ],
  [
    "Queue tracks the count of active operations. Two can finish in the same React batch.",
    "const [n,setN]=useState(2);function finish(){§}",
    "setN(n-1)",
    "setN(v=>v-1)",
  ],
  [
    "Remove the archived item by stable ID after an arbitrary reorder. IDs are unique.",
    "const archive=async(item,index)=>{await api(item.id);setRows(rows=>§)}",
    "rows.filter((_,i)=>i!==index)",
    "rows.filter(r=>r.id!==item.id)",
  ],
  [
    "Multiple independent submits may fail. Keep all other row errors intact.",
    "const mark=(id,msg)=>setErrors(old=>§)",
    "({[id]:msg,...old})",
    "({...old,[id]:msg})",
  ],
  [
    "Hide an archive button before permissions load. An explicit denial hides it as well.",
    "const canShow=(permissions)=>§",
    "permissions?.archive!==false",
    "permissions?.archive===true",
  ],
  [
    "The test must reject a component that echoes typed input rather than rendering the server response.",
    "server.use(http.patch(url,()=>HttpResponse.json({name:'Ada'})));await user.clear(input);await user.type(input,§);await user.click(save);expect(await screen.findByText('Saved Ada')).toBeVisible()",
    "'Ada'",
    "'ada'",
  ],
  [
    "The test must wait for delayed failure and fail if no alert appears.",
    "await user.click(save);§",
    "waitFor(()=>expect(screen.getByRole('alert')).toBeVisible())",
    "await screen.findByRole('alert')",
  ],
  [
    "The test must prove Save stays locked before the response is released. click resolves after dispatch. The component may render the disabled state on the next tick.",
    "await user.click(save);§;await screen.findByText('Done')",
    "release();await waitFor(()=>expect(save).toBeDisabled())",
    "await waitFor(()=>expect(save).toBeDisabled());release()",
  ],
  [
    "Verify the old row disappears after asynchronous deletion. Missing element must count as success, eventual deletion is guaranteed.",
    "await user.click(remove);await waitFor(()=>expect(screen.§('row',{name:'Ada'})).not.toBeInTheDocument())",
    "getByRole",
    "queryByRole",
  ],
  [
    "Submit must leave an explicit empty nickname intact but use the current name if absent.",
    "const payload={name:§}",
    "form.name || current",
    "form.name ?? current",
  ],
  [
    "Generated PATCH throws a Response for non-2xx. Only 412 maps to conflict. Re-throw all other errors unchanged.",
    "try{return await api.patch()}catch(e){if(§)return conflict;throw e}",
    "e.response?.status===412",
    "e instanceof Response&&e.status===412",
  ],
  [
    "Retry at most once on 503. Do not retry an abort during the first request. The API may ignore cancellation.",
    "signal.throwIfAborted();try{return await send(signal)}catch(e){if(e.status!==503)throw e;§return send(signal)}",
    "",
    "signal.throwIfAborted();",
  ],
  [
    "A failed optional telemetry call must never reject a successful save. log returns a promise that may reject.",
    "const row=await save();try{§}catch{}return row",
    "void log(row)",
    "await log(row)",
  ],
  [
    "Append new IDs exactly once. Incoming pages may contain duplicates within the same page.",
    "const seen=new Set(rows.map(r=>r.id));for(const r of page){if(seen.has(r.id))continue;§rows.push(r)}",
    "",
    "seen.add(r.id);",
  ],
  [
    "Only omit undefined query params. Empty strings, false and zero are valid.",
    "for(const [k,v] of Object.entries(params)){if(§)query.set(k,String(v))}",
    "v",
    "v!==undefined",
  ],
  [
    "On failure restore focus to the input. Disabled inputs cannot receive focus. React commits state asynchronously.",
    "const [saving,setSaving]=useState(true);useLayoutEffect(()=>{§},[saving]);function fail(){setSaving(false);§}return <input ref={ref} disabled={saving}/>",
    "|ref.current?.focus()",
    "if(!saving)ref.current?.focus()|",
  ],
  [
    "Selected option is controlled. A parent can decline an update.",
    "const [local,setLocal]=useState(value);return <input type='radio' checked={§===id} onChange={()=>{setLocal(id);onChange(id)}}/>",
    "local",
    "value",
  ],
  [
    "Debounce requests and cancel obsolete work before a timer fires. Only one timer should remain after changes.",
    "useEffect(()=>{const t=setTimeout(()=>start(q),200);§},[q])",
    "return ()=>clearTimeout(()=>t)",
    "return ()=>clearTimeout(t)",
  ],
];
export function patchCase(i: number, valid: boolean) {
  const [goal, context, bad, good] = reviews[i];
  const parts = (valid ? good : bad).split("|");
  return [
    goal,
    context.split("§").length === 2
      ? context.replace("§", valid ? good : bad)
      : context.replaceAll("§", () => parts.shift()!),
  ];
}
