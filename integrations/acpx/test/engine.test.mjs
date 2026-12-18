import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { executeTurn, closeBinding, validateResume, workOrder, runtimeOptions } from '../src/engine.mjs';
import { loadBinding, readJSON, paths } from '../src/state.mjs';
import { fixture, fakeAcpx, lifecycleEvidence, deferred, sleep } from './helpers.mjs';
import { createAdmissionOwner, initializeLifecycleJournal, createLifecycleJournal } from '../src/lock-recovery.mjs';
import { digest } from '../src/state.mjs';
async function setup(t,behavior={}){const f=await fixture();t.after(f.cleanup);f.processEvidence=lifecycleEvidence(f.syntheticPid);return {...f,api:fakeAcpx(behavior)}}
let requestSerial=0;
const run=async(f,extra={})=>{
 const requestId=`00000000-0000-0000-0000-${String(++requestSerial).padStart(12,'0')}`;
 const owner=await createAdmissionOwner({session:f.binding.id,requestId,cwd:f.cwd,route:'worker',permissions:'read',workspaceKey:digest(f.cwd),processEvidence:f.processEvidence});
 await initializeLifecycleJournal({config:f.config,owner});
 return executeTurn({config:f.config,selection:f.selection,binding:f.binding,text:'Fix the fixture.',isNew:true,acpx:f.api,requestId,
  lifecycleJournal:createLifecycleJournal({config:f.config,owner}),processEvidence:f.processEvidence,...extra});
};

