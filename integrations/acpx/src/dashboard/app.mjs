// SPDX-License-Identifier: SUL-1.0
import {productMark} from '/mark.mjs';
import {createStorageView} from '/storage-view.mjs';
import {mascotMark} from '/mascots.mjs';
import {THEMES,getTheme} from '/themes.mjs';
import {dayKey,resolveTimeZone} from '/time.mjs';
import {renderShareSVG,renderShareCaption} from '/share.mjs';
import {SHARE_SLOGANS,SHARE_NUMBER_STYLES,SHARE_ORNAMENTS,SHARE_TEXT_LIMITS,normalizeShareStyle} from '/share-style.mjs';
import {renderOrnamentSVG} from '/ornaments.mjs';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fragment=new URLSearchParams(location.hash.slice(1));
if(fragment.get('token'))sessionStorage.setItem('dispatch-token',fragment.get('token'));
const token=sessionStorage.getItem('dispatch-token')??'';
history.replaceState(null,'',location.pathname);
const machineZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
let lang='zh',theme=getTheme('sage'),zonePreference='local',zone=machineZone();
let workspaceSearch='';
let view='overview',period=fragment.get('since')??'all',measure='turns',filter={},limit=12,snapshot,bins=[];
let shareState,previewUrl,toastTimer,stopped=false,requestSequence=0,returnY=0,detailId=null,saveQueue=Promise.resolve();
let refreshTimer,heartbeatTimer;
const dialogTriggers=new Map();
const freshShareDraft=()=>({slogans:{zh:SHARE_SLOGANS[0].zh,en:SHARE_SLOGANS[0].en},sharedBy:'',numberStyle:'soft',ornament:'thread'});
let shareDraft=freshShareDraft();
const shareStyle=()=>({slogan:shareDraft.slogans[shareState.lang],sharedBy:shareDraft.sharedBy,numberStyle:shareDraft.numberStyle,ornament:shareDraft.ornament});
const T=(a,b)=>lang==='zh'?a:b;
const compact=v=>v===null||v===undefined?'—':v>=1e6?`${(v/1e6).toFixed(2)}M`:v>=1e3?`${(v/1e3).toFixed(1)}K`:v.toLocaleString(lang==='zh'?'zh-CN':'en');
const num=v=>Number(v??0).toLocaleString(lang==='zh'?'zh-CN':'en');
const short=d=>d?.slice(5).replace('-','.')??'—';
const dateTime=at=>at?new Intl.DateTimeFormat(lang==='zh'?'zh-CN':'en-GB',{timeZone:zone,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at)):'—';
const svg=(id='cat')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" aria-hidden="true">${mascotMark(id)}</svg>`;
const arrow='<svg class="button-arrow" width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5 15L15 5M5 5h10v10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const title=s=>s.title||T(`${dateTime(s.created_at)} 的协作`,`Collaboration · ${dateTime(s.created_at)}`);
const status=s=>s.active_turn?'unknown':['completed','failed','cancelled'].includes(s.runtime_status)?s.runtime_status:'unknown';
const kindLabel=k=>({all:T('全部','All'),completed:T('运行完成','Completed'),failed:T('执行中断','Ended in error'),cancelled:T('已取消','Cancelled'),unknown:T('无终态回执','No terminal receipt'),revision:T('明确返修','Explicit revisions'),takeover:T('主机接管','Takeovers'),multi:T('本窗口多轮','Multiple turns'),runtime:T('运行记录','Runtime notes')})[k]??k;
const eventLabel=k=>({dispatch:T('派出工单','Task dispatched'),runtime_started:T('开始执行','Execution started'),runtime_completed:T('运行完成 · 自动回执','Completed · Automatic receipt'),runtime_failed:T('执行结束：失败','Execution ended in error'),runtime_cancelled:T('执行结束：取消','Execution cancelled'),runtime_unknown:T('终态未知','Unknown terminal outcome'),dispatched:T('派出工单','Task dispatched'),responsibility_started:T('派出工单','Task dispatched'),continued:T('同一任务续做','Continued responsibility'),completed:T('运行完成 · 自动回执','Completed · Automatic receipt'),failed:T('执行结束：失败','Execution ended in error'),cancelled:T('执行结束：取消','Execution cancelled'),closed:T('会话已关闭','Session closed'),submitted:T('主动送验记录','Explicit review request'),revision_requested:T('明确请求返修','Explicit revision request'),accepted:T('主机接受记录','Acceptance recorded'),taken_over:T('主机接管记录','Takeover recorded'),note:T('协作备注','Collaboration note')})[k]??k;
const reasons={requirement_missed:['遗漏要求','Requirement missed'],validation_failed:['验证失败','Validation failed'],scope_changed:['范围变化','Scope changed'],constraint_added:['补充约束','Constraint added'],environment_blocked:['环境阻塞','Environment blocked'],uncertain:['原因不确定','Uncertain reason']};
const MIN_API_INTERVAL_MS=200;let apiGate=Promise.resolve(),lastApiCall=0;
async function api(url,options={}){apiGate=apiGate.then(()=>{const wait=lastApiCall+MIN_API_INTERVAL_MS-Date.now();return wait>0?new Promise(r=>setTimeout(r,wait)):undefined;});await apiGate;lastApiCall=Date.now();const r=await fetch(url,{...options,headers:{Authorization:`Bearer ${token}`,...options.headers},cache:'no-store'});if(!r.ok){const body=await r.json().catch(()=>({}));const error=new Error(r.status===401?T('请使用 CLI 打印的私人链接打开。','Open the private link printed by the CLI.'):T('本地读取或保存未完成，请重试。','Local read or save did not complete. Please retry.'));if(typeof body.error==='string'&&/^[A-Z0-9_]{1,80}$/.test(body.error))error.code=body.error;throw error;}return r.json();}
const storageView=createStorageView({api,getLanguage:()=>lang,showDialog:()=>showDialog('#storage-dialog'),isStopped:()=>stopped,isActive:()=>view==='storage'});
const query=()=>new URLSearchParams({since:period,timeZone:zone}).toString();
function notice(message){$('#notice').textContent=message;$('#notice').hidden=!message;}
function notify(message){clearTimeout(toastTimer);const host=$('dialog[open]')??document.body;host.append($('#toast'));$('#toast').textContent=message;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,3500);}
function focusKey(el){if(!el)return null;if(el.id)return '#'+CSS.escape(el.id);const attr=[...el.attributes??[]].find(a=>a.name.startsWith('data-'));return attr?`button[${attr.name}="${CSS.escape(attr.value)}"]`:null;}
function showDialog(id,trigger=focusKey(document.activeElement)){dialogTriggers.set(id,trigger);$(id).showModal();}
function buttons(items,attr,selected){return items.map(([id,label])=>`<button ${attr}="${esc(id)}" class="${id===selected?'active':''}" aria-pressed="${id===selected}">${esc(label)}</button>`).join('');}
function savePreferences(){const data={theme:theme.id,language:lang,timeZone:zonePreference};saveQueue=saveQueue.then(()=>api('/api/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).catch(()=>notify(T('本次显示已更新，但偏好未保存。','Display updated; preferences could not be saved.')));}
function applyTheme(){const c=theme.colors;const vars={paper:c.paper,surface:c.surface,mat:c.mat,ink:c.ink,soft:c.primarySoft,line:c.line,seam:c.primaryLine,accent:c.primary,blush:c.secondarySoft,chart:c.chartInk,text:c.textSecondary,compare:'#647884',focus:c.focusRing};for(const [k,v]of Object.entries(vars))document.documentElement.style.setProperty('--'+k,v);document.documentElement.dataset.theme=theme.id;}
function renderStatic(){
 $('#intro-ornament').innerHTML=renderOrnamentSVG('thread',theme.id);$('#browse-ornament').innerHTML=renderOrnamentSVG('bloom',theme.id);
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 const content={
 '#skip':T('跳到内容','Skip to content'),'#brand-edition':T('DISPATCH / 协作手记','DISPATCH / FIELD NOTES'),'#nav-overview':T('协作总览','Overview'),'#nav-records':'Sessions','#nav-storage':T('存储空间','Storage'),'#language':lang==='zh'?'EN':'中',
 '#heading':T('工作有去有回。','Good work comes back.'),'#intro-text':T('看看任务怎样走完，也看看途中发生了什么。','See how the work unfolded, including the detours.'),
 '#hero-title':T('这个窗口里的协作','COLLABORATION IN THIS WINDOW'),'#task-unit':T('份委派任务','delegated tasks'),'#task-note':T('同一任务续做，只计一份。','Continued work stays one task.'),'#turn-label':T('轮执行','worker turns'),'#turn-note':T('来自运行记录，无需另写回执。','Captured from execution. No extra receipt.'),'#seal-caption':T('今天也有好帮手','A little company.'),
 '#outcome-heading':T('Sessions · 运行状态','Sessions · Runtime state'),'#outcome-note':T('照常结束，不另走盖章流程。','Ordinary completion needs no extra annotation.'),'#activity-title':T('协作节奏','Activity over time'),'#chart-hint':T('点柱形，查看对应记录 ↗','Select a bar to see its records ↗'),'#chart-note':T('按所选时区的自然日分组；较长窗口合并相邻日期。','Calendar days in the selected zone; long windows combine adjacent dates.'),
 '#routes-title':T('这次由谁接住','Who carried the work'),'#routes-note':T('按执行轮次分配；不是模型能力或速度排名。','Share of execution turns, not a model capability or speed ranking.'),'#review-title':T('协作中的调整','Changes along the way'),'#review-description':T('只看明确的返修与接管记录。普通续做不算返修，也不要求事后补记。','Explicit revision and takeover records only. Continuation is not rework; no retrospective paperwork.'),
 '#browse-description':T('数字背后，每份任务都有自己的回执。','Behind the numbers, each task has its own receipt trail.'),'#footer-scope':T('仅 ACP 回执 · 不估算节省的 Codex 额度。','ACP receipts only · No estimate of Codex quota savings.'),'#footer-note':T('本机看经过，小卡带走汇总与文案。','Inspect locally. Share aggregates and your words.'),
 '#records-heading':T('协作记录','Collaboration records'),'#workspace-title':T('按项目找到协作','Find work by project'),'#workspace-note':T('按本机 Git 仓库或工作文件夹归组；不是 Codex 保存的项目名称。','Grouped by local Git repository or working folder, not saved Codex project names.'),'#folder-label':T('工作目录','Folder'),
 '#theme-title':T('纸张与伙伴','Paper & companions'),'#theme-note':T('鼠尾草猫是默认伙伴。四只布艺原稿不变，页首线条标识保持固定。','Sage cat is the default companion. Original artwork and the fixed line mark keep their identities.'),'#data-title':T('这些数字，怎样读？','How to read these numbers'),
 '#share-title':T('把协作，写成你的样子。','Make this little record yours.'),'#format-legend':T('版式','Format'),'#lang-legend':T('分享语言','Card language'),'#share-theme-legend':T('这张卡的纸张与伙伴','This card’s paper & companion'),'#caption-summary':T('查看文字说明 / 手动复制','View caption / copy manually'),
 '#recent-title':T('最近的协作','Recent sessions'),'#recent-note':T('按发生时间展开，自然收尾。','A recent trail, not a to-do list.'),'#transport-title':T('沿途的情况','Along the way'),'#transport-note':T('只看已捕获的运行证据。没有记录，不等于没有发生。','Visible runtime evidence only. No observation is not proof of absence.'),'#runtime-caption':T('本机只读 · 不改派工策略','Local inspection · No routing changes'),
 '#refresh':T('刷新','Refresh'),'#stop':T('关闭面板','Close dashboard'),'#mark-download':T('线条 logo SVG ↓','Product mark SVG ↓'),'#cat-download':T('Canon 猫 SVG ↓','Canon cat SVG ↓')};
 for(const [selector,value]of Object.entries(content))$(selector).textContent=value;
 $('#local-info').textContent=T('本机记录 · 仅 ACP','Local records · ACP only');
 $('#timezone-label').textContent=T('时间','Time zone');const choices=[['local',T('跟随机器','This device')],['Asia/Shanghai',T('上海','Shanghai')],['UTC','UTC'],['America/New_York','New York']];if(!choices.some(x=>x[0]===zonePreference))choices.push([zonePreference,zonePreference]);
 $('#timezone').innerHTML=choices.map(([v,l])=>`<option value="${esc(v)}" ${zonePreference===v?'selected':''}>${esc(l)}</option>`).join('');$('#timezone').setAttribute('aria-label',T('显示及分组时区','Display and grouping time zone'));
 $('#share-open').innerHTML=T('分享小卡','Share card')+arrow;$('#browse-records').textContent=T('展开协作记录 ↗','Explore the records ↗');$('#back-overview').textContent=T('← 返回总览','← Back to overview');$('#data-open').textContent=T('统计口径 ↗','About the data ↗');
 $('#theme-open').innerHTML=`${svg(theme.mascot)}<span>${esc(theme.name[lang])}</span><span aria-hidden="true">⌄</span>`;$('#theme-open').setAttribute('aria-label',T('选择纸张与伙伴','Choose paper and companion'));
 $('#record-search').placeholder=T('查找任务、路由或文件夹','Find a task, route or folder');$('#record-search').setAttribute('aria-label',$('#record-search').placeholder);
 $('#period-options').innerHTML=buttons([['all',T('全部','All')],['7d',T('近 7 天','Last 7 days')],['30d',T('近 30 天','Last 30 days')]],'data-period',period);
 $('#measure-options').innerHTML=buttons([['turns',T('执行轮次','Turns')],['created',T('新派任务','New tasks')]],'data-measure',measure);
 $('#theme-choices').innerHTML=THEMES.map(p=>`<button data-theme="${p.id}" class="theme-choice ${p.id===theme.id?'active':''}" aria-pressed="${p.id===theme.id}">${svg(p.mascot)}<span>${esc(p.name[lang])}</span><small>${p.id==='sage'?'CANON':p.name.en.toUpperCase()}</small></button>`).join('');
 document.querySelector('nav').setAttribute('aria-label',T('视图','Views'));document.querySelectorAll('[data-close]').forEach(el=>el.setAttribute('aria-label',T('关闭','Close')));
}
function buildBins(){
 const source=snapshot.activity??[];if(!source.length)return [];
 const start=dayKey(snapshot.period.since??source[0].date+'T12:00:00Z',zone);const first=snapshot.period.since?start:source[0].date;const last=dayKey(snapshot.period.until,zone);
 // Arithmetic advances date labels, not local-midnight instants; DST days retain their real receipt dates.
 const dayMs=86400000,days=Math.max(1,Math.round((Date.parse(last+'T12:00Z')-Date.parse(first+'T12:00Z'))/dayMs)+1),size=Math.max(1,Math.ceil(days/(innerWidth<760?7:12))),out=[];
 for(let i=0;i<days;i+=size){const from=new Date(Date.parse(first+'T12:00Z')+i*dayMs).toISOString().slice(0,10),to=new Date(Date.parse(first+'T12:00Z')+Math.min(days-1,i+size-1)*dayMs).toISOString().slice(0,10);const rows=source.filter(x=>x.date>=from&&x.date<=to);out.push({from,to,turns:rows.reduce((n,x)=>n+x.turns,0),created:rows.reduce((n,x)=>n+x.created_session_ids.length,0)});}return out;
}
function renderOverview(){
 const s=snapshot.summary;$('#task-number').textContent=num(s.responsibilities);$('#turn-number').textContent=num(s.worker_turns);$('#token-number').textContent=compact(s.external_tokens);$('#companion-seal').innerHTML=svg(theme.mascot);
 $('#coverage-pill').textContent=s.usage_sessions===s.usage_total_sessions?T('用量口径 ↗','Usage scope ↗'):T('部分用量 ↗','Partial usage ↗');$('#coverage-note').textContent=T(`已观测外部用量 · ${s.usage_total_sessions} 份有回执任务中 ${s.usage_sessions} 份可归属`,`Observed usage · ${s.usage_sessions} / ${s.usage_total_sessions} receipted tasks attributable`);
 const counts={completed:0,failed:0,cancelled:0,unknown:0};snapshot.sessions.forEach(x=>counts[status(x)]++);
 $('#status-track').innerHTML=Object.entries(counts).map(([k,n])=>`<span class="status-segment ${k}"></span>`).join('');
 $('#status-track').querySelectorAll('.status-segment').forEach((el,i)=>{el.style.width=`${s.responsibilities?Object.values(counts)[i]/s.responsibilities*100:0}%`;});
 $('#status-buttons').innerHTML=Object.entries(counts).filter(([k,n])=>n||k==='completed').map(([k,n])=>`<button data-status="${k}" aria-label="${esc(kindLabel(k)+' '+n)}"><i class="swatch ${k}" aria-hidden="true"></i><span>${kindLabel(k)}</span><strong>${num(n)}</strong><span aria-hidden="true">↗</span></button>`).join('');
 bins=buildBins();const total=bins.reduce((n,b)=>n+b[measure],0),max=Math.max(1,...bins.map(b=>b[measure])),top=Math.max(5,Math.ceil(max/5)*5);
 $('#chart-total').textContent=num(total);$('#chart-unit').textContent=measure==='turns'?T('轮执行','worker turns'):T('份新派任务','new tasks');
 $('#activity').innerHTML=bins.length?`<div class="y-axis" aria-hidden="true"><span>${num(top)}</span><span>${num(top/2)}</span><span>0</span></div><div class="columns">${bins.map((b,i)=>`<button class="bin ${b[measure]===max?'peak':''}" data-bin="${i}" aria-label="${esc(`${b.from}${b.to!==b.from?' — '+b.to:''}: ${b[measure]} ${measure==='turns'?T('轮执行','turns'):T('份新派','new tasks')}`)}"><i class="bar ${b[measure]===0?'zero':''}"><span class="bar-value">${num(b[measure])}</span></i><span class="bin-label">${short(b.from)}</span></button>`).join('')}</div>`:`<div class="empty">${T('这个窗口还没有执行回执。','No execution receipts in this window yet.')}</div>`;
 $('#activity').querySelectorAll('.bar').forEach((el,i)=>{el.style.height=`${bins[i][measure]/top*100}%`;});
 $('#route-rows').innerHTML=snapshot.routes.map(r=>`<button class="route-row" data-route="${esc(r.name)}"><span class="route-title"><strong>${esc(r.name)}</strong><span>${num(r.worker_turns)} ${T('轮','turns')} · ${s.worker_turns?Math.round(r.worker_turns/s.worker_turns*100):0}%</span></span><span class="route-bar" aria-hidden="true"><i></i></span><span class="route-meta"><span>${num(r.responsibilities)} ${T('份任务','tasks')}</span><span>${T('查看记录','View records')} ↗</span></span></button>`).join('')||`<p class="chart-note">${T('这个窗口还没有路由记录。','No routes recorded in this window.')}</p>`;
 $('#route-rows').querySelectorAll('.route-bar i').forEach((el,i)=>{el.style.width=`${s.worker_turns?snapshot.routes[i].worker_turns/s.worker_turns*100:0}%`;});
 $('#review-actions').innerHTML=`<button data-review="revision"><strong>${num(s.revisions)}</strong>${T('次明确返修','explicit revisions')} ↗</button><button data-review="takeover"><strong>${num(s.taken_over)}</strong>${T('份主机接管','taken-over tasks')} ↗</button>`;
 $('#recent-list').innerHTML=snapshot.sessions.slice(0,4).map(s=>`<button class="recent-row" data-task="${s.id}"><i class="recent-dot" aria-hidden="true"></i><span><strong>${esc(title(s))}</strong><small>${esc(s.workspace?.name??'')} · ${esc(s.route)} · ${dateTime(s.updated_at)} · ${num(s.turns)} ${T('轮','turns')}</small></span><span class="recent-state">${kindLabel(status(s))} ↗</span></button>`).join('')||`<div class="empty">${T('派出第一份任务后，回执会自然出现在这里。','Receipts will appear after your first delegated task.')}</div>`;
 renderRuntime();
}
function renderRuntime(){const notes=snapshot.runtime_notes??{coverage:'unavailable',events:[],session_count:0,http_429_count:0,omitted:0};const events=snapshot.sessions.flatMap(s=>(s.observations?.events??[]).map(e=>({...e,session_id:s.id}))).sort((a,b)=>a.at.localeCompare(b.at));
 $('#transport-summary').innerHTML=`<strong>${num(notes.session_count)}</strong>${T('份任务有运行记录','tasks with runtime notes')}<p class="quiet-note">${T('当前接入仅暴露 runtime 错误码，未提供 provider HTTP / 重试观测。','This integration exposes runtime codes, not provider HTTP or retry observations.')}</p>`;
 $('#transport-list').innerHTML=events.slice(-4).reverse().map(e=>`<button class="transport-row" data-task="${esc(e.session_id)}"><span><span>${esc(e.code??e.kind)}</span><span>↗</span></span><small>${dateTime(e.at)} · ${esc(e.source??'acpx.runtime')} · ${T('错误码不等于 HTTP 状态','Not an HTTP status')}</small></button>`).join('');
 if(notes.omitted)$('#transport-list').insertAdjacentHTML('beforeend',`<p class="quiet-note">${T(`另有 ${notes.omitted} 条因数量上限未展示。`,`${notes.omitted} additional observations omitted by the size limit.`)}</p>`);
}
function matchingRows(){let rows=snapshot.sessions;
 if(filter.workspace)rows=rows.filter(s=>(s.workspace?.id??'unknown')===filter.workspace);
 if(filter.folder)rows=rows.filter(s=>s.workspace?.cwd===filter.folder);
 if(filter.route)rows=rows.filter(s=>s.route===filter.route);
 if(filter.from){const selected=new Set(snapshot.activity.filter(a=>a.date>=filter.from&&a.date<=filter.to).flatMap(a=>filter.measure==='created'?a.created_session_ids:a.session_ids));rows=rows.filter(s=>selected.has(s.id));}
 if(filter.kind){const k=filter.kind;rows=rows.filter(s=>k==='revision'?s.revisions>0:k==='takeover'?s.acceptance==='taken_over':k==='multi'?s.turns>1:k==='runtime'?(s.observations?.events?.length??0)>0:status(s)===k);}
 if(filter.search){const q=filter.search.toLocaleLowerCase();rows=rows.filter(s=>[title(s),s.route,s.id,s.workspace?.name,s.workspace?.cwd].some(v=>v?.toLocaleLowerCase().includes(q)));}return rows;
}
function renderWorkspaces(){const all=snapshot.workspaces??[],q=workspaceSearch.toLocaleLowerCase(),groups=all.filter(w=>[w.name,w.root].some(v=>v?.toLocaleLowerCase().includes(q))||!q);$('#workspace-count').textContent=T(`${all.length} 个归组`,`${all.length} groups`);$('#workspace-search').placeholder=T('查找项目或文件夹','Find a project or folder');$('#workspace-search').setAttribute('aria-label',T('查找项目或文件夹','Find a project or folder'));
 $('#workspace-list').innerHTML=`<button class="workspace-choice ${!filter.workspace?'active':''}" data-workspace="all" aria-pressed="${!filter.workspace}"><span class="workspace-kind">ALL WORK</span><strong>${T('全部项目','All projects')}</strong><small>${num(snapshot.summary.responsibilities)} ${T('份任务','tasks')} · ${num(snapshot.summary.worker_turns)} ${T('轮执行','turns')}</small></button>`+groups.map(w=>`<button class="workspace-choice ${filter.workspace===(w.id??'unknown')?'active':''}" data-workspace="${esc(w.id??'unknown')}" aria-pressed="${filter.workspace===(w.id??'unknown')}"><span class="workspace-kind">${w.kind==='git'?'GIT REPOSITORY':w.kind==='folder'?'WORKING FOLDER':'UNRECORDED'}</span><strong>${esc(w.name||T('未记录目录','Unrecorded folder'))}</strong><small>${num(w.responsibilities)} ${T('份任务','tasks')} · ${num(w.worker_turns)} ${T('轮执行','turns')}</small><small>${esc(w.root??'')}</small>${w.limitation==='path_missing'?`<small>${T('原目录已不可访问 · 按记录路径归组','Original folder unavailable · grouped by recorded path')}</small>`:''}</button>`).join('');
 const folders=[...new Set(snapshot.sessions.filter(s=>(s.workspace?.id??'unknown')===filter.workspace).map(s=>s.workspace?.cwd).filter(Boolean))];$('#folder-filter').hidden=!filter.workspace||folders.length<2;
 $('#folder-select').innerHTML=`<option value="">${T('全部工作目录','All working folders')}</option>`+folders.map(f=>`<option value="${esc(f)}" ${filter.folder===f?'selected':''}>${esc(f)}</option>`).join('');
}
function renderRecords(){renderWorkspaces();const rows=matchingRows(),chips=[];if(filter.from)chips.push(['day',`${short(filter.from)}${filter.to!==filter.from?'–'+short(filter.to):''} · ${filter.measure==='created'?T('新派','created'):T('执行','executed')}`]);if(filter.workspace)chips.push(['workspace',snapshot.workspaces.find(w=>(w.id??'unknown')===filter.workspace)?.name??T('项目','Project')]);if(filter.folder)chips.push(['folder',filter.folder]);if(filter.route)chips.push(['route',filter.route]);if(filter.kind)chips.push(['kind',kindLabel(filter.kind)]);
 $('#filter-summary').innerHTML=`<span>${num(rows.length)} ${T('份任务','tasks')}</span><div>${chips.map(([k,v])=>`<button data-clear="${k}" class="filter-chip">${esc(v)} ×</button>`).join('')}${chips.length||filter.search?`<button class="text-link" data-reset>${T('清除筛选','Clear filters')}</button>`:''}</div>`;
 $('#record-list').innerHTML=rows.length?rows.slice(0,limit).map(s=>`<button class="record-row" data-task="${s.id}"><span class="record-title"><strong>${esc(title(s))}</strong><small>${esc(s.workspace?.name??T('未记录目录','Unrecorded folder'))} · ${esc(s.route)} · ${dateTime(s.created_at)} ${T('新派','created')}</small></span><span class="record-history">${num(s.turns)} ${T('轮执行回执','receipts in window')}${s.revisions?`<span>${num(s.revisions)} ${T('次明确返修','explicit revisions')}</span>`:''}${s.acceptance==='taken_over'?`<span>${T('有主机接管记录','Takeover recorded')}</span>`:''}</span><span class="record-state"><i class="swatch ${status(s)}" aria-hidden="true"></i>${kindLabel(status(s))}</span><span class="record-arrow" aria-hidden="true">↗</span></button>`).join(''):`<div class="empty"><h3>${T('这页暂时空着。','Nothing here yet.')}</h3><p>${T('这个窗口没有符合条件的记录。','No records match these filters in this window.')}</p></div>`;
 $('#more-records').hidden=rows.length<=limit;$('#more-records').textContent=T(`再看 ${Math.min(12,Math.max(0,rows.length-limit))} 份记录 ↓`,`Show ${Math.min(12,Math.max(0,rows.length-limit))} more ↓`);
 $('#record-options').innerHTML=buttons(['all','revision','multi','takeover','runtime'].map(k=>[k,kindLabel(k)]),'data-kind',filter.kind??'all');
}
function render(){const focused=focusKey(document.activeElement);applyTheme();renderStatic();if(snapshot){renderOverview();renderRecords();const start=snapshot.period.since?dayKey(snapshot.period.since,zone):null;$('#range-label').textContent=`${start?short(start):T('全部已记录时间','All recorded time')} — ${short(dayKey(snapshot.period.until,zone))} · ${zone}`;$('#local-info').textContent=T(`本机记录 · 观察于 ${dateTime(snapshot.observed_at)}`,`Local records · Observed ${dateTime(snapshot.observed_at)}`);}
 $('#overview-view').hidden=view!=='overview';$('#records-view').hidden=view!=='records';$('#storage-view').hidden=view!=='storage';$('.window-controls').hidden=view==='storage';if(view==='storage'){$('#heading').textContent=T('每份占用，都有去处。','A place for every byte.');$('#intro-text').textContent=T('看清哪些在保留，哪些还需要判断，哪些可以清理。','See what is retained, what needs inspection, and what can be cleaned.');storageView.render();}document.querySelectorAll('[data-view]').forEach(el=>{const active=el.dataset.view===view;el.classList.toggle('active',active);el.setAttribute('aria-current',active?'page':'false');});if(focused)$(focused)?.focus({preventScroll:true});}
function switchView(next){if(view==='overview'&&next!=='overview')returnY=scrollY;view=next;render();if(next==='storage'){void storageView.open();scrollTo(0,0);}else if(next==='records'){$('#records-view').scrollIntoView({block:'start'});$('#records-heading').tabIndex=-1;$('#records-heading').focus({preventScroll:true});}else scrollTo(0,returnY);}
function drill(next){filter=next;limit=12;$('#record-search').value='';switchView('records');}
// Late reads cannot replace the closed notice or re-enable controls.
async function refresh(){if(stopped)return;const seq=++requestSequence;try{const next=await api('/api/snapshot?'+query());if(seq!==requestSequence||stopped)return;snapshot=next;notice('');render();$('#share-open').disabled=false;}catch(e){if(seq===requestSequence&&!stopped)notice(e.message);}finally{if(!stopped&&!snapshot){$('#share-open').disabled=true;$('#task-number').textContent='—';$('#turn-number').textContent='—';$('#token-number').textContent='—';}}}
function renderData(){if(!snapshot)return;const s=snapshot.summary,missing=s.usage_total_sessions-s.usage_sessions;
 const usageLabel=s.external_tokens==null?T('暂无可汇总的用量。','No attributable total is available.'):T(`已知用量合计 ${compact(s.external_tokens)} tokens。`,`Known usage totals ${compact(s.external_tokens)} tokens.`);
 $('#data-content').innerHTML=`<div class="data-callout"><h3>${T('运行事实，自然留下。','Execution leaves its own record.')}</h3><p>${T('普通派工、续做和收尾无需额外操作。这里读取已有 ACP 回执，不从输出猜测验收，也不读取 Codex 账号额度。','Ordinary delegation, continuation and completion need no extra step for statistics. This view reads ACP receipts without inferring acceptance or reading Codex account quotas.')}</p></div><dl class="definitions">
 <dt>${T(`${s.responsibilities} 份任务中，${s.usage_total_sessions} 份有执行回执`,`Tasks with receipts: ${s.usage_total_sessions} of ${s.responsibilities}`)}</dt>
 <dd>${T('只有窗口内有执行回执的任务才参与用量统计。续做仍属于原任务。','Usage coverage includes only tasks with execution receipts in the window. Continuations count toward the original task.')}</dd>
 <dt>${T(`用量可归属：${s.usage_sessions} / ${s.usage_total_sessions}`,`Attributable usage: ${s.usage_sessions} / ${s.usage_total_sessions}`)}</dt>
 <dd>${usageLabel}${T(`${missing} 份任务缺少可归属用量。窗口内各轮用量齐全时直接求和。跨界或单轮漏报时，该任务的用量保持未知。仅有累计快照的历史记录按差值计量，缺少基线、末次总量或计数重置时也保持未知。用量不能证明费用或额度节省。`,` ${missing} ${missing===1?'task lacks':'tasks lack'} attributable usage. We sum complete per-turn totals within the window. A turn crossing the boundary or a missing per-turn report leaves that task’s usage unknown. For histories with cumulative snapshots alone, we use the difference between the baseline and final total if both are known and the counter never resets. Usage cannot establish costs or quota savings.`)}</dd>
 <dt>${T('时间窗口与自然日','Windows and calendar days')}</dt><dd>${T(`近 7 / 30 天是截至观察时刻的滚动窗口；日期柱、下钻与回放都按 ${zone} 显示。原始 UTC 时间戳不变。`,`Last 7 / 30 days are rolling windows ending at the observation time. Bars, drill-through and replay use ${zone}. Source UTC instants remain unchanged.`)}</dd><dt>${T('运行完成与工程验收','Execution and engineering acceptance')}</dt><dd>${T('完成回执不等于验收结论。缺少接受标记不等于失败，也不会生成待办。后续已开始而没有终态回执的轮次单独显示；可继续的持久会话不等于任务未完成。','Completion is not an acceptance verdict. Missing acceptance notes do not mean failure or create a to-do. An observed later start without a terminal receipt is shown separately; a resumable session alone is not unfinished work.')}</dd><dt>${T('返修、接管与错误码','Revisions, takeovers and runtime codes')}</dt><dd>${T('返修只计明确事件，接管保留已记录的判断；多轮续做不自动变成返工。当前 acpx 不提供 provider HTTP 状态或内部重试事件，因此不能把 runtime 错误码、输出中的 429 或没有记录解释为已确认的限流结论。','Revisions require explicit events and takeovers retain attributed decisions. Multiple turns do not imply rework. Current acpx does not expose provider HTTP status or internal retries: runtime codes, text mentioning 429, or missing observations cannot establish rate-limiting conclusions.')}</dd><dt>${T('项目归属','Project grouping')}</dt><dd>${T('从任务实际工作目录识别本机 Git 仓库；同 repo 的 worktree 合并，再按具体目录筛选。不存在的目录使用保存的路径归组。不是从 Codex 项目名或聊天正文猜测。项目与目录不会进入分享图。','Local Git identity comes from the actual working directory. Worktrees group together and remain filterable by folder. Unavailable directories use the saved path. This is not inferred from Codex project names or chat text. Projects and paths never enter share cards.')}</dd></dl>${snapshot.warnings.length?`<details class="workspace-detail"><summary>${T('数据说明','Data notes')} · ${snapshot.warnings.reduce((n,w)=>n+w.count,0)}</summary><dl>${snapshot.warnings.map(w=>`<dt>${esc(w.code)}</dt><dd>${num(w.count)} ${T('条；未知值保持未知。','observations; unknown values stay unknown.')}</dd>`).join('')}</dl>`:''}`;
}
function evidenceMarkup(list=[]){return list.map(e=>`<div class="evidence">${e.source==='coordinator'?T('主机记录','Coordinator evidence'):T('Worker 自述','Worker-reported')} · ${esc(e.kind)}<br>${esc(e.summary)}</div>`).join('');}
const inSelectedDay=at=>filter.from&&at&&dayKey(at,zone)>=filter.from&&dayKey(at,zone)<=filter.to;
async function openDetail(id){detailId=id;$('#detail-content').innerHTML=`<h2 id="detail-title" class="detail-title">${T('正在打开协作回放…','Opening the replay…')}</h2>`;showDialog('#detail-dialog');
 try{const d=await api(`/api/detail/${encodeURIComponent(id)}?timeZone=${encodeURIComponent(zone)}`);if(detailId!==id)return;const s=d.session,w=s.workspace;const observations=s.observations?.events??[];
 const source={schema:'cwr.dispatch.inspection/1',time_zone:zone,session:s,events:d.events,turns:d.turns.map(r=>({request_id:r.request_id,started_at:r.started_at,finished_at:r.finished_at,runtime_status:r.runtime_status,error_code:r.error_code,cleanup:r.cleanup,turn_usage:r.turn_usage??null,observations:r.observations}))};
 $('#detail-content').innerHTML=`<h2 id="detail-title" class="detail-title">${esc(title(s))}</h2><p class="detail-meta">${esc(s.route)} · ${esc(s.id)}<br>${T('创建于','Created')} ${dateTime(s.created_at)} · ${esc(zone)}</p><div class="detail-stats"><div><strong>${num(s.turns)}</strong><span>${T('总执行轮次','total turns')}</span></div><div><strong>${num(s.revisions)}</strong><span>${T('明确返修记录','explicit revisions')}</span></div><div><strong>${kindLabel(status(s))}</strong><span>${T('已观察的运行状态','observed runtime state')}</span></div></div>${s.active_turn?`<p class="detail-explainer">${T(`已观察到 ${dateTime(s.active_turn.started_at)} 开始的新一轮，尚无对应终态回执；不能仅凭此确认进程仍在运行。`,`A later turn started at ${dateTime(s.active_turn.started_at)} without a terminal receipt. This alone does not establish a live process.`)}</p>`:''}<p class="detail-explainer">${T('完整协作经过；高亮的是从图表选中的日期。工单与输出只在本机查看，不进入分享。','Full collaboration trail; highlighted events match the selected chart dates. Work orders and outputs stay local and never enter sharing.')}</p><details class="workspace-detail"><summary>${T('项目、工作目录与来源','Project, working folder and provenance')}</summary><dl><dt>${T('归组','Group')}</dt><dd>${esc(w?.name??T('未记录','Unrecorded'))} · ${esc(w?.kind??'unknown')}</dd><dt>${T('仓库或目录根','Repository / folder root')}</dt><dd>${esc(w?.root??'—')}</dd><dt>${T('实际工作目录','Working directory')}</dt><dd>${esc(w?.cwd??'—')}</dd><dt>${T('关联主会话','Linked parent')}</dt><dd>${esc(s.parent?.thread_id??s.parent?.session_id??T('历史记录未保存','Not recorded'))}</dd></dl></details><ol class="timeline">${s.timeline.map(e=>`<li class="${inSelectedDay(e.at)?'selected-day':''}"><strong>${esc(eventLabel(e.kind))}</strong><time>${dateTime(e.at)}</time>${e.reason?`<p>${esc(reasons[e.reason]?T(...reasons[e.reason]):e.reason)}</p>`:''}${e.summary?`<p>${esc(e.summary)}</p>`:''}${evidenceMarkup(e.evidence)}</li>`).join('')}</ol>${observations.length?`<h3>${T('自动捕获的运行记录','Automatically captured runtime notes')}</h3><ol class="timeline">${observations.map(e=>`<li class="${inSelectedDay(e.at)?'selected-day':''}"><strong>${esc(e.code??e.kind)}</strong><time>${dateTime(e.at)} · ${esc(e.source)}</time><p>${T('这是 runtime 错误码，不是确认的 HTTP 状态。','A runtime code, not a confirmed HTTP status.')}</p></li>`).join('')}</ol>`:''}${d.turns.map((r,i)=>`<details class="receipt-detail"><summary>${T(`第 ${i+1} 轮`,`Turn ${i+1}`)} · ${esc(eventLabel(r.runtime_status))} · ${dateTime(r.finished_at??r.started_at)}<br><span class="quiet-note">${T('清理','Cleanup')}: ${esc(r.cleanup)}${r.error_code?' · '+esc(r.error_code):''}${r.turn_usage?.total!=null?' · '+compact(r.turn_usage.total)+' tokens':''}</span></summary><h3>${T('原始工单','Work order')}</h3><pre>${esc(r.work_order??T('旧记录未保存独立工单。','No separately retained historical work order.'))}</pre><h3>${T('Worker 输出节选','Worker output excerpt')}</h3><pre>${esc(r.output_excerpt??T('没有保留输出。','No retained output.'))}</pre></details>`).join('')}<details class="machine-evidence"><summary>${T('给人和机看的同一份结构化经过','The same structured trail for people and agents')}</summary><textarea readonly aria-label="Structured local evidence">${esc(JSON.stringify(source,null,2))}</textarea></details>`;
 }catch(e){$('#detail-content').innerHTML=`<h2 id="detail-title">${T('未能读取这份记录','Record unavailable')}</h2><p class="dialog-note">${esc(e.message)}</p>`;}}
async function openShare(){if(!snapshot)return;$('#share-open').disabled=true;try{const data=await api('/api/share?'+query());shareState={data,theme:theme.id,lang,format:'poster'};renderShare();showDialog('#share-dialog','#share-open');}catch(e){notice(e.message);}finally{$('#share-open').disabled=false;}}
function renderSharePreview(){
 if(!shareState)return;
 const state=shareState,style=shareStyle();
 if(previewUrl)URL.revokeObjectURL(previewUrl);
 previewUrl=URL.createObjectURL(new Blob([renderShareSVG(state.data,state.format,state.lang,state.theme,style)],{type:'image/svg+xml'}));
 $('#share-preview img').src=previewUrl;
 $('#caption-text').value=renderShareCaption(state.data,state.lang,style);
 $('#share-slogan-count').textContent=`${Array.from(shareDraft.slogans[state.lang]).length} / ${SHARE_TEXT_LIMITS.slogan}`;
}
function renderShare(){if(!shareState)return;const focus=focusKey(document.activeElement),state=shareState;
 if(!$('#share-preview img'))$('#share-preview').innerHTML=`<img alt="${T('分享卡预览','Share card preview')}">`;
 $('#share-scope').textContent=T(`已冻结整个时间窗口的 ACP 汇总 · ${state.data.time_zone}`,`Frozen ACP totals for the entire window · ${state.data.time_zone}`);
 $('#share-draft-note').textContent=T('实时预览 · 文案留在本页，刷新后重置。','Live preview · Your draft stays on this page until refresh.');
 $('#share-formats').innerHTML=buttons([['poster',T('竖版','Portrait')],['banner',T('横版','Landscape')]],'data-format',state.format);
 $('#share-languages').innerHTML=buttons([['zh','中文'],['en','English']],'data-share-lang',state.lang);
 $('#share-writing-legend').textContent=T('写一点自己的话','In your own words');
 $('#share-preset-label').textContent=T('从一句灵感开始','Start with a little inspiration');
 const current=shareDraft.slogans[state.lang],preset=SHARE_SLOGANS.find(p=>p[state.lang]===current);
 $('#share-preset').innerHTML=`<option value="custom">${T('自己的文案','Your own words')}</option>`+SHARE_SLOGANS.map(p=>`<option value="${p.id}">${esc(p[state.lang].replaceAll('\n',' '))}</option>`).join('');$('#share-preset').value=preset?.id??'custom';
 $('#share-slogan-label').textContent=T(state.lang==='zh'?'中文 Slogan':'English Slogan',state.lang==='zh'?'Chinese slogan':'English slogan');
 $('#share-slogan').value=current;$('#share-slogan').lang=state.lang==='zh'?'zh-CN':'en';
 $('#share-slogan-hint').textContent=T('中英文分别编辑 · 自动换行缩放 · 清空可留白','Separate Chinese & English drafts · Auto-fit · Clear to leave blank');
 $('#share-by-label').textContent=T('分享者署名（可选）','Shared by (optional)');$('#share-by').placeholder=T('你的名字或昵称','Your name or handle');$('#share-by').value=shareDraft.sharedBy;
 $('#share-themes').innerHTML=THEMES.map(p=>`<button data-share-theme="${p.id}" class="${state.theme===p.id?'active':''}" aria-pressed="${state.theme===p.id}" aria-label="${esc(p.name[lang])}">${svg(p.mascot)}<span>${esc(p.name[lang])}</span></button>`).join('');
 $('#share-number-legend').textContent=T('数字的笔触','Numeral style');$('#share-number-styles').innerHTML=SHARE_NUMBER_STYLES.map(p=>`<button data-number-style="${p.id}" class="${shareDraft.numberStyle===p.id?'active':''}" aria-pressed="${shareDraft.numberStyle===p.id}"><span class="number-sample ${p.id}">123</span><small>${esc(p.name[lang])}</small></button>`).join('');
 $('#share-ornament-legend').textContent=T('纸上的线条','A little flourish');$('#share-ornaments').innerHTML=SHARE_ORNAMENTS.map(p=>`<button data-ornament="${p.id}" class="${shareDraft.ornament===p.id?'active':''}" aria-pressed="${shareDraft.ornament===p.id}">${p.id==='none'?'<span class="no-ornament" aria-hidden="true">—</span>':renderOrnamentSVG(p.id,state.theme)}<small>${esc(p.name[lang])}</small></button>`).join('');
 $('#share-reset').textContent=T('恢复文案与样式','Reset words & style');
 $('#copy-caption').textContent=T('复制图片说明','Copy image caption');$('#export-note').textContent=T('导出汇总与你填写的文案、署名。不自动带入任务、项目、路径或账号信息。','Exports aggregates plus your words and credit. Task, project, path and account details are never filled in automatically.');
 renderSharePreview();if(focus)$(focus)?.focus({preventScroll:true});
}
function download(blob,ext){const a=document.createElement('a'),url=URL.createObjectURL(blob),s=shareState;a.href=url;a.download=`worker-routing-${s.theme}-${s.lang}-${s.format}-${dayKey(s.data.period.until,s.data.time_zone)}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
async function savePNG(){const controls=[...$('#share-dialog').querySelectorAll('button,input,textarea,select')];controls.forEach(b=>b.disabled=true);try{const image=$('#share-preview img');await image.decode();const canvas=document.createElement('canvas');canvas.width=shareState.format==='poster'?1080:1600;canvas.height=shareState.format==='poster'?1350:900;canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('PNG');download(blob,'png');notify(T('PNG 好了，可以叼走。','PNG is ready to take home.'));}catch{notify(T('PNG 未能生成，仍可下载 SVG。','PNG did not complete; SVG is still available.'));}finally{controls.forEach(b=>b.disabled=false);}}
async function copyCaption(){const text=renderShareCaption(shareState.data,shareState.lang,shareStyle());try{await navigator.clipboard.writeText(text);notify(T('图片说明已复制。','Caption copied.'));}catch{$('.caption-fallback').open=true;$('#caption-text').focus();$('#caption-text').select();notify(T('请从已选中的文字手动复制。','Copy the selected caption manually.'));}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.close){$('#'+b.dataset.close).close();return;}
 if(b.dataset.view){switchView(b.dataset.view);return;}
 if(b.dataset.period){period=b.dataset.period;filter={};limit=12;$('#record-search').value='';renderStatic();void refresh();return;}
 if(b.dataset.measure){measure=b.dataset.measure;render();return;}
 if(b.hasAttribute('data-bin')){const bin=bins[Number(b.dataset.bin)];if(bin)drill({from:bin.from,to:bin.to,measure});return;}
 if(b.dataset.route){drill({route:b.dataset.route});return;}
 if(b.dataset.status){drill({kind:b.dataset.status});return;}
 if(b.dataset.review){drill({kind:b.dataset.review});return;}
 if(b.dataset.workspace){if(b.dataset.workspace==='all')delete filter.workspace;else filter.workspace=b.dataset.workspace;delete filter.folder;limit=12;renderRecords();document.querySelector(`button[data-workspace="${CSS.escape(b.dataset.workspace)}"]`)?.focus({preventScroll:true});return;}
 if(b.dataset.kind){if(b.dataset.kind==='all')delete filter.kind;else filter.kind=b.dataset.kind;limit=12;renderRecords();document.querySelector(`button[data-kind="${b.dataset.kind}"]`)?.focus({preventScroll:true});return;}
 if(b.hasAttribute('data-reset')){filter={};limit=12;$('#record-search').value='';renderRecords();$('#record-search').focus();return;}
 if(b.dataset.clear){const key=b.dataset.clear;if(key==='day'){delete filter.from;delete filter.to;delete filter.measure;}else{delete filter[key];if(key==='workspace')delete filter.folder;}renderRecords();$('#record-search').focus();return;}
 if(b.dataset.task){void openDetail(b.dataset.task);return;}
 if(b.dataset.theme){theme=getTheme(b.dataset.theme);savePreferences();render();$('#theme-dialog').close();return;}
 if(b.dataset.format){shareState.format=b.dataset.format;renderShare();return;}
 if(b.dataset.shareLang){shareState.lang=b.dataset.shareLang;renderShare();return;}
 if(b.dataset.numberStyle){shareDraft.numberStyle=b.dataset.numberStyle;renderShare();return;}
 if(b.dataset.ornament){shareDraft.ornament=b.dataset.ornament;renderShare();return;}
 if(b.dataset.shareTheme){shareState.theme=b.dataset.shareTheme;renderShare();return;}
});
$('#canon').innerHTML=productMark();$('#home-link').addEventListener('click',e=>{e.preventDefault();switchView('overview');scrollTo(0,0);});
$('#timezone').addEventListener('change',()=>{zonePreference=$('#timezone').value;zone=zonePreference==='local'?machineZone():resolveTimeZone(zonePreference);delete filter.from;delete filter.to;delete filter.measure;savePreferences();void refresh();});
$('#language').addEventListener('click',()=>{lang=lang==='zh'?'en':'zh';savePreferences();render();});$('#theme-open').addEventListener('click',()=>showDialog('#theme-dialog'));
for(const sel of ['#data-open','#local-info','#coverage-pill'])$(sel).addEventListener('click',()=>{renderData();showDialog('#data-dialog');});
$('#browse-records').addEventListener('click',()=>drill({}));$('#back-overview').addEventListener('click',()=>switchView('overview'));$('#workspace-search').addEventListener('input',()=>{workspaceSearch=$('#workspace-search').value;renderWorkspaces();});$('#record-search').addEventListener('input',()=>{filter.search=$('#record-search').value;limit=12;renderRecords();});$('#folder-select').addEventListener('change',()=>{filter.folder=$('#folder-select').value;limit=12;renderRecords();$('#folder-select').focus();});$('#more-records').addEventListener('click',()=>{limit+=12;renderRecords();});
$('#share-preset').addEventListener('change',()=>{const preset=SHARE_SLOGANS.find(p=>p.id===$('#share-preset').value);if(preset){shareDraft.slogans[shareState.lang]=preset[shareState.lang];renderShare();}});
function updateShareText(e){
 if(e.isComposing)return;
 const field=e.target,key=field.id==='share-slogan'?'slogan':'sharedBy',limit=SHARE_TEXT_LIMITS[key];
 const value=Array.from(field.value).slice(0,limit).join('');
 if(value!==field.value)field.value=value;
 if(key==='slogan')shareDraft.slogans[shareState.lang]=value;else shareDraft.sharedBy=value;
 const preset=SHARE_SLOGANS.find(p=>p[shareState.lang]===shareDraft.slogans[shareState.lang]);$('#share-preset').value=preset?.id??'custom';
 renderSharePreview();
}
for(const id of ['#share-slogan','#share-by']){const input=$(id);input.addEventListener('input',updateShareText);input.addEventListener('compositionend',updateShareText);}
$('#share-by').addEventListener('change',()=>{shareDraft.sharedBy=normalizeShareStyle({sharedBy:shareDraft.sharedBy}).sharedBy;$('#share-by').value=shareDraft.sharedBy;renderSharePreview();});
$('#share-reset').addEventListener('click',()=>{shareDraft=freshShareDraft();renderShare();notify(T('文案与样式已恢复。','Words and style reset.'));});
$('#share-open').addEventListener('click',openShare);$('#save-svg').addEventListener('click',()=>download(new Blob([renderShareSVG(shareState.data,shareState.format,shareState.lang,shareState.theme,shareStyle())],{type:'image/svg+xml'}),'svg'));$('#save-png').addEventListener('click',savePNG);$('#copy-caption').addEventListener('click',copyCaption);
for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',()=>{$('#toast').hidden=true;const key=dialogTriggers.get('#'+d.id);if(key)$(key)?.focus({preventScroll:true});});
$('#refresh').addEventListener('click',()=>{if(view==='storage')void storageView.refresh();else void refresh();});$('#stop').addEventListener('click',async()=>{try{await api('/api/close',{method:'POST'});stopped=true;clearInterval(refreshTimer);clearInterval(heartbeatTimer);notice(T('面板已关闭。回执仍保留在本机。','Dashboard closed. Receipts remain on this machine.'));$('#stop').disabled=true;$('#refresh').disabled=true;$('#share-open').disabled=true;}catch(e){if(stopped)return;notice(e.message);}});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(snapshot)renderOverview();},150);});
render();notice(T('正在读取本机协作记录…','Reading local collaboration records…'));
try{const p=await api('/api/preferences');if(!stopped){lang=p.language;theme=getTheme(p.theme);zonePreference=p.timeZone;zone=zonePreference==='local'?machineZone():resolveTimeZone(zonePreference);}}catch{if(!stopped)notify(T('显示偏好未能读取，暂用默认值。','Preferences could not be read; using defaults.'));}
// Shutdown can happen during preferences, a snapshot read, or the retry delay.
// Start polling only while this page is still open; late reads stay inert.
if(!stopped){
 refreshTimer=setInterval(()=>{if(!stopped&&!document.hidden&&view!=='storage')void refresh();},15000);
 heartbeatTimer=setInterval(()=>{if(!stopped)void api('/api/ping').catch(()=>{});},20000);
 for(let attempt=1;attempt<=5&&!snapshot;attempt++){
  if(stopped)break;
  if(attempt>1){await new Promise(r=>setTimeout(r,1200));if(stopped)break;notice(T(`正在读取本机协作记录…（第 ${attempt} 次尝试）`,`Reading local collaboration records… (attempt ${attempt})`));}
  await refresh();
 }
 if(!stopped)$('#share-open').disabled=!snapshot;
}
