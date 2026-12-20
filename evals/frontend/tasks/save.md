In solution.tsx export async function save(api:Api<unknown>,id:string,name:string,etag:string,signal:AbortSignal).
Use the generated updateMember method. Percent-encode the path segment. Set If-Match to the supplied ETag and forward signal. Trim the name. Never mutate the client.
Return {kind:"ok",member:Member} on success. A blank name must return {kind:"invalid",message:"Required"} without a request.
For HTTP 412 return {kind:"conflict"}. For 422 return {kind:"invalid",message:serverMessage} using the Problem payload.
For 503 retry exactly once, using the same options. Never retry another failure. Propagate network errors and other responses unchanged.
An already aborted signal must throw signal.reason without any request. Check again before retry.