test('new work creates one persistent session; canonical result and cleanup are separate',async t=>{
 const f=await setup(t);const r=await run(f);
 assert.equal(r.runtime_status,'completed');assert.equal(r.cleanup,'confirmed');assert.equal(r.task_acceptance,'unverified');
 assert.equal(f.api.calls.filter(c=>c[0]==='ensure').length,1);
 assert.equal(f.api.calls.find(c=>c[0]==='ensure')[1].mode,'persistent');
 assert.equal(r.adapter_reported_session_usage,null);assert.equal(r.adapter_reported_per_request_usage_omitted,false);assert.equal(r.provider_identity_verified,false);
 assert.equal((await readJSON(r.receipt_path,{privateFile:true})).request_id,r.request_id);
});
test('continue does not call ensure/new and uses the exact stored handle',async t=>{
 const f=await setup(t);await run(f);const id=f.binding.handle.backendSessionId;
 await run(f,{isNew:false,text:'Keep legacy behavior too.'});
 assert.equal(f.api.calls.filter(c=>c[0]==='ensure').length,1);
 assert.equal(f.api.calls.filter(c=>c[0]==='start').length,2);
 assert.equal(f.binding.handle.backendSessionId,id);
});
test('read-to-full increment reuses the same conversation but new permissions',async t=>{
 const f=await setup(t);await run(f);
 const r=await run(f,{isNew:false,selection:{...f.selection,permissions:'full'}});
 assert.equal(r.permissions,'full');assert.equal(f.api.calls.at(-2)?.[0],'start');
 assert.equal(f.api.calls.filter(c=>c[0]==='start').at(-1)[2].permissionMode,'approve-all');
 assert.equal(f.api.calls.filter(c=>c[0]==='ensure').length,1);
});
test('missing saved ACP state fails before a prompt and never creates a replacement',async t=>{
 const f=await setup(t);await run(f);f.api.records.clear();
 const r=await run(f,{isNew:false});assert.equal(r.error_code,'CONTINUITY_LOST');assert.equal(r.runtime_status,'failed');
 assert.equal(f.api.calls.filter(c=>c[0]==='start').length,1);assert.equal(f.api.calls.filter(c=>c[0]==='ensure').length,1);
});
test('mutated record command is rejected before execution',async t=>{
 const f=await setup(t);await run(f);f.api.records.get(f.binding.handle.acpxRecordId).agentArgv=['/different'];
 const r=await run(f,{isNew:false});assert.equal(r.error_code,'ROUTE_CHANGED');assert.equal(f.api.calls.filter(c=>c[0]==='start').length,1);
});
test('oneshot handle corruption cannot enable allow-new fallback',async t=>{
 const f=await setup(t);await run(f);f.binding.handle.runtimeSessionName=JSON.stringify({mode:'oneshot',acpxRecordId:f.binding.handle.acpxRecordId});
 const r=await run(f,{isNew:false});assert.equal(r.error_code,'UNSAFE_HANDLE');assert.equal(f.api.calls.filter(c=>c[0]==='start').length,1);
});
test('route fingerprint change rejects continuation',async t=>{
 const f=await setup(t);await run(f);
 const r=await run(f,{isNew:false,selection:{...f.selection,fingerprint:'changed'}});assert.equal(r.error_code,'ROUTE_CHANGED');
});
test('raw thought and tool output are excluded; output excerpt is bounded',async t=>{
 const f=await setup(t,{events:[{type:'text_delta',stream:'thought',text:'DO_NOT_RETURN'},{type:'tool_call',text:'RAW_SECRET'},{type:'text_delta',text:'x'.repeat(20000)}]});
 const r=await run(f);assert.equal(r.output_excerpt.length,8192);assert.equal(r.output_truncated,true);assert.ok(!JSON.stringify(r).includes('DO_NOT_RETURN'));assert.ok(!JSON.stringify(r).includes('RAW_SECRET'));
});
test('closing observation does not call cancel and still awaits the canonical result',async t=>{
 const f=await setup(t,{delay:30});const start=Date.now();
 const r=await run(f,{observer:async(e,turn)=>{await turn.closeStream()}});
 assert.equal(r.runtime_status,'completed');assert.equal(f.api.calls.filter(c=>c[0]==='cancel').length,0);assert.ok(Date.now()-start>=20);
});
test('stream failure cannot be masked by an eventual successful result',async t=>{
 const f=await setup(t,{streamError:true});const r=await run(f);assert.equal(r.runtime_status,'failed');assert.equal(r.error_code,'STREAM_ERROR');assert.ok(f.api.calls.some(c=>c[0]==='cancel'));
});
test('cancellation returns a cancelled terminal, not successful acceptance',async t=>{
 const gate=deferred(),f=await setup(t,{firstTurnGate:gate.promise}),c=new AbortController();
 const pending=run(f,{signal:c.signal});let settled=false,r;
 pending.then(()=>{settled=true;},()=>{settled=true;});
 try {
  // Hold the result and cancel an acknowledged prompt. A fixed 25ms delay can
  // instead interrupt initialization on slower filesystems, whose cleanup is
  // correctly unconfirmed while the initialization promise remains unsettled.
  const end=Date.now()+5000;
  while(!f.binding.active_turn?.prompt_started_at){
   assert.equal(settled,false,'the turn ended before prompt acknowledgement');
   assert.ok(Date.now()<end,'prompt acknowledgement was not observed');await sleep(5);
  }
 } finally {c.abort();gate.resolve();r=await pending;}
 assert.ok(r.budget.prompt_started_at);
 assert.equal(r.runtime_status,'cancelled');assert.equal(r.task_acceptance,'unverified');assert.equal(r.cleanup,'confirmed');
});
test('pre-aborted request does not initialize or prompt',async t=>{
 const f=await setup(t);const c=new AbortController();c.abort();const r=await run(f,{signal:c.signal});
 assert.equal(r.runtime_status,'cancelled');assert.equal(f.api.calls.length,0);
 assert.equal(r.activity.event_count,0);assert.equal(r.activity.first_event_at,null);assert.equal(r.activity.last_event_at,null);
 assert.equal(r.activity.last_event_type,null);assert.equal(r.activity.last_event_age_ms,null);
 assert.equal(r.budget.task_deadline_at,null);assert.equal(r.budget.task_elapsed_ms,null);
});
test('activity categorizes unknown event types without retaining producer-controlled names',async t=>{
 const f=await setup(t,{events:[{type:'PRIVATE_EVENT_TYPE',payload:'PRIVATE_EVENT_PAYLOAD'}]});const r=await run(f);
 assert.equal(r.activity.event_count,1);assert.equal(r.activity.last_event_type,'other');
 assert.ok(!JSON.stringify(r).includes('PRIVATE_EVENT_'));
});
test('activity persistence failure is additive, retains prompt acknowledgement and does not retry or cancel work',async t=>{
 const gate=deferred(),started=deferred();
 const f=await setup(t,{firstTurnGate:gate.promise,onStart:input=>started.resolve(input.requestId)});
 const p=paths(f.config.stateDir,f.binding.id);
 // An unsafe telemetry-directory target deterministically rejects the optional
 // write while all canonical binding/receipt paths remain writable.
 await fs.writeFile(p.activity,'synthetic obstruction',{mode:0o600});
 const pending=run(f);let receipt,requestId;
 try {
  requestId=await started.promise;
  const end=Date.now()+2000;
  while(!(await loadBinding(f.config.stateDir, f.binding.id)).active_turn?.prompt_started_at){
   assert.ok(Date.now()<end,'prompt acknowledgement was not retained');await sleep(5);
  }
  await fs.unlink(p.activity);
  await sleep(300);
  await assert.rejects(fs.stat(p.activity),{code:'ENOENT'});
 } finally {gate.resolve();receipt=await pending;}
 assert.equal(receipt.request_id,requestId);assert.equal(receipt.runtime_status,'completed');
 assert.equal(receipt.activity_warning,'ACTIVITY_PERSISTENCE_FAILED');assert.equal(receipt.error_code,null);
 assert.equal(receipt.cleanup,'confirmed');assert.ok(receipt.activity.event_count>0);
 assert.equal(f.api.calls.filter(call=>call[0]==='cancel').length,0);
 await assert.rejects(fs.stat(p.activity),{code:'ENOENT'});
});
test('an absent runtime event interface is explicit and cannot fabricate a normal stream',async t=>{
 const f=await setup(t,{delay:100});const create=f.api.createAcpRuntime.bind(f.api);
 f.api.createAcpRuntime=options=>{
  const runtime=create(options),start=runtime.startTurn.bind(runtime);
  runtime.startTurn=input=>({...start(input),events:undefined});return runtime;
 };
 const receipt=await run(f);
 assert.equal(receipt.runtime_status,'failed');assert.equal(receipt.error_code,'EVENT_STREAM_UNAVAILABLE');
 assert.equal(receipt.activity.event_count,0);
 const saved=await readJSON(path.join(paths(f.config.stateDir,f.binding.id).activity,`${receipt.request_id}.json`),{privateFile:true});
 assert.equal(saved.transport_state,'absent');assert.equal(saved.frozen,true);
});
test('a held prompt acknowledgement write cannot delay deadline cancellation or overwrite a finalized binding',async t=>{
 const f=await setup(t);const create=f.api.createAcpRuntime.bind(f.api),cancelled=deferred(),writeGate=deferred(),writeDone=deferred();
 const turnResult=deferred(),eventsDone=deferred(),writeHeld=deferred();
 f.api.createAcpRuntime=options=>{
  const runtime=create(options);
  runtime.startTurn=()=>({promptStarted:Promise.resolve(),result:turnResult.promise,
   events:{async *[Symbol.asyncIterator](){await eventsDone.promise;}},
   cancel:async()=>{cancelled.resolve(held);turnResult.resolve({status:'cancelled'});eventsDone.resolve();},
   closeStream:async()=>eventsDone.resolve(),
  });
  return runtime;
 };
 const p=paths(f.config.stateDir,f.binding.id),rename=fs.rename;
 let held=false,receipt;
 fs.rename=async(from,to)=>{
  if(to===p.binding&&!held&&JSON.parse(await fs.readFile(from,'utf8')).active_turn?.prompt_started_at){
   held=true;writeHeld.resolve();await writeGate.promise;
   try{return await rename(from,to);}finally{writeDone.resolve();}
  }
  return rename(from,to);
 };
 // The route also bounds initialization. Start the cancellation watchdog only
 // once the acknowledgement write is held, after the launch journal is ready.
 const pending=run(f,{selection:{...f.selection,route:{...f.selection.route,timeoutMs:500}},cleanupMs:50});
 let cancelWait;
 try {
  await Promise.race([writeHeld.promise,pending.then(r=>assert.fail(`Turn ended before the held write: ${r.error_code}`))]);
  const heldAtCancel=await Promise.race([cancelled.promise,new Promise((_,reject)=>{cancelWait=setTimeout(()=>reject(new Error('task deadline did not cancel while acknowledgement persistence was held')),750);})]);
  assert.equal(heldAtCancel,true);
  receipt=await pending;
  assert.equal(receipt.budget.task_ms,500);
  assert.equal(receipt.error_code,'TURN_TIMEOUT');assert.equal(receipt.runtime_status,'failed');assert.equal(receipt.cleanup,'unconfirmed');
  const before=await readJSON(p.binding,{privateFile:true});
  assert.equal(before.active_turn.request_id,receipt.request_id);assert.equal(before.active_turn.prompt_started_at,undefined);
  assert.equal(before.lastReceipt,undefined,'an unsettled earlier binding writer must retain the marker and never race final binding publication');
 } finally {
  clearTimeout(cancelWait);
  writeGate.resolve();if(held)await writeDone.promise;
  fs.rename=rename;await pending;
 }
 const after=await readJSON(p.binding,{privateFile:true});
 assert.equal(after.active_turn.request_id,receipt.request_id);assert.ok(after.active_turn.prompt_started_at);
 assert.equal(after.lastReceipt,undefined);
 const {localStatus}=await import('../src/cli.mjs');
 const recovered=await localStatus(f.config,after);
 assert.equal(recovered.last_runtime_status,'failed');assert.equal(recovered.last_error_code,'TURN_TIMEOUT');
 assert.equal(recovered.receipt_evidence.source,'active_turn');assert.equal(recovered.cleanup,'unconfirmed');
});
test('cleanup failure is explicit and cannot be claimed complete',async t=>{
 const f=await setup(t,{cleanupError:true});const r=await run(f);assert.equal(r.cleanup,'unconfirmed');assert.ok(r.error_code);
 await assert.rejects(closeBinding({config:f.config,binding:f.binding}),{code:'CLEANUP_UNCONFIRMED'});
});
test('a live adapter observed after close keeps cleanup unconfirmed',async t=>{
 const f=await setup(t,{leakedProcess:true});const r=await run(f);assert.equal(r.cleanup,'unconfirmed');
});
test('session identity drift in final status invalidates completion',async t=>{
 const f=await setup(t,{changedSession:'someone-else'});const r=await run(f);assert.equal(r.runtime_status,'failed');assert.equal(r.error_code,'CONTINUITY_LOST');
});
test('agent-reported usage stays compact and never fabricates billing proof',async t=>{
 const usage={cumulative:{inputTokens:9},cost:{amount:0,currency:'USD'},perRequest:Object.fromEntries(Array.from({length:1000},(_,i)=>[`request-${i}`,{inputTokens:i}]))};
 const f=await setup(t,{usage});const r=await run(f);
 assert.deepEqual(r.adapter_reported_session_usage,{cumulative:usage.cumulative,cost:usage.cost});
 assert.equal(r.adapter_reported_per_request_usage_omitted,true);assert.equal(r.advertised_model,null);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<20000);
});
test('usage reported only per request keeps totals unknown instead of fabricated',async t=>{
 const f=await setup(t,{usage:{perRequest:{'request-1':{inputTokens:3}}}});const r=await run(f);
 assert.equal(r.adapter_reported_session_usage,null);assert.equal(r.adapter_reported_per_request_usage_omitted,true);
});
test('logical close retains history and disallows later continuation',async t=>{
 const f=await setup(t);const r=await run(f);await closeBinding({config:f.config,binding:f.binding});
 assert.equal((await readJSON(r.receipt_path,{privateFile:true})).runtime_status,'completed');
 const next=await run(f,{isNew:false});assert.equal(next.error_code,'SESSION_CLOSED');
});
test('registry admits only the selected named route',async t=>{
 const f=await setup(t);await run(f);const options=f.api.calls.find(c=>c[0]==='ensure')[2];
 assert.throws(()=>options.agentRegistry.resolve('claude'),{code:'UNKNOWN_ROUTE'});assert.deepEqual(options.mcpServers,[]);assert.equal(options.nonInteractivePermissions,'deny');
});
// These assertions cover the generated authorization wording and the option
// mapping. They are not evidence that read mode enforces a filesystem boundary.
test('generated work order states distinct read and full permission-response rules',()=>{
 const read=workOrder('Fix the synthetic importer.','read'),full=workOrder('Fix the synthetic importer.','full');
 assert.match(read,/approve-reads/);assert.match(read,/not authorized to modify files or run mutating commands/);
 assert.match(read,/report proposed changes/);assert.match(read,/not enforcement and not an OS sandbox/);
 assert.ok(!/not authorized to modify files/.test(full));
 assert.match(full,/approve-all/);assert.match(full,/authority still comes only from this work order and the current task/);
 assert.match(full,/not an OS sandbox/);
 // The handed-over work order itself is never dropped.
 assert.match(read,/Fix the synthetic importer\./);assert.match(full,/Fix the synthetic importer\./);
});
test('an unknown permission policy is rejected instead of producing vague wording',()=>{
 for(const bad of ['write','READ','',undefined,null,Object.create(null)])assert.throws(()=>workOrder('x',bad),{code:'BAD_PERMISSIONS'});
});
test('runtimeOptions maps read and full to ACP permission-response modes only',async t=>{
 const f=await setup(t);const store={load:async()=>null};
 assert.equal(runtimeOptions(f.selection,store,{}).permissionMode,'approve-reads');
 assert.equal(runtimeOptions({...f.selection,permissions:'full'},store,{}).permissionMode,'approve-all');
 assert.equal(runtimeOptions(f.selection,store,{}).nonInteractivePermissions,'deny');
});
test('timed-out initialization retains uncertainty and blocks late launch admission',async t=>{
 const f=await setup(t,{initHang:true});
 const r=await run(f,{selection:{...f.selection,route:{...f.selection.route,timeoutMs:100}},cleanupMs:50});
 assert.equal(r.error_code,'INIT_TIMEOUT');assert.equal(r.cleanup,'unconfirmed');
 assert.equal(f.api.calls.filter(c=>c[0]==='shutdown').length,1);
 const life=f.api.calls.find(c=>c[0]==='ensure')[2].processLifecycle;
 await assert.rejects(life.onBeforeSpawn({launchId:'late'}),{code:'LAUNCH_AFTER_STOP'});
 assert.equal(f.api.calls.filter(c=>c[0]==='start').length,0);
});
test('cancellation before ensureSession returns shuts down the owned runtime without submitting a prompt', async t => {
 const f = await setup(t);
 const controller = new AbortController();
 const create = f.api.createAcpRuntime;
 f.api.createAcpRuntime = options => {
  const runtime = create(options);
  const ensure = runtime.ensureSession;
  runtime.ensureSession = async input => {
   const handle = await ensure(input);
   // The adapter is live, but cancellation wins before the caller has a handle.
   controller.abort();
   return handle;
  };
  return runtime;
 };
 const receipt = await run(f, {signal: controller.signal});
 assert.deepEqual(f.api.calls.map(call => call[0]), ['ensure', 'shutdown']);
 assert.equal(receipt.runtime_status, 'cancelled');
 assert.equal(receipt.error_code, 'CANCEL_REQUESTED');
 assert.equal(receipt.cleanup, 'confirmed');
 assert.equal(receipt.budget.prompt_started_at, null);
 assert.equal(f.binding.handle, null);
});
test('failed runtime return does not automatically retry a potentially effectful work order',async t=>{
 const f=await setup(t,{terminal:{status:'failed',error:{code:'REMOTE_FAILURE'}}});const r=await run(f);
 assert.equal(r.runtime_status,'failed');assert.equal(r.error_code,'REMOTE_FAILURE');assert.equal(f.api.calls.filter(c=>c[0]==='start').length,1);
});
test('preflight rejection does not manufacture a cleanup failure or reopen an old connection',async t=>{
 const f=await setup(t);await run(f);f.api.records.clear();const closes=f.api.calls.filter(c=>c[0]==='close').length;
 const r=await run(f,{isNew:false});assert.equal(r.cleanup,'confirmed');assert.equal(r.runtime_status,'failed');assert.equal(f.api.calls.filter(c=>c[0]==='close').length,closes);
});
test('an explicitly requested model must be advertised before any prompt',async t=>{
 const f=await setup(t);const selection={...f.selection,route:{...f.selection.route,sessionOptions:{model:'synthetic-required-model'}}};
 const r=await run(f,{selection});assert.equal(r.error_code,'MODEL_UNVERIFIED');assert.equal(f.api.calls.filter(c=>c[0]==='start').length,0);
});
test('matching advertised model allows execution without claiming provider verification',async t=>{
 const f=await setup(t,{models:{currentModelId:'synthetic-required-model'}});const selection={...f.selection,route:{...f.selection.route,sessionOptions:{model:'synthetic-required-model'}}};
 const r=await run(f,{selection});assert.equal(r.runtime_status,'completed');assert.equal(r.advertised_model,'synthetic-required-model');assert.equal(r.provider_identity_verified,false);
});
test('private diagnostics retain error detail but receipts do not expose raw error text',async t=>{
 const f=await setup(t,{cleanupError:true});const r=await run(f);assert.ok(r.diagnostic_path);assert.ok(!JSON.stringify(r).includes('synthetic cleanup failure'));assert.equal((await readJSON(r.diagnostic_path,{privateFile:true})).message,'synthetic cleanup failure');
});

