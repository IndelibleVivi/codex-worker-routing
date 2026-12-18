import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { atomicJSON, paths } from '../src/state.mjs';
import { loadConfig, selectRoute, executionIdentity } from '../src/config.mjs';
export const sleep = ms => new Promise(r => setTimeout(r,ms));
export function deferred() { let resolve,reject; const promise = new Promise((a,b)=>{resolve=a;reject=b;}); return {promise,resolve,reject}; }
/**
 * Deterministic host-process double for unit contracts. It models live,
 * exit/reuse and explicit unavailable states; process-system integration tests
 * use real synthetic children and the production inspector instead.
 */
export function syntheticEvidence({ boot='synthetic-boot/1', host='f'.repeat(64), alive=[], unavailable=false, groupOwner=process.pid }={}) {
 const rows=new Map(), state={boot,host,rows,unavailable};
 const groupState={live:new Set(),uncertain:false};
 const identity=(pid,parent=null,start=`synthetic-${pid}`,group=typeof groupOwner==='function'?groupOwner(pid):groupOwner)=>({schema:'cwr.acp.process-identity/1',pid,parent_pid:parent,process_group:Number.isSafeInteger(group)?group:null,start,executable_hint:null});
 for(const value of alive)rows.set(value.pid,identity(value.pid,value.parent_pid??null,value.start));
 return {
  state,
  async boot(){if(state.unavailable)throw Object.assign(new Error('synthetic unavailable'),{code:'PROCESS_IDENTITY_UNAVAILABLE'});return state.boot},
  async snapshot(){if(state.unavailable)throw Object.assign(new Error('synthetic unavailable'),{code:'PROCESS_IDENTITY_UNAVAILABLE'});return [...rows.values()]},
  async host(){return state.host},
  async identity(pid){if(state.unavailable)throw Object.assign(new Error('synthetic unavailable'),{code:'PROCESS_IDENTITY_UNAVAILABLE'});const row=rows.get(pid);return row?structuredClone(row):null},
  groupState,
  groupExists(group){if(groupState.uncertain)return {state:'uncertain',code:'GROUP_PROBE_DENIED'};return {state:groupState.live.has(group)?'live':'absent'}},
  add(pid,parent=null,start=`synthetic-${pid}`,group){rows.set(pid,identity(pid,parent,start,group))},
  remove(pid){rows.delete(pid)},
 };
}
export function lifecycleEvidence(pid=12345) {
 const evidence=syntheticEvidence({groupOwner:process.pid,alive:[{pid:process.pid},{pid,parent_pid:process.pid}]});
 evidence.groupState.live.add(process.pid);
 return evidence;
}
// A synthetic worker home under the fixture root, disjoint from every other
// route home and from the granted workspace.
export const homeFor = (root, name) => path.join(root, `${name}-home`);
// A route record with the fixture defaults. `argv[0]` must already exist as a
// launchable file when a test expects the route to be selectable.
export function routeFor(root, cwd, over = {}) {
  const { __name: name = 'worker', ...fields } = over;
  return {
    enabled: true, argv: [process.execPath], workerHome: homeFor(root, name),
    workspaces: [cwd], passEnv: [], contextRevision: 'synthetic-v1', maxPermissions: 'full',
    sessionOptions: {}, timeoutMs: 2000, ...fields,
  };
}
export async function fixture(overrides={}) {
  const lexicalRoot = await fs.mkdtemp(path.join(os.tmpdir(),'cwr-test-'));
  // Match production config loading, which canonicalizes an existing system
  // ancestor before applying strict no-symlink checks to managed descendants.
  // On macOS os.tmpdir() is normally under /var, an OS-owned symlink to
  // /private/var; retaining the lexical path would bypass that entry contract.
  const root = await fs.realpath(lexicalRoot);
  await fs.chmod(root,0o700);
  const cwd=path.join(root,'workspace'); await fs.mkdir(cwd,{mode:0o700});
  const configFile=path.join(root,'routes.json');
  const raw={schema:'cwr.acp.config/1',stateDir:path.join(root,'state'),routes:{worker:{enabled:true,argv:[process.execPath],workerHome:path.join(root,'worker-home'),workspaces:[cwd],passEnv:[],contextRevision:'synthetic-v1',maxPermissions:'full',sessionOptions:{},timeoutMs:2000,...overrides}}};
  await fs.writeFile(configFile,JSON.stringify(raw),{mode:0o600});
  const config=await loadConfig(configFile);
  const selection=await selectRoute(config,'worker',cwd);
  const binding={schema:'cwr.acp.binding/1',id:randomUUID(),route:'worker',executionIdentity:executionIdentity(selection),cwd:selection.cwd,closed:false,handle:null};
  await atomicJSON(paths(config.stateDir,binding.id).binding,binding);
  const orderFile=path.join(root,'order.md');await fs.writeFile(orderFile,'Investigate the synthetic importer.');
  const syntheticPid=20000+Math.floor(Math.random()*10000);
  return {root,cwd,raw,configFile,config,selection,binding,orderFile,
    processEvidence:syntheticEvidence({alive:[{pid:process.pid},{pid:syntheticPid,parent_pid:process.pid}]}),
    syntheticPid,
    cleanup:()=>fs.rm(root,{recursive:true,force:true})};
}