// ---------------------------------------------------------------------------
// v3: observations + active-turn evidence (collector is additive, non-blocking)
// ---------------------------------------------------------------------------
test('a structured runtime failure is captured as a bounded observation on the receipt',async t=>{
 const f=await setup(t,{terminal:{status:'failed',error:{code:'RUNTIME',detailCode:'AUTH_REQUIRED',retryable:true}}});
 const r=await run(f);
 assert.equal(r.runtime_status,'failed');
 assert.equal(r.error_code,'RUNTIME');
 assert.equal(r.observations.coverage,'runtime_codes_only');
 assert.equal(r.observations.events.length,1);
 const observation=r.observations.events[0];
 assert.ok(!Number.isNaN(Date.parse(observation.at)));
 assert.deepEqual({...observation,at:undefined},{at:undefined,source:'acpx.runtime',kind:'runtime_code',request_id:r.request_id,code:'RUNTIME',detail_code:'AUTH_REQUIRED',retryable:true});
 assert.equal(r.observations.omitted,0);
});
test('a successful turn records no observation and never fabricates an HTTP status',async t=>{
 const f=await setup(t,{events:[{type:'text_delta',stream:'output',text:'HTTP 429 rate limit exceeded'}]});
 const r=await run(f);
 assert.equal(r.runtime_status,'completed');
 assert.equal(r.observations.coverage,'none');
 assert.deepEqual(r.observations.events,[]);
 assert.ok(!JSON.stringify(r.observations).includes('429'));
});
test('the collector cannot mask an eventual successful result',async t=>{
 // A failing stream still yields the canonical failed terminal, unaffected by the collector.
 const f=await setup(t,{streamError:true});
 const r=await run(f);
 assert.equal(r.runtime_status,'failed');
 assert.equal(r.error_code,'STREAM_ERROR');
 // STREAM_ERROR is not an acpx runtime output code, so no observation is invented.
 assert.equal(r.observations.coverage,'none');
});
test('a started turn writes an active-turn marker that is cleared on terminal',async t=>{
 const {deferred}=await import('./helpers.mjs');
 const gate=deferred(),started=deferred();
 const f=await setup(t,{firstTurnGate:gate.promise,onStart:input=>started.resolve(input.requestId)});
 const bindingPath=paths(f.config.stateDir,f.binding.id).binding;
 const pending=run(f);
 let seen,receipt;
 try {
   // The gate holds the result, but prompt acknowledgement can still
   // replace the binding during a read. Use the same reader as status.
   await Promise.race([started.promise,pending.then(()=>assert.fail('Turn ended before start'))]);
   seen=(await loadBinding(f.config.stateDir, f.binding.id)).active_turn;
 } finally { gate.resolve();receipt=await pending; }
 assert.equal(seen?.request_id,receipt.request_id);
 assert.equal((await readJSON(bindingPath,{privateFile:true})).active_turn,undefined);
});
test('a cancelled turn leaves no active-turn marker behind',async t=>{
 const {deferred}=await import('./helpers.mjs');
 const gate=deferred(),started=deferred();
 const f=await setup(t,{firstTurnGate:gate.promise,onStart:input=>started.resolve(input.requestId)});
 const c=new AbortController(),pending=run(f,{signal:c.signal});
 let receipt;
 try {
   await Promise.race([started.promise,pending.then(()=>assert.fail('Turn ended before cancellation'))]);
   c.abort();
 } finally { gate.resolve();receipt=await pending; }
 assert.equal(receipt.runtime_status,'cancelled');
 assert.equal((await readJSON(paths(f.config.stateDir,f.binding.id).binding,{privateFile:true})).active_turn,undefined);
});

test('failure closes launch admission before cancellation or connection cleanup can reconnect',async t=>{
 const f=await setup(t,{streamError:true});
 const create=f.api.createAcpRuntime.bind(f.api);const denied=[];
 f.api.createAcpRuntime=options=>{
  const runtime=create(options),start=runtime.startTurn.bind(runtime),close=runtime.close.bind(runtime);
  const late=async id=>{
   try{await options.processLifecycle.onBeforeSpawn({launchId:id});denied.push('admitted')}
   catch(error){denied.push(error.code)}
  };
  runtime.startTurn=input=>{
   const turn=start(input),cancel=turn.cancel.bind(turn);
   turn.cancel=async input=>{await late('after-failure');return cancel(input)};
   return turn;
  };
  runtime.close=async input=>{await late('during-cleanup');return close(input)};
  return runtime;
 };
 const receipt=await run(f);
 assert.equal(receipt.error_code,'STREAM_ERROR');
 assert.deepEqual(denied,['LAUNCH_AFTER_STOP','LAUNCH_AFTER_STOP']);
 assert.equal(receipt.cleanup,'confirmed');
});

test('adapter_reported_turn_usage captures only the current requestId and ignores prototype keys',async t=>{
 const reqOnly='00000000-0000-0000-0000-000000009001';
 const f1=await setup(t,{usage:{perRequest:{[reqOnly]:{inputTokens:12,outputTokens:5,cachedReadTokens:7,cachedWriteTokens:2,thoughtTokens:1,totalTokens:17}}}});
 const r1=await run(f1,{requestId:reqOnly});
 assert.deepEqual(r1.adapter_reported_turn_usage,{inputTokens:12,outputTokens:5,cachedReadTokens:7,cachedWriteTokens:2,thoughtTokens:1,totalTokens:17});
 assert.equal(r1.adapter_reported_per_request_usage_omitted,false);

 const reqMulti='00000000-0000-0000-0000-000000009002';
 const f2=await setup(t,{usage:{perRequest:{'older-req':{totalTokens:99},[reqMulti]:{inputTokens:8,outputTokens:4,totalTokens:12}}}});
 const r2=await run(f2,{requestId:reqMulti});
 assert.deepEqual(r2.adapter_reported_turn_usage,{inputTokens:8,outputTokens:4,totalTokens:12});
 assert.equal(r2.adapter_reported_per_request_usage_omitted,true);

 const f3=await setup(t,{usage:{perRequest:{'other':{totalTokens:1}}}});
 const r3=await run(f3,{requestId:'toString'});
 assert.equal(r3.adapter_reported_turn_usage,null);
});