/** Contract double only. Does NOT implement ACP or substitute for test:acpx. */
export function fakeAcpx(behavior={}) {
  const records=new Map(), calls=[];
  // The lifecycle hook must observe a real-shaped root identity even in unit
  // doubles; these tests never use this synthetic PID as a host target.
  const api={records,calls,
    decodeAcpxRuntimeHandleState: s=>{try{return JSON.parse(s)}catch{return undefined}},
    createRuntimeStore:()=>({load:async id=>records.get(id),save:async r=>records.set(r.acpxRecordId,r)}),
    createAcpRuntime: options=>{
      const launch=randomUUID(); let launched=false, activeResult;
      const ensureLaunch=async()=>{
        if(launched)return;
        await options.processLifecycle.onBeforeSpawn({launchId:launch});
        await options.processLifecycle.onSpawned({launchId:launch,pid:behavior.pid??12345});launched=true;
      };
      const release = async () => {
        if (behavior.cleanupError) throw new Error('synthetic cleanup failure');
        if (activeResult) activeResult.resolve({status:'cancelled',stopReason:'cancelled'});
        if (launched && !behavior.leakedProcess)
          await options.processLifecycle.onExit({launchId:launch,pid:behavior.pid??12345});
      };
      return {
        ensureSession:async input=>{
          calls.push(['ensure',input,options]);
          await ensureLaunch();
          if(behavior.initHang) return new Promise(()=>{});
          if(behavior.initError) throw Object.assign(new Error('synthetic init error'),{code:'INIT_ERROR'});
          const id=randomUUID();
          const handle={sessionKey:input.sessionKey,backend:'acpx',acpxRecordId:id,backendSessionId:`acp-${id}`,cwd:input.cwd,runtimeSessionName:JSON.stringify({mode:input.mode,acpxRecordId:id})};
          records.set(id,{acpxRecordId:id,acpSessionId:handle.backendSessionId,cwd:input.cwd,agentArgv:options.agentRegistry.resolve(input.agent)});
          return handle;
        },
        startTurn: input=>{
          calls.push(['start',input,options]);
          const d=deferred();activeResult=d;
          let streamClosed=false,cancelled=false;
          const finish=()=>d.resolve(cancelled?{status:'cancelled',stopReason:'cancelled'}:behavior.terminal??{status:'completed',stopReason:'end_turn'});
          const started=ensureLaunch();
          const onAbort=()=>{cancelled=true;finish()};
          input.signal?.addEventListener('abort',onAbort,{once:true});
          // Result does not depend on consuming the event stream.
          const turnNumber=(calls.filter(call=>call[0]==='start').length);
          const job=(async()=>{
            await started;
            if(behavior.firstTurnGate && turnNumber===1) await behavior.firstTurnGate;
            else await sleep(behavior.delay??2);
            finish();
          })();
          job.catch(d.reject);
          d.promise.finally(()=>input.signal?.removeEventListener('abort',onAbort));
          behavior.onStart?.(input);
          return {
            promptStarted:started,result:d.promise,
            events:{async *[Symbol.asyncIterator](){
              await started;
              if(behavior.streamError)throw Object.assign(new Error('stream failed'),{code:'STREAM_ERROR'});
              // `events` may be a function of the start input, so a test can echo
              // the actual per-turn ids back (e.g. a delivery block).
              const list=typeof behavior.events==='function'?behavior.events(input):(behavior.events??[{type:'text_delta',stream:'thought',text:'PRIVATE_THOUGHT'},{type:'text_delta',stream:'output',text:'Synthetic result.'}]);
              for(const e of list){
                if(streamClosed)break;
                yield e;
              }
              await d.promise;
            }},
            cancel:async()=>{calls.push(['cancel']);cancelled=true;finish()},
            closeStream:async()=>{calls.push(['closeStream']);streamClosed=true},
          };
        },
        getStatus:async({handle})=>({acpxRecordId:handle.acpxRecordId,backendSessionId:behavior.changedSession??handle.backendSessionId,models:behavior.models,usage:behavior.usage}),
        close:async input=>{
          calls.push(['close',input]);
          await release();
        },
        shutdown:async()=>{
          calls.push(['shutdown']);
          await release();
        },
      };
    },
  };
  return api;
}