test('runtimeOptions configures agentProcessEnvAllow with complete isolated env and passEnv',async t=>{
 const f=await setup(t);
 const selection={...f.selection,route:{...f.selection.route,passEnv:['SYNTHETIC_API_KEY']}};
 const posix=runtimeOptions(selection,{load:async()=>null},{},'darwin');
 for(const key of ['HOME','USERPROFILE','PATH','LANG','TMPDIR','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME','XDG_STATE_HOME','CODEX_HOME','CLAUDE_CONFIG_DIR','SYNTHETIC_API_KEY'])
  assert.ok(posix.agentProcessEnvAllow.includes(key),`POSIX allowlist missing ${key}`);
 assert.equal(posix.agentProcessEnvAllow.includes('COMSPEC'),false);

 const win=runtimeOptions(selection,{load:async()=>null},{},'win32');
 for(const key of ['TEMP','TMP','APPDATA','LOCALAPPDATA','SystemRoot','windir','COMSPEC','PATHEXT','CODEX_HOME','SYNTHETIC_API_KEY'])
  assert.ok(win.agentProcessEnvAllow.includes(key),`Windows allowlist missing ${key}`);
});

test('compaction requires an identified completed update even when summaries or errors arrive', async context => {
 const events = ['in_progress', 'failed', 'cancelled'].map(status => ({
  type: 'status', tag: 'compaction_update', compaction: { compactionId: status, status },
 }));
 events.push(
  { type: 'status', tag: 'compaction_summary_chunk', compaction: { compactionId: 'summary', summary: 'PRIVATE_SUMMARY' } },
  { type: 'status', tag: 'compaction_update', compaction: { status: 'completed' } },
  { type: 'status', tag: 'other', compaction: { compactionId: 'other', status: 'completed' } },
 );
 const receipt = await run(await setup(context, { events }));
 assert.equal(receipt.activity.compaction_count, 0);
 assert.equal(receipt.activity.compaction_count_truncated, false);
 assert.ok(!JSON.stringify(receipt).includes('PRIVATE_SUMMARY'));
});

test('compaction count saturates explicitly and repeated completions cannot inflate it', async context => {
 const completed = index => ({ type: 'status', tag: 'compaction_update', compaction: { compactionId: `PRIVATE_ID_${index}`, status: 'completed' } });
 const events = Array.from({ length: 64 }, (_, index) => completed(index));
 const exact = await run(await setup(context, { events: [...events, completed(63)] }));
 assert.equal(exact.activity.compaction_count, 64);
 assert.equal(exact.activity.compaction_count_truncated, false);
 const saturated = await run(await setup(context, { events: [...events, completed(64), completed(64), completed(65)] }));
 assert.equal(saturated.activity.compaction_count, 64);
 assert.equal(saturated.activity.compaction_count_truncated, true);
 assert.ok(!JSON.stringify(saturated).includes('PRIVATE_ID_'));
});

test('compaction events count unique compactions without leaking summary or error prose',async t=>{
 const f=await setup(t,{events:[
  {type:'status',tag:'compaction_update',text:'compaction in_progress',compaction:{compactionId:'c1',status:'in_progress'}},
  {type:'status',tag:'compaction_summary_chunk',text:'compaction summary',compaction:{compactionId:'c1',summary:'PRIVATE_COMPACTION_PROSE'}},
  {type:'status',tag:'compaction_update',text:'compaction completed',compaction:{compactionId:'c1',status:'completed',summary:'PRIVATE_COMPACTION_PROSE',error:'PRIVATE_COMPACTION_ERR'}},
  {type:'status',tag:'compaction_update',text:'compaction completed',compaction:{compactionId:'c2',status:'completed'}},
 ]});
 const r=await run(f);
 assert.equal(r.activity.event_count,4);
 assert.equal(r.activity.compaction_count,2);
 const saved=await readJSON(path.join(paths(f.config.stateDir,f.binding.id).activity,`${r.request_id}.json`),{privateFile:true});
 assert.equal(saved.activity.compaction_count,2);
 assert.ok(!JSON.stringify(r).includes('PRIVATE_COMPACTION_'));
 assert.ok(!JSON.stringify(saved).includes('PRIVATE_COMPACTION_'));
});
