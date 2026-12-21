const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { snapshotExpression: cohortSnapshotExpression } = require('./benchmarks/cohort.cjs');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const debugPort = Number(arg('--debug-port'));
const stateFile = arg('--state');
const resultFile = arg('--result');
const warmupSeconds = Math.max(0, Number(arg('--warmup', 10)));
const sampleSeconds = Math.max(5, Number(arg('--sample', 30)));
const diagnosticSeconds = Math.max(1, Number(arg('--diagnostic', 10)));
const fixtureFile = arg('--fixture');
// workloads.json: the fresh default player keeps the game default (offlineProd on); every fixture workload sets offlineProd false.
const expectedOfflineProd = !fixtureFile;
const headed = process.argv.includes('--headed');
// Set by the wrapper only when the workload's interactionSequence requests the Autosave toggle (ui-interaction).
const uiInteraction = process.argv.includes('--ui-interaction');
const correctnessCheck = process.argv.includes('--correctness-check');
const bulkAttribution = process.argv.includes('--bulk-attribution');
// Set by bench.cjs --worker and inherited through the PowerShell wrapper.
const useWorker = process.env.PT_BENCH_WORKER === '1';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const setPhase = phase => fs.writeFileSync(stateFile, JSON.stringify({ phase, at: new Date().toISOString() }));
const log = message => console.log(`[PlagueTree profiler] ${message}`);
let activeSocket;
let activeBrowserSocket;

const browserExpressions = {
  readiness: () => `Boolean(window.Vue && window.app && window.player && window.tmp && window.frameCount > 2)`,
  startupState: () => `({vueVersion:window.Vue?.version || null, appMounted:Boolean(window.app?.$el), frameCount:window.frameCount ?? null, scriptStates:[...document.scripts].map(s=>({src:s.src,ready:s.readyState||null})), localUrl:location.href})`,
  ready: () => `({
    title: document.title,
    vueVersion: Vue.version,
    vueBuildResources: performance.getEntriesByType('resource').filter(x => x.name.toLowerCase().includes('vue') && x.name.endsWith('.js')).map(x => ({name:x.name, duration:x.duration, transferSize:x.transferSize, encodedBodySize:x.encodedBodySize})),
    vueProductionDistribution: performance.getEntriesByType('resource').some(x => x.name.includes('/vue@2.7.16/dist/vue.min.js')),
    rootMounted: Boolean(app && app.$el === document.getElementById('app')),
    canvas: Boolean(document.getElementById('treeCanvas')),
    visibleLayerCount: Array.isArray(LAYERS) ? LAYERS.length : null,
    frameCount: frameCount,
    timePlayed: Number(player.timePlayed),
    cases: String(player.points),
    pointGen: String(tmp.pointGen),
    updateRate: getUpdateRate(),
    viewport: {innerWidth, innerHeight, outerWidth, outerHeight, devicePixelRatio, visualScale: visualViewport?.scale ?? null, screenWidth: screen.width, screenHeight: screen.height, screenAvailWidth: screen.availWidth, screenAvailHeight: screen.availHeight, visible: !document.hidden, focused: document.hasFocus()},
    notation: options.notation,
    offlineProd: options.offlineProd,
    hasNaNFlag: Boolean(player.hasNaN),
    activeNaNAlert: Boolean(typeof NaNalert !== 'undefined' && NaNalert),
    playerLayers: Object.fromEntries(Object.keys(player).filter(id => {
      const layer = player[id];
      return layer && typeof layer === 'object' && Array.isArray(layer.upgrades) && Array.isArray(layer.milestones) && Object.prototype.hasOwnProperty.call(layer, 'unlocked');
    }).map(id => {
      const layer = player[id];
      return [id, {
        unlocked: Boolean(layer.unlocked),
        points: String(layer.points),
        best: String(layer.best),
        upgrades: layer.upgrades.map(String),
        milestones: layer.milestones.map(String),
        achievements: Array.isArray(layer.achievements) ? layer.achievements.map(String) : [],
        activeChallenge: layer.activeChallenge ?? null,
        automations: Object.fromEntries(Object.entries(layer).filter(([key]) => /auto|automation/i.test(key)))
      }];
    })),
    hidden: document.hidden,
    localStorageKeys: Object.keys(localStorage)
  })`,
  applyOptions: () => `(() => {
    if (window.PT?.setDisplayOptions) window.PT.setDisplayOptions('Cancer', 60);
    else { setNotation('Cancer'); setUpdateRate(60); }
    return {notation: options.notation, updateRate: getUpdateRate(), offlineProd: options.offlineProd};
  })()`,
  runtimeState: () => `({notation: options.notation, updateRate: getUpdateRate(), offlineProd: options.offlineProd, hasNaNFlag: Boolean(player.hasNaN), activeNaNAlert: Boolean(typeof NaNalert !== 'undefined' && NaNalert), frameCount, timePlayed: Number(player.timePlayed), points: String(player.points), playerLayers: Object.keys(player).filter(id => {const layer=player[id];return layer&&typeof layer==='object'&&Array.isArray(layer.upgrades)&&Array.isArray(layer.milestones)&&Object.prototype.hasOwnProperty.call(layer,'unlocked')}).map(id=>{const layer=player[id];return {id,unlocked:Boolean(layer.unlocked),points:String(layer.points),best:String(layer.best),upgrades:layer.upgrades.map(String),milestones:layer.milestones.map(String),achievements:Array.isArray(layer.achievements)?layer.achievements.map(String):[],activeChallenge:layer.activeChallenge??null,automations:Object.fromEntries(Object.entries(layer).filter(([key])=>/auto|automation/i.test(key)))}})})`,
  startRafObserver: () => `window.__ptRaf = { frames: 0, intervals: [], last: 0, running: true }; (function step(t){const s=window.__ptRaf;if(!s.running)return;if(s.last)s.intervals.push(t-s.last);s.last=t;s.frames++;requestAnimationFrame(step)})(performance.now())`,
  armWindowMonitor: () => `(() => { const m=window.__ptBenchmarkMonitor={events:[],notifications:[]}; const add=(type,e)=>m.events.push({type,at:performance.now(),target:e&&e.target&&e.target.visibilityState||null}); for(const type of ['blur','focus','pagehide','pageshow','resize'])window.addEventListener(type,e=>add(type,e),true); document.addEventListener('visibilitychange',e=>add('visibilitychange',e),true); const observer=new MutationObserver(records=>{for(const r of records){const n=r.target.nodeType===1?r.target:r.target.parentElement;if(n&&n.closest&&n.closest('[role=alert],[aria-live],.notification'))m.notifications.push({at:performance.now(),type:r.type})}}); observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style','aria-live','role']}); m.stop=()=>observer.disconnect(); return {armed:true}; })()`,
  readWindowMonitor: () => `(() => {const m=window.__ptBenchmarkMonitor||{events:[],notifications:[]};if(m.stop)m.stop();return {events:m.events.slice(),pageNotificationMutations:m.notifications.slice(),notificationApi:typeof Notification==='undefined'?'unavailable':Notification.permission}})()`,
  correctnessBootstrap: () => `(() => { const native = window.requestAnimationFrame.bind(window); const state = {held:true, callbacks:[]}; window.__ptDocToken = Math.random().toString(36).slice(2); window.__ptRafHold = state; window.requestAnimationFrame = callback => { if(state.held){state.callbacks.push(callback);return -state.callbacks.length;} return native(callback); }; window.__ptReleaseRaf = () => { state.held=false; const queued=state.callbacks.splice(0); for(const callback of queued) native(callback); }; window.__ptLoadCapture = {player:localStorage.getItem('The-Plague-Tree-Vorona'), options:localStorage.getItem('The-Plague-Tree-Vorona_options')}; })()`,
  correctnessReadiness: () => `Boolean(window.Vue && window.app && window.app.$el === document.getElementById('app') && window.player && window.tmp)`,
  correctnessSignature: () => `(() => { const decode=raw=>JSON.parse(decodeURIComponent(escape(atob(raw)))); const savedPlayer=decode(window.__ptLoadCapture.player); const savedOptions=decode(window.__ptLoadCapture.options); const sig=p=>({version:p.version,versionType:p.versionType,points:String(p.points),timePlayed:p.timePlayed,layers:Object.fromEntries(Object.keys(p).filter(id=>{const l=p[id];return l&&typeof l==='object'&&Array.isArray(l.upgrades)&&Array.isArray(l.milestones)}).map(id=>{const l=p[id];return [id,{unlocked:Boolean(l.unlocked),points:String(l.points),best:String(l.best),total:String(l.total),upgrades:l.upgrades.map(String),milestones:l.milestones.map(String),automations:Object.fromEntries(Object.entries(l).filter(([key])=>/auto|automation/i.test(key)))}]}))}); const expected=sig(savedPlayer), actual=sig(window.player); const optionKeys=[...new Set([...Object.keys(savedOptions),...Object.keys(options)])]; const optionDifferences=optionKeys.filter(key=>JSON.stringify(options[key])!==JSON.stringify(savedOptions[key])); const checks={savePresent:Boolean(window.__ptLoadCapture.player&&window.__ptLoadCapture.options),version:actual.version===expected.version&&actual.versionType===expected.versionType,topCurrency:actual.points===expected.points,timePlayed:actual.timePlayed===expected.timePlayed,layers:JSON.stringify(actual.layers)===JSON.stringify(expected.layers),allOptions:optionDifferences.length===0,notation:options.notation===savedOptions.notation,updateRate:getUpdateRate()===savedOptions.updateRate,offlineProd:options.offlineProd===savedOptions.offlineProd}; return {checks,passed:Object.values(checks).every(Boolean),expected:{version:expected.version,points:expected.points,timePlayed:expected.timePlayed,layerCount:Object.keys(expected.layers).length},actual:{version:actual.version,points:actual.points,timePlayed:actual.timePlayed,layerCount:Object.keys(actual.layers).length},settings:{notation:options.notation,updateRate:getUpdateRate(),offlineProd:options.offlineProd,optionCount:optionKeys.length,differences:optionDifferences}}; })()`,
  bulkBootstrap: () => `(() => {
    const make=()=>({calls:0,ms:0,costMs:0,expFnCalls:0,decimalOps:{},sameMoney:0,sameOwned:0,priorBoundaryAtOrAboveOwned:0,hintEligible:0,hintBoundaryAffordable:0,hintNextDistinct:0,hintNextUnaffordable:0,hintWouldMatchFullSearch:0});
    const state={active:false,mode:'timing',factoryCalls:0,current:null,timing:{u:make(),s:make()},operations:{u:make(),s:make()},lastInputs:{u:null,s:null},samples:[],costInputs:{u:[],s:[]},decimalPrototypeWrapped:false};
    window.__ptBulkAttrib=state;
    let originalFactory;
    const wrappedFactory=function(...factoryArgs){
      const id=state.factoryCalls++===0?'u':'s';
      const originalBulk=originalFactory.apply(this,factoryArgs);
      return function(...args){
        if(!state.active)return originalBulk.apply(this,args);
        const bucket=state[state.mode][id],originalExp=args[2];let probes=0,costMs=0,result;
        args[2]=function(...expArgs){probes++;if(state.mode==='timing'&&state.costInputs[id].length<100000)state.costInputs[id].push(expArgs[0]);const start=state.mode==='timing'?performance.now():0;try{return originalExp.apply(this,expArgs)}finally{if(state.mode==='timing')costMs+=performance.now()-start}};
        const start=state.mode==='timing'?performance.now():0;state.current=id;
        try{result=originalBulk.apply(this,args)}finally{state.current=null;bucket.calls++;bucket.expFnCalls+=probes;if(state.mode==='timing'){const elapsed=performance.now()-start;bucket.ms+=elapsed;bucket.costMs+=costMs}}
        if(state.mode==='timing'&&state.samples.length<5000)state.samples.push({id,money:args[0],owned:args[1],expFn:originalExp,mult:args[3],extra:args[4],expected:result,originalProbes:probes});
        if(state.mode==='operations'){
          const previous=state.lastInputs[id];
          if(previous){
            if(args[0].eq(previous.money))bucket.sameMoney++;
            if(args[1].eq(previous.owned))bucket.sameOwned++;
            const hint=previous.owned.add(previous.gain).sub(1);
            if(hint.gte(args[1])){
              bucket.priorBoundaryAtOrAboveOwned++;bucket.hintEligible++;
              const threshold=args[0].log10().sub(args[3].log10());
              if(originalExp(hint,args[4]).lte(threshold)){
                bucket.hintBoundaryAffordable++;
                const next=hint.add(1);
                if(next.gt(hint)){
                  bucket.hintNextDistinct++;
                  if(!originalExp(next,args[4]).lte(threshold)){
                    bucket.hintNextUnaffordable++;
                    if(hint.sub(args[1]).add(1).eq(result))bucket.hintWouldMatchFullSearch++;
                  }
                }
              }
            }
          }
          state.lastInputs[id]={money:args[0],owned:args[1],gain:result};
        }
        return result;
      };
    };
    Object.defineProperty(window,'makeStaticBulk',{configurable:true,enumerable:true,get(){return originalFactory?wrappedFactory:undefined},set(value){originalFactory=value}});
  })()`,
  bulkEnableOperationCounts: () => `(() => { const s=window.__ptBulkAttrib;if(!s)throw new Error('Bulk attribution bootstrap was not installed.');if(!s.decimalPrototypeWrapped){const names=['add','sub','mul','div','pow','root','log10','pow10','max','min','gt','gte','lt','lte','eq','floor','dilate'];s.decimalOriginals={};for(const name of names){const original=Decimal.prototype[name];if(typeof original!=='function')continue;s.decimalOriginals[name]=original;Decimal.prototype[name]=function(...args){if(s.active&&s.current){const ops=s.operations[s.current].decimalOps;ops[name]=(ops[name]||0)+1}return original.apply(this,args)}}s.decimalPrototypeWrapped=true}s.operations={u:{calls:0,ms:0,costMs:0,expFnCalls:0,decimalOps:{},sameMoney:0,sameOwned:0,priorBoundaryAtOrAboveOwned:0,hintEligible:0,hintBoundaryAffordable:0,hintNextDistinct:0,hintNextUnaffordable:0,hintWouldMatchFullSearch:0},s:{calls:0,ms:0,costMs:0,expFnCalls:0,decimalOps:{},sameMoney:0,sameOwned:0,priorBoundaryAtOrAboveOwned:0,hintEligible:0,hintBoundaryAffordable:0,hintNextDistinct:0,hintNextUnaffordable:0,hintWouldMatchFullSearch:0}};s.lastInputs={u:null,s:null};s.mode='operations';s.active=true;return {wrapped:s.decimalPrototypeWrapped,methods:Object.keys(s.decimalOriginals)}})()`,
  bulkDisableOperationCounts: () => `(() => { const s=window.__ptBulkAttrib;if(!s)return false;s.active=false;for(const [name,original] of Object.entries(s.decimalOriginals||{}))Decimal.prototype[name]=original;s.decimalOriginals={};s.decimalPrototypeWrapped=false;s.current=null;return true})()`,
  bulkShadowCandidate: () => `(() => {
    const s=window.__ptBulkAttrib;
    const hints={u:null,s:null},relativeHints={u:4.4e-16,s:4.4e-16},out={u:{calls:0,hintAccepted:0,originalCostProbes:0,candidateCostProbes:0,matches:0,mismatches:0,fallbacks:0,firstMismatch:null},s:{calls:0,hintAccepted:0,originalCostProbes:0,candidateCostProbes:0,matches:0,mismatches:0,fallbacks:0,firstMismatch:null}};
    for(const sample of s.samples){
      const b=out[sample.id];b.calls++;b.originalCostProbes+=sample.originalProbes;
      const {money,owned,expFn,mult,extra}=sample;const threshold=money.log10().sub(mult.log10());const ok=x=>{b.candidateCostProbes++;return expFn(x,extra).lte(threshold)};
      if(!ok(owned)){const candidate=decimalOne;if(candidate.eq(sample.expected))b.matches++;else{b.mismatches++;if(!b.firstMismatch)b.firstMismatch={owned:String(owned),money:String(money),expected:String(sample.expected),candidate:String(candidate)}}continue;}
      if(!owned.gt(1e14)){b.fallbacks++;continue;}
      const lg=owned.log10();let lo=owned,hi=null,usedHint=false;
      const hint=hints[sample.id];
      if(hint!==null&&hint.gte(owned)&&ok(hint)){lo=hint;usedHint=true;b.hintAccepted++;}
      let rel=usedHint?relativeHints[sample.id]:4.4e-16;
      for(let i=0;i<400&&hi===null;i++){
        const probe=lg.mul(1+rel).pow10();
        if(probe.lte(lo)){rel*=2;continue;}
        if(ok(probe)){lo=probe;rel*=8;}else hi=probe;
      }
      if(hi===null){b.fallbacks++;continue;}
      for(let i=0;i<2048;i++){
        let mid;
        if(lo.gt(0)&&hi.div(lo).gt(1e12))mid=lo.log10().add(hi.log10()).div(2).pow10();
        else mid=lo.add(hi.sub(lo).div(2));
        if(mid.lte(lo)||mid.gte(hi))break;
        if(ok(mid))lo=mid;else hi=mid;
        if(hi.sub(lo).lte(1))break;
      }
      hints[sample.id]=lo;relativeHints[sample.id]=rel;
      const candidate=lo.sub(owned).add(1);
      if(candidate.eq(sample.expected))b.matches++;
      else{b.mismatches++;if(!b.firstMismatch)b.firstMismatch={owned:String(owned),money:String(money),expected:String(sample.expected),candidate:String(candidate)}}
    }
    return {sampleCount:s.samples.length,results:out};
  })()`,
  bulkCostHoistBenchmark: () => `(() => {
    const inputs=window.__ptBulkAttrib.costInputs.u;const start=new Decimal(320);const squared=Decimal.pow(start,2);
    const candidate=x=>{let y=x;if(x.gte(start)){if(x.gte(1e34))y=x.div(1e34).pow(5).mul(1e34);y=y.pow(3).div(squared)}let e=y.pow(1.9).mul(8);if(y.gte(30))e=e.add(y.sub(30).pow(3.2).mul(10));return e};
    let mismatches=0,firstMismatch=null,currentMs=0,candidateMs=0,calls=0;
    for(let round=0;round<3;round++)for(let i=0;i<inputs.length;i++){
      const x=inputs[i];let current,result;
      if(round%2===0){let t=performance.now();current=window.uCostExp(x);currentMs+=performance.now()-t;t=performance.now();result=candidate(x);candidateMs+=performance.now()-t;}
      else{let t=performance.now();result=candidate(x);candidateMs+=performance.now()-t;t=performance.now();current=window.uCostExp(x);currentMs+=performance.now()-t;}
      calls++;if(!current.eq(result)){mismatches++;if(!firstMismatch)firstMismatch={input:String(x),current:String(current),candidate:String(result)}}
    }
    return {sourceCostEvaluations:inputs.length,benchmarkRounds:3,measuredCalls:calls,currentTotalMs:currentMs,candidateTotalMs:candidateMs,currentMsPerCall:currentMs/calls,candidateMsPerCall:candidateMs/calls,mismatches,firstMismatch,constantStart: String(start),constantSquared: String(squared),allInputsAtOrAboveScaleStart:inputs.every(x=>x.gte(start)),allInputsAtLeast30:inputs.every(x=>x.gte(30))};
  })()`,
  // Read-only cohort snapshot (notation, active tab, visible layers, displayed points text); see benchmarks/cohort.cjs.
  cohortSnapshot: () => cohortSnapshotExpression(),
  baselineStart: () => `({frameCount, timePlayed:Number(player.timePlayed), points:String(player.points), notation:options.notation, updateRate:getUpdateRate(), offlineProd:options.offlineProd, hasNaNFlag:Boolean(player.hasNaN), activeNaNAlert:Boolean(typeof NaNalert!=='undefined'&&NaNalert), visible:!document.hidden, focused:document.hasFocus(), viewport:{innerWidth,innerHeight,outerWidth,outerHeight,devicePixelRatio,visualScale:visualViewport?.scale??null,screenWidth:screen.width,screenHeight:screen.height,screenAvailWidth:screen.availWidth,screenAvailHeight:screen.availHeight},rafIndex:window.__ptRaf.intervals.length})`,
  baselineEnd: rafIndex => `(() => {const s=window.__ptRaf;const a=s.intervals.slice(${rafIndex}).sort((x,y)=>x-y);const q=p=>a.length?a[Math.min(a.length-1,Math.floor((a.length-1)*p))]:null;return {frameCount,timePlayed:Number(player.timePlayed),points:String(player.points),visible:!document.hidden,focused:document.hasFocus(),viewport:{innerWidth,innerHeight,outerWidth,outerHeight,devicePixelRatio,visualScale:visualViewport?.scale??null,screenWidth:screen.width,screenHeight:screen.height,screenAvailWidth:screen.availWidth,screenAvailHeight:screen.availHeight},raf:{frames:a.length,medianIntervalMs:q(.5),p95IntervalMs:q(.95),p99IntervalMs:q(.99),intervalsOver16_67ms:a.filter(x=>x>16.67).length,intervalsOver24ms:a.filter(x=>x>24).length,intervalsOver50ms:a.filter(x=>x>50).length,intervalsOver100ms:a.filter(x=>x>100).length}}})()`,
  instrumentation: () => `(() => {
    const state = {drawTree:{calls:0,ms:0}, domIdLookupsInDraw:0, rectReadsInDraw:0, functions:{}, components:{}, computed:{}, activeDraw:false};
    window.__ptDiag=state;
    const wrap = (owner,key,label) => { if(!owner || typeof owner[key] !== 'function') return; const orig=owner[key]; owner[key]=function(...a){const t=performance.now();try{return orig.apply(this,a)}finally{const d=state.functions[label]||(state.functions[label]={calls:0,ms:0});d.calls++;d.ms+=performance.now()-t}}};
    wrap(window,'updateTemp','updateTemp'); wrap(window,'gameLoop','gameLoop');
    for(const name of ['format','formatWhole','formatSmall','formatTime','formatTimeLong'])wrap(window,name,'numberFormatting.'+name);
    const componentName=vm=>vm===window.app?'root':(vm.$options.name||vm.$options._componentTag||(vm.$vnode&&vm.$vnode.componentOptions&&vm.$vnode.componentOptions.tag)||'anonymous');
    const stacks=[];
    const wrapVueMethod=(key,category)=>{const proto=Vue.prototype,orig=proto[key];if(typeof orig!=='function')return;proto[key]=function(...a){const name=componentName(this),bucket=state.components[name]||(state.components[name]={render:{calls:0,inclusiveMs:0,exclusiveMs:0},patch:{calls:0,inclusiveMs:0,exclusiveMs:0},instances:new Set(),byInstance:new Map()});bucket.instances.add(this);const target=bucket[category],instance=bucket.byInstance.get(this)||{render:{calls:0,inclusiveMs:0,exclusiveMs:0},patch:{calls:0,inclusiveMs:0,exclusiveMs:0}};bucket.byInstance.set(this,instance);const frame={target,instance:instance[category],start:performance.now(),childMs:0};target.calls++;frame.instance.calls++;stacks.push(frame);try{return orig.apply(this,a)}finally{const elapsed=performance.now()-frame.start;stacks.pop();target.inclusiveMs+=elapsed;target.exclusiveMs+=Math.max(0,elapsed-frame.childMs);frame.instance.inclusiveMs+=elapsed;frame.instance.exclusiveMs+=Math.max(0,elapsed-frame.childMs);if(stacks.length)stacks[stacks.length-1].childMs+=elapsed}}};
    if(window.Vue&&Vue.prototype){wrapVueMethod('_render','render');wrapVueMethod('_update','patch');
      const seen=new Set(),walk=vm=>{if(!vm||seen.has(vm))return;seen.add(vm);const name=componentName(vm),watchers=vm._computedWatchers||{};for(const key of Object.keys(watchers)){const watcher=watchers[key],original=watcher&&watcher.getter;if(typeof original!=='function'||original.__ptWrapped)continue;const b=state.computed[name]||(state.computed[name]={});const d=b[key]||(b[key]={calls:0,inclusiveMs:0});const measured=function(...args){const t=performance.now();try{return original.apply(this,args)}finally{d.calls++;d.inclusiveMs+=performance.now()-t}};measured.__ptWrapped=true;watcher.getter=measured}for(const child of vm.$children||[])walk(child)};walk(window.app)}
    const get=document.getElementById; document.getElementById=function(...a){if(state.activeDraw)state.domIdLookupsInDraw++;return get.apply(this,a)};
    // A worker has no DOM, so Element is undefined there.
    if(typeof Element!=='undefined'){const rect=Element.prototype.getBoundingClientRect; Element.prototype.getBoundingClientRect=function(...a){if(state.activeDraw)state.rectReadsInDraw++;return rect.apply(this,a)}}
    const draw=window.drawTree; if(typeof draw==='function')window.drawTree=function(...a){const t=performance.now();state.activeDraw=true;try{return draw.apply(this,a)}finally{state.activeDraw=false;state.drawTree.calls++;state.drawTree.ms+=performance.now()-t}};
    const attrib={active:false,stack:[],updateTempOnce:{},tempLists:{},adaptiveByLayer:{},visibleByLayer:{},textByLayer:{},prestigeByLayer:{},setTempValue:{calls:0,changed:0,unchanged:0},otherFunctions:{}};
    window.__ptTempAttrib=attrib;
    const bucket=(root,key)=>root[key]||(root[key]={calls:0,entries:0,inclusiveMs:0,exclusiveMs:0});
    const enter=b=>{const f={bucket:b,start:performance.now(),childMs:0};attrib.stack.push(f);return f};
    const leave=f=>{const elapsed=performance.now()-f.start;attrib.stack.pop();f.bucket.inclusiveMs+=elapsed;f.bucket.exclusiveMs+=Math.max(0,elapsed-f.childMs);if(attrib.stack.length)attrib.stack[attrib.stack.length-1].childMs+=elapsed};
    const scoped=(name,getBucket,getEntries)=>{const original=window[name];if(typeof original!=='function')return;window[name]=function(...args){if(!attrib.active)return original.apply(this,args);const b=getBucket(args);b.calls++;if(getEntries)b.entries+=getEntries(args);const f=enter(b);try{return original.apply(this,args)}finally{leave(f)}}};
    const layerForTmp=new Map(Object.keys(window.layers).map(id=>[window.tmp[id],id]));
    const updateTemp=window.updateTemp;if(typeof updateTemp==='function')window.updateTemp=function(...args){const previous=attrib.active;attrib.active=true;try{return updateTemp.apply(this,args)}finally{attrib.active=previous}};
    scoped('updateTempOnce',args=>bucket(attrib.updateTempOnce,args[0]?'full':'incremental'));
    scoped('runTempList',args=>{const plan=window._tempPlan;const name=plan&&args[0]===plan.always?'always':plan&&args[0]===plan.core?'core':plan&&args[0]===plan.all?'all':'other';const b=bucket(attrib.tempLists,name);b.category=name;return b},args=>args[0].length/3);
    scoped('runAdaptiveList',args=>{const b=bucket(attrib.adaptiveByLayer,args[1]);b.category='adaptive';b.layer=args[1];return b},args=>args[0].length/3);
    scoped('runVisibleList',args=>{const layer=layerForTmp.get(args[2])||'unknown';const b=bucket(attrib.visibleByLayer,layer);b.category='visible';b.layer=layer;return b},args=>args[0].length/4);
    scoped('runTextList',args=>{const layer=layerForTmp.get(args[1])||'unknown';const b=bucket(attrib.textByLayer,layer);b.category='text';b.layer=layer;return b},args=>args[0].length/3);
    const originalSet=window.setTempValue;if(typeof originalSet==='function')window.setTempValue=function(...args){if(!attrib.active)return originalSet.apply(this,args);const parent=attrib.stack[attrib.stack.length-1]?.bucket;attrib.setTempValue.calls++;const changed=originalSet.apply(this,args);if(changed)attrib.setTempValue.changed++;else attrib.setTempValue.unchanged++;if(parent){parent.writeCalls=(parent.writeCalls||0)+1;parent.changedWrites=(parent.changedWrites||0)+(changed?1:0);parent.unchangedWrites=(parent.unchangedWrites||0)+(changed?0:1)}return changed};
    for(const name of ['getResetGain','getNextAt','canReset','shouldNotify','prestigeNotify'])scoped(name,args=>{const layer=args[0]||'global';const byLayer=attrib.prestigeByLayer[layer]||(attrib.prestigeByLayer[layer]={});return bucket(byLayer,name)});
    for(const name of ['getPointGen','readData'])scoped(name,()=>bucket(attrib.otherFunctions,name));
  })()`,
  diagnostic: () => `(() => {const s=window.__ptDiag;const components={};for(const [name,b] of Object.entries(s.components)){const entries={};for(const key of ['render','patch']){const x=b[key];entries[key]={calls:x.calls,inclusiveMs:x.inclusiveMs,exclusiveMs:x.exclusiveMs,msPerCall:x.calls?x.inclusiveMs/x.calls:0}}let connected=0,hidden=0;const instances=[];for(const vm of b.instances){const el=vm.$el;let isHidden=false;if(el&&el.isConnected){connected++;for(let n=el;n&&n.nodeType===1;n=n.parentElement){const cs=getComputedStyle(n);if(cs.display==='none'||cs.visibility==='hidden'){hidden++;isHidden=true;break}}}const perf=b.byInstance.get(vm)||{},item={uid:vm._uid,elementId:el&&el.id||'',parent:vm.$parent&&vm.$parent.$options&&(vm.$parent.$options.name||vm.$parent.$options._componentTag)||'root',connected:Boolean(el&&el.isConnected),hidden:isHidden};for(const key of ['render','patch']){const x=perf[key]||{calls:0,inclusiveMs:0,exclusiveMs:0};item[key]={...x,msPerCall:x.calls?x.inclusiveMs/x.calls:0}}instances.push(item)}components[name]={...entries,instances,instanceCount:b.instances.size,connectedInstances:connected,hiddenConnectedInstances:hidden}}const computed={};for(const [component,props]of Object.entries(s.computed)){computed[component]={};for(const [key,x]of Object.entries(props))computed[component][key]={...x,msPerCall:x.calls?x.inclusiveMs/x.calls:0}}const {components:discardC,computed:discardW,...rest}=s;return {...rest,components,computed,updateTempAttribution:window.__ptTempAttrib&&(()=>{const{active,stack,...data}=window.__ptTempAttrib;return {...data,stackDepth:stack.length}})()}})()`,
  armUiResponsiveness: () => `(() => {const initial=Boolean(options.autosave);window.__ptUiResponse={initial,records:[]};document.addEventListener('click',event=>{const button=event.target&&event.target.closest?event.target.closest('button.opt'):null;if(!button||!button.textContent.trim().startsWith('Autosave:'))return;const rec={eventTime:performance.now(),before: Boolean(options.autosave)};window.__ptUiResponse.records.push(rec);requestAnimationFrame(()=>{rec.firstFrameMs=performance.now()-rec.eventTime;rec.firstFrameState=Boolean(options.autosave);rec.firstFrameText=button.textContent.trim();requestAnimationFrame(()=>{rec.secondFrameMs=performance.now()-rec.eventTime;rec.secondFrameState=Boolean(options.autosave);rec.secondFrameText=button.textContent.trim()})})},true);const b=[...document.querySelectorAll('button.opt')].find(x=>x.textContent.trim().startsWith('Autosave:'));if(!b)throw new Error('Visible Autosave option button not found.');const r=b.getBoundingClientRect();return {initial,buttonText:b.textContent.trim(),x:r.left+r.width/2,y:r.top+r.height/2}})()`,
  readUiResponsiveness: () => `(() => {const s=window.__ptUiResponse;if(!s)throw new Error('UI responsiveness probe was not armed.');return {initial:s.initial,final:Boolean(options.autosave),records:s.records}})()`,
  finalState: () => `({frameCount, timePlayed:Number(player.timePlayed), points:String(player.points), pointGen:String(tmp.pointGen), notation:options.notation, updateRate:getUpdateRate(), offlineProd:options.offlineProd, hasNaNFlag:Boolean(player.hasNaN), activeNaNAlert:Boolean(typeof NaNalert!=='undefined'&&NaNalert), savedKeys:Object.keys(localStorage)})`,
  fixtureSeed: (player, options) => {
    // Match save(): btoa(unescape(encodeURIComponent(JSON.stringify(value)))).
    // The game loader applies decodeURIComponent(escape(atob(value))).
    const encode = obj => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
    return `(() => { localStorage.setItem('The-Plague-Tree-Vorona', ${JSON.stringify(encode(player))}); ${options ? `localStorage.setItem('The-Plague-Tree-Vorona_options', ${JSON.stringify(encode(options))});` : ''} })();`;
  }
};

// Self time per function from a CDP CPU profile.
function topFunctions(profile, limit = 40) {
  const self = new Map();
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + (profile.timeDeltas[i] || 0)));
  const seconds = (profile.endTime - profile.startTime) / 1e6;
  const totals = new Map();
  for (const node of profile.nodes) {
    const { functionName, url, lineNumber } = node.callFrame;
    if (functionName === '(idle)' || functionName === '(root)') continue;
    const file = (url || '').split('?')[0].replace(/^https?:\/\/[^/]+\//, '');
    const name = functionName || '(anonymous)';
    const key = `${name} ${file}:${lineNumber + 1}`;
    const row = totals.get(key) || { name, file, line: lineNumber + 1, selfMs: 0 };
    row.selfMs += (self.get(node.id) || 0) / 1000;
    totals.set(key, row);
  }
  const functions = [...totals.values()].sort((a, b) => b.selfMs - a.selfMs).slice(0, limit)
    .map(row => ({ ...row, selfMsPerSecond: row.selfMs / seconds }));
  return { seconds, functions };
}

function compileBrowserExpression(expression, label) {
  try { new vm.Script(expression, { filename: `browser-expression:${label}` }); }
  catch (error) { throw new Error(`Browser-side expression '${label}' failed to compile: ${error.message}`); }
  return expression;
}

function checkBrowserExpressions() {
  const samples = {
    readiness: browserExpressions.readiness(),
    startupState: browserExpressions.startupState(),
    ready: browserExpressions.ready(),
    applyOptions: browserExpressions.applyOptions(),
    runtimeState: browserExpressions.runtimeState(),
    startRafObserver: browserExpressions.startRafObserver(),
    armWindowMonitor: browserExpressions.armWindowMonitor(),
    readWindowMonitor: browserExpressions.readWindowMonitor(),
    baselineStart: browserExpressions.baselineStart(),
    baselineEnd: browserExpressions.baselineEnd(17),
    cohortSnapshot: browserExpressions.cohortSnapshot(),
    correctnessBootstrap: browserExpressions.correctnessBootstrap(),
    correctnessReadiness: browserExpressions.correctnessReadiness(),
    correctnessSignature: browserExpressions.correctnessSignature(),
    bulkBootstrap: browserExpressions.bulkBootstrap(),
    bulkEnableOperationCounts: browserExpressions.bulkEnableOperationCounts(),
    bulkDisableOperationCounts: browserExpressions.bulkDisableOperationCounts(),
    bulkShadowCandidate: browserExpressions.bulkShadowCandidate(),
    bulkCostHoistBenchmark: browserExpressions.bulkCostHoistBenchmark(),
    instrumentation: browserExpressions.instrumentation(),
    diagnostic: browserExpressions.diagnostic(),
    armUiResponsiveness: browserExpressions.armUiResponsiveness(),
    readUiResponsiveness: browserExpressions.readUiResponsiveness(),
    finalState: browserExpressions.finalState(),
    fixtureSeed: browserExpressions.fixtureSeed({ version: 1 }, { notation: 'Scientific' })
  };
  for (const [label, expression] of Object.entries(samples)) compileBrowserExpression(expression, label);

  const probePlayer = {version: 'fixture-check', text: 'Cancer 🦠', nested: {value: 123}};
  const probeOptions = {notation: 'Cancer', updateRate: 60, offlineProd: false};
  const stored = {};
  vm.runInNewContext(browserExpressions.fixtureSeed(probePlayer, probeOptions), {
    localStorage: {setItem(key, value) { stored[key] = value; }}
  });
  const decodeGameSave = encoded => JSON.parse(decodeURIComponent(escape(Buffer.from(encoded, 'base64').toString('binary'))));
  assert.deepStrictEqual(decodeGameSave(stored['The-Plague-Tree-Vorona']), probePlayer, 'Fixture player encoding must round-trip through the game save decoder.');
  assert.deepStrictEqual(decodeGameSave(stored['The-Plague-Tree-Vorona_options']), probeOptions, 'Fixture options encoding must round-trip through the game save decoder.');
  return Object.keys(samples);
}

async function fetchJson(url, timeoutMs = 3000, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

async function waitFor(fn, timeoutMs = 20000, label = 'condition') {
  const until = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < until) {
    try { const value = await fn(); if (value) return value; }
    catch (error) { lastError = error; }
    await delay(200);
  }
  throw new Error(`Timed out after ${timeoutMs} ms waiting for ${label}.${lastError ? ` Last error: ${lastError.message}` : ''}`);
}

function waitForSocketOpen(ws, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error(`CDP WebSocket did not open within ${timeoutMs} ms.`)), timeoutMs);
    const opened = () => finish();
    const failed = () => finish(new Error('CDP WebSocket connection failed.'));
    function finish(error) {
      clearTimeout(timer);
      ws.removeEventListener('open', opened);
      ws.removeEventListener('error', failed);
      if (error) reject(error); else resolve();
    }
    ws.addEventListener('open', opened, { once: true });
    ws.addEventListener('error', failed, { once: true });
  });
}

function closeSocket(ws, timeoutMs = 2000) {
  if (!ws || ws.readyState === WebSocket.CLOSED) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`CDP WebSocket shutdown exceeded ${timeoutMs} ms.`)), timeoutMs);
    ws.addEventListener('close', () => { clearTimeout(timer); resolve(); }, { once: true });
    try { ws.close(); } catch (error) { clearTimeout(timer); reject(error); }
  });
}

async function main() {
  if (typeof WebSocket === 'undefined') throw new Error('Node.js built-in WebSocket is unavailable; use Node.js 22 or newer.');
  const checkedExpressions = checkBrowserExpressions();
  log(`PASS: compiled ${checkedExpressions.length} actual browser-side expressions before CDP startup.`);
  setPhase('startup');
  log('Connecting to Chromium DevTools (10-second WebSocket deadline).');
  setPhase('cdp-connect');
  const version = await waitFor(() => fetchJson(`http://127.0.0.1:${debugPort}/json/version`, 1500), 10000, 'DevTools version endpoint');
  const target = await fetchJson(`http://127.0.0.1:${debugPort}/json/new?about:blank`, 5000, { method: 'PUT' });
  const browserTargetId = target.id;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  activeSocket = ws;
  await waitForSocketOpen(ws, 10000);

  let browserSocket = null;
  let browserNextId = 1;
  const browserPending = new Map();
  if (correctnessCheck) {
    browserSocket = new WebSocket(version.webSocketDebuggerUrl);
    activeBrowserSocket = browserSocket;
    await waitForSocketOpen(browserSocket, 10000);
    browserSocket.addEventListener('message', event => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (!message.id) return;
      const item = browserPending.get(message.id);
      if (!item) return;
      browserPending.delete(message.id);
      if (message.error) item.reject(new Error(message.error.message));
      else item.resolve(message.result);
    });
  }

  function browserCdp(method, params = {}) {
    if (!browserSocket || browserSocket.readyState !== WebSocket.OPEN) return Promise.reject(new Error(`Browser-level CDP connection is not open for ${method}.`));
    const id = browserNextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { browserPending.delete(id); reject(new Error(`Browser CDP command ${method} exceeded 10 seconds.`)); }, 10000);
      browserPending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); }
      });
      try { browserSocket.send(JSON.stringify({ id, method, params })); }
      catch (error) { clearTimeout(timer); browserPending.delete(id); reject(error); }
    });
  }

  let nextId = 1;
  const pending = new Map();
  let workerSession = null;
  const exceptions = [];
  const consoleErrors = [];
  const failedRequests = [];
  const requestUrls = new Map();
  ws.addEventListener('message', event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.method === 'Target.attachedToTarget' && message.params.targetInfo.type === 'worker') workerSession = message.params.sessionId;
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails || {};
      const description = details.exception?.description || details.text || 'JavaScript exception';
      const frame = details.exception?.details?.stackTrace?.callFrames?.[0];
      const location = frame ? ` at ${frame.url || '(inline)'}:${frame.lineNumber + 1}:${frame.columnNumber + 1}` : '';
      exceptions.push(`${description}${location}`);
    }
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(message.params.type)) consoleErrors.push(message.params.args?.map(x => x.value || x.description || '').join(' '));
    if (message.method === 'Network.requestWillBeSent') requestUrls.set(message.params.requestId, message.params.request.url);
    if (message.method === 'Network.loadingFailed') failedRequests.push({ url: requestUrls.get(message.params.requestId) || '(unknown URL)', error: message.params.errorText });
    if (!message.id) return;
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });

  function cdp(method, params = {}, sessionId) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) { reject(new Error(`CDP connection is not open for ${method}.`)); return; }
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP command ${method} exceeded 10 seconds.`)); }, 10000);
      pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); }
      });
      try { ws.send(JSON.stringify({ id, method, params, sessionId })); }
      catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
    });
  }

  async function evaluate(expression, awaitPromise = false, label = 'Runtime.evaluate', sessionId) {
    compileBrowserExpression(expression, label);
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result?.value;
  }

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Performance.enable');
  await cdp('Network.enable');
  if (useWorker) await cdp('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  if (!headed) await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  if (fixtureFile) {
    const fixture = JSON.parse(fs.readFileSync(fixtureFile, 'utf8'));
    const player = fixture.player || fixture;
    // The late-game fixture carries no options, so the game would start from getStartOptions() (offlineProd: true)
    // and add offline catch-up time on load. Seed the workload's offlineProd so it is persisted before the first tick.
    const options = { ...(fixture.options || {}), offlineProd: expectedOfflineProd };
    const seed = compileBrowserExpression(browserExpressions.fixtureSeed(player, options), 'fixture seed');
    const added = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: seed });
    globalThis.fixtureScriptIdentifier = added.identifier;
  }
  if (correctnessCheck) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: compileBrowserExpression(browserExpressions.correctnessBootstrap(), 'correctness bootstrap') });
  if (bulkAttribution) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: compileBrowserExpression(browserExpressions.bulkBootstrap(), 'bulk attribution bootstrap') });

  const gameUrl = arg('--game-url');
  if (!gameUrl) throw new Error('Missing --game-url.');
  log(`Navigating to ${gameUrl}; waiting up to 45 seconds for Vue and game initialization.`);
  setPhase('page-navigation');
  const pageUrl = new URL(gameUrl);
  pageUrl.searchParams.set('worker', useWorker ? '1' : '0');
  await cdp('Page.navigate', { url: pageUrl.href });
  setPhase('vue-initialization');
  try {
    await waitFor(async () => evaluate(correctnessCheck ? browserExpressions.correctnessReadiness() : browserExpressions.readiness(), false, 'readiness'), 45000, 'Vue mount and completed game updates');
  } catch (error) {
    let runtimeState = null;
    try {
      runtimeState = await evaluate(browserExpressions.startupState(), false, 'startup diagnostics');
    } catch { }
    throw new Error(`${error.message} Runtime state: ${JSON.stringify(runtimeState)}. Failed requests: ${JSON.stringify(failedRequests)}. Console errors: ${JSON.stringify(consoleErrors)}. Exceptions: ${JSON.stringify(exceptions)}`);
  }
  if (correctnessCheck) {
    await evaluate('window.__ptReleaseRaf()', false, 'release initial held animation frame');
    await waitFor(async () => evaluate(browserExpressions.readiness(), false, 'post-release readiness'), 5000, 'initial simulation updates after releasing animation frames');
  }
  await delay(500);

  const ready = await evaluate(browserExpressions.ready(), false, 'startup metadata');
  // The bridge replaces getPointGen only when the worker is running.
  const workerActive = await evaluate(`String(window.getPointGen).includes('tmp.pointGen')`, false, 'worker mode check');
  if (workerActive !== useWorker) throw new Error(`Requested worker=${useWorker} but the page is running worker=${workerActive}.`);
  let settingsApplied = await evaluate(browserExpressions.applyOptions(), false, 'apply requested game options');
  if (useWorker) {
    // Worker settings arrive with a later snapshot, not synchronously.
    settingsApplied = await waitFor(async () => {
      const s = await evaluate(browserExpressions.runtimeState(), false, 'wait for worker settings');
      return s.notation === 'Cancer' && s.updateRate === 60 && { notation: s.notation, updateRate: s.updateRate, offlineProd: s.offlineProd };
    }, 10000, 'worker to apply Cancer notation / 60 FPS');
  }
  if (settingsApplied.notation !== 'Cancer' || settingsApplied.updateRate !== 60) {
    throw new Error(`Requested Cancer notation / 60 FPS settings did not apply through game options: ${JSON.stringify(settingsApplied)}.`);
  }

  // Observe animation cadence without changing the application's update scheduler.
  await evaluate(browserExpressions.startRafObserver(), false, 'RAF observer');
  if (warmupSeconds) { log(`Warm-up for ${warmupSeconds} seconds.`); setPhase('warmup'); await delay(warmupSeconds * 1000); }
  const preTimingState = await evaluate(browserExpressions.runtimeState(), false, 'pre-timing loaded save/options state');
  if (preTimingState.notation !== 'Cancer' || preTimingState.updateRate !== 60 || preTimingState.offlineProd !== expectedOfflineProd) {
    throw new Error(`Workload options were not in effect before timing: ${JSON.stringify({notation:preTimingState.notation, updateRate:preTimingState.updateRate, offlineProd:preTimingState.offlineProd, expectedOfflineProd})}.`);
  }
  if (headed) { await cdp('Page.bringToFront'); await delay(150); }
  await evaluate(browserExpressions.armWindowMonitor(), false, 'arm focus, visibility, viewport and page-notification observers');
  // Taken just before the timed window so it is not part of the CDP/page bracket.
  const cohortStart = await evaluate(browserExpressions.cohortSnapshot(), false, 'cohort start snapshot');
  const baselineStart = await evaluate(browserExpressions.baselineStart(), false, 'baseline start snapshot');
  if (headed && (!baselineStart.visible || !baselineStart.focused)) throw new Error(`Headed browser lost visibility or focus before baseline: ${JSON.stringify({visible:baselineStart.visible,focused:baselineStart.focused})}.`);
  const metricsStart = await cdp('Performance.getMetrics');
  const startUtc = new Date().toISOString();
  log(`Collecting uninstrumented baseline for ${sampleSeconds} seconds.`);
  setPhase('baseline');
  await delay(sampleSeconds * 1000);
  const endUtc = new Date().toISOString();
  const baselineEnd = await evaluate(browserExpressions.baselineEnd(baselineStart.rafIndex), false, 'baseline end snapshot');
  if (headed && (!baselineEnd.visible || !baselineEnd.focused)) throw new Error(`Headed browser lost visibility or focus during baseline: ${JSON.stringify({visible:baselineEnd.visible,focused:baselineEnd.focused})}.`);
  const metricsEnd = await cdp('Performance.getMetrics');
  // Page CDP metrics exclude the worker thread, so record its own tick time.
  const workerAvgTickMs = useWorker ? await evaluate('window.getAvgTickTime()', false, 'worker tick time') : null;
  // Taken just after the bracket closes, so the end snapshot is not part of the measured window.
  const cohortEnd = await evaluate(browserExpressions.cohortSnapshot(), false, 'cohort end snapshot');
  const windowMonitor = await evaluate(browserExpressions.readWindowMonitor(), false, 'collect focus, visibility, resize and page notification evidence');

  const before = Object.fromEntries(metricsStart.metrics.map(x => [x.name, x.value]));
  const after = Object.fromEntries(metricsEnd.metrics.map(x => [x.name, x.value]));
  // Timestamp is retained so the benchmark suite can compute the same CDP/page
  // bracket excess used by YooA's harness without folding scripting/layout into CPU.
  const metricNames = ['Timestamp', 'TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'JSHeapUsedSize', 'Nodes', 'JSEventListeners'];
  const cdpDelta = {};
  for (const name of metricNames) {
    if (Number.isFinite(before[name]) && Number.isFinite(after[name])) {
      if (['JSHeapUsedSize', 'Nodes', 'JSEventListeners'].includes(name)) cdpDelta[name] = { start: before[name], end: after[name], delta: after[name] - before[name] };
      else cdpDelta[name] = after[name] - before[name];
    }
  }

  let bulkDiagnostics = null;
  if (bulkAttribution) {
    const bootstrap = await evaluate(`(() => {const s=window.__ptBulkAttrib;if(!s)throw new Error('Bulk attribution bootstrap missing in page context.');if(s.factoryCalls!==2)throw new Error('Expected exactly two static bulk closures, observed '+s.factoryCalls+'.');return {factoryCalls:s.factoryCalls}})()`, false, 'validate u/s bulk wrapper installation');
    log('Collecting separate low-overhead bulk timing window (10 seconds).');
    setPhase('bulk-timing');
    await evaluate(`(() => {const s=window.__ptBulkAttrib;for(const id of ['u','s'])s.timing[id]={calls:0,ms:0,costMs:0,expFnCalls:0,decimalOps:{}};s.mode='timing';s.active=true})()`, false, 'enable bulk timing counters');
    await delay(10000);
    const bulkTiming = await evaluate(`(() => {const s=window.__ptBulkAttrib;s.active=false;return {seconds:10,results:s.timing}})()`, false, 'collect bulk timings');

    log('Collecting separate Decimal operation-count window (5 seconds; timings excluded).');
    setPhase('bulk-operation-counts');
    const countSetup = await evaluate(browserExpressions.bulkEnableOperationCounts(), false, 'wrap Decimal prototype operations for diagnostic counting');
    await delay(5000);
    const bulkOperations = await evaluate(`(() => {const s=window.__ptBulkAttrib;s.active=false;return {seconds:5,results:s.operations}})()`, false, 'collect Decimal operation counts');
    await evaluate(browserExpressions.bulkDisableOperationCounts(), false, 'restore Decimal methods after diagnostic counting');
    const shadowCandidate = await evaluate(browserExpressions.bulkShadowCandidate(), false, 'compare exact-hint shadow search with current huge search');
    const costHoistBenchmark = await evaluate(browserExpressions.bulkCostHoistBenchmark(), false, 'compare current and constant-hoisted uCostExp over real late-game probes');
    bulkDiagnostics = {bootstrap, timing:bulkTiming, operationCounts:bulkOperations, shadowCandidate, costHoistBenchmark, countInstrumentation:{methods:countSetup.methods, methodDurationsMeasured:false}};
  }

  // CPU profile runs in its own window, before any wrappers are installed.
  let workerProfile = null;
  if (useWorker) {
    if (!workerSession) throw new Error('No worker DevTools session was attached.');
    const profileSeconds = Math.max(5, diagnosticSeconds);
    log(`Collecting worker CPU profile for ${profileSeconds} seconds.`);
    setPhase('worker-cpu-profile');
    await cdp('Profiler.enable', {}, workerSession);
    await cdp('Profiler.setSamplingInterval', { interval: 200 }, workerSession);
    await cdp('Profiler.start', {}, workerSession);
    await delay(profileSeconds * 1000);
    const { profile } = await cdp('Profiler.stop', {}, workerSession);
    workerProfile = topFunctions(profile);
  }

  // Instrument only the separate diagnostic interval. Baseline timings above remain unwrapped.
  log(`Collecting separate instrumented diagnostics for ${diagnosticSeconds} seconds.`);
  setPhase('diagnostic-setup');
  await evaluate(browserExpressions.instrumentation(), false, 'diagnostic instrumentation');
  if (useWorker) await evaluate(browserExpressions.instrumentation(), false, 'worker diagnostic instrumentation', workerSession);
  setPhase('diagnostic');
  await delay(diagnosticSeconds * 1000);
  const diagnostic = await evaluate(browserExpressions.diagnostic(), false, 'diagnostic result');
  const workerDiagnostic = useWorker ? await evaluate(browserExpressions.diagnostic(), false, 'worker diagnostic result', workerSession) : null;
  let uiResponsiveness = null;
  if (!headed && uiInteraction) {
    // Only workloads whose interactionSequence requests the Autosave toggle run this probe; it needs the Options tab,
    // which the fresh player does not open. Preserve the existing headless probe. Headed testing leaves UI interaction to
    // the person at the desktop and never injects its own clicks into the test run.
    const uiProbe = await evaluate(browserExpressions.armUiResponsiveness(), false, 'arm visible option responsiveness probe');
    for (let click = 0; click < 4; click++) {
      await cdp('Input.dispatchMouseEvent', {type:'mouseMoved', x:uiProbe.x, y:uiProbe.y});
      await cdp('Input.dispatchMouseEvent', {type:'mousePressed', x:uiProbe.x, y:uiProbe.y, button:'left', buttons:1, clickCount:1});
      await cdp('Input.dispatchMouseEvent', {type:'mouseReleased', x:uiProbe.x, y:uiProbe.y, button:'left', buttons:0, clickCount:1});
      await waitFor(async () => (await evaluate(browserExpressions.readUiResponsiveness(), false, 'wait for option UI frames')).records.length > click, 3000, `UI responsiveness sample ${click + 1}`);
      await delay(50);
    }
    uiResponsiveness = await evaluate(browserExpressions.readUiResponsiveness(), false, 'collect visible option responsiveness');
    if (uiResponsiveness.initial !== uiResponsiveness.final || uiResponsiveness.records.length !== 4 || uiResponsiveness.records.some(x => x.firstFrameState !== x.secondFrameState)) {
      throw new Error(`Reversible UI interaction did not return to its initial Autosave state: ${JSON.stringify(uiResponsiveness)}.`);
    }
  }
  const finalState = await evaluate(browserExpressions.finalState(), false, 'final state');

  let correctness = null;
  if (correctnessCheck) {
    log('Checking supported save/reload and hidden-tab progression in the disposable profile.');
    setPhase('correctness-save');
    const oldDocumentToken = await evaluate('window.__ptDocToken', false, 'capture pre-reload document identity');
    if (!oldDocumentToken) throw new Error('Correctness profile did not install its disposable reload marker.');
    const saved = await evaluate(`(() => { if (options.offlineProd) toggleOpt('offlineProd'); setNotation('Cancer'); setUpdateRate(60); save(true); return {player:localStorage.getItem('The-Plague-Tree-Vorona'), options:localStorage.getItem('The-Plague-Tree-Vorona_options'), settings:{notation:options.notation,updateRate:getUpdateRate(),offlineProd:options.offlineProd}}; })()`, false, 'save fixture through game save function');
    if (!saved.player || !saved.options || saved.settings.notation !== 'Cancer' || saved.settings.updateRate !== 60 || saved.settings.offlineProd !== false) {
      throw new Error(`Disposable save did not persist the requested game state and settings: ${JSON.stringify(saved.settings)}.`);
    }
    const captureScript = `window.__ptLoadCapture={player:localStorage.getItem('The-Plague-Tree-Vorona'),options:localStorage.getItem('The-Plague-Tree-Vorona_options')};`;
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: captureScript });
    if (globalThis.fixtureScriptIdentifier) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: globalThis.fixtureScriptIdentifier });
    setPhase('correctness-reload');
    await cdp('Page.reload', { ignoreCache: true });
    await waitFor(async () => evaluate(`window.__ptDocToken && window.__ptDocToken !== ${JSON.stringify(oldDocumentToken)}`, false, 'new document identity'), 15000, 'new browser document after reload');
    await waitFor(async () => evaluate(browserExpressions.correctnessReadiness(), false, 'reload readiness'), 45000, 'Vue mount after reloading the disposable save');
    const reload = await evaluate(browserExpressions.correctnessSignature(), false, 'compare reloaded player and options to saved JSON');
    if (!reload.passed) throw new Error(`Save/reload comparison failed: ${JSON.stringify(reload)}.`);
    await evaluate('window.__ptReleaseRaf()', false, 'release reloaded animation frames');
    await waitFor(async () => evaluate(browserExpressions.readiness(), false, 'post-reload readiness'), 5000, 'simulation after reload');

    setPhase('correctness-hidden');
    const visibleStart = await evaluate('({hidden:document.hidden,frameCount,timePlayed:player.timePlayed})', false, 'visible state before hiding');
    if (visibleStart.hidden) throw new Error('Page was already hidden before the visibility transition test.');
    const hiddenStartWall = Date.now();
    const backgroundTarget = await browserCdp('Target.createTarget', { url: 'about:blank' });
    await browserCdp('Target.activateTarget', { targetId: backgroundTarget.targetId });
    await waitFor(async () => evaluate('document.hidden', false, 'hidden state'), 5000, 'document.hidden after CDP hide');
    const hiddenStart = await evaluate('({hidden:document.hidden,frameCount,timePlayed:player.timePlayed})', false, 'hidden state start');
    await delay(2000);
    const hiddenEnd = await evaluate('({hidden:document.hidden,frameCount,timePlayed:player.timePlayed})', false, 'hidden state end');
    const hiddenSeconds = (Date.now() - hiddenStartWall) / 1000;
    await browserCdp('Target.activateTarget', { targetId: browserTargetId });
    await waitFor(async () => !(await evaluate('document.hidden', false, 'visible state')), 5000, 'document.visible after CDP restore');
    const visibleStartAgain = await evaluate('({hidden:document.hidden,frameCount,timePlayed:player.timePlayed})', false, 'visible state after returning');
    const visibleStartWall = Date.now();
    await delay(1000);
    const visibleEnd = await evaluate('({hidden:document.hidden,frameCount,timePlayed:player.timePlayed})', false, 'visible recovery end');
    const visibleSeconds = (Date.now() - visibleStartWall) / 1000;
    const hiddenGameSeconds = hiddenEnd.timePlayed - hiddenStart.timePlayed;
    const visibleGameSeconds = visibleEnd.timePlayed - visibleStartAgain.timePlayed;
    correctness = {
      saveReload: reload,
      hiddenToVisible: {
        hiddenStart, hiddenEnd, visibleStart: visibleStartAgain, visibleEnd,
        hiddenWallSeconds: hiddenSeconds, hiddenGameSeconds,
        hiddenUpdates: hiddenEnd.frameCount - hiddenStart.frameCount,
        visibleWallSeconds: visibleSeconds, visibleGameSeconds,
        visibleUpdates: visibleEnd.frameCount - visibleStartAgain.frameCount,
        hiddenTimeErrorSeconds: Math.abs(hiddenSeconds - hiddenGameSeconds),
        visibleTimeErrorSeconds: Math.abs(visibleSeconds - visibleGameSeconds)
      }
    };
    if (hiddenEnd.hidden !== true || visibleEnd.hidden !== false || correctness.hiddenToVisible.hiddenUpdates < 15 || correctness.hiddenToVisible.visibleUpdates < 35 || correctness.hiddenToVisible.hiddenTimeErrorSeconds > 0.35 || correctness.hiddenToVisible.visibleTimeErrorSeconds > 0.35) {
      throw new Error(`Hidden/visible timing check failed: ${JSON.stringify(correctness.hiddenToVisible)}.`);
    }
    await browserCdp('Target.closeTarget', { targetId: backgroundTarget.targetId });
  }

  const result = {
    status: 'ok',
    worker: useWorker,
    workerAvgTickMs,
    workerProfile,
    workerDiagnostic,
    browser: {product: version.Browser, userAgent: version['User-Agent']},
    page: ready,
    fixture: fixtureFile ? 'caller-supplied disposable JSON fixture' : 'fresh default player; no existing saves accessed',
    settingsApplied,
    preTimingState,
    progressionCheck: {baselineTimePlayedDelta: baselineEnd.timePlayed - baselineStart.timePlayed, baselinePointsStart: baselineStart.points, baselinePointsEnd: baselineEnd.points, final: finalState},
    baseline: {
      startUtc, endUtc, requestedSeconds: sampleSeconds,
      actualWallSeconds: (Date.parse(endUtc) - Date.parse(startUtc)) / 1000,
      completedUpdates: baselineEnd.frameCount - baselineStart.frameCount,
      updatesPerSecond: (baselineEnd.frameCount - baselineStart.frameCount) / sampleSeconds,
      timePlayedSeconds: baselineEnd.timePlayed - baselineStart.timePlayed,
      cdpDelta,
      animationFramePacing: baselineEnd.raf
    },
    measurementState: {start:baselineStart,end:baselineEnd,cohort:{start:cohortStart,end:cohortEnd},events:windowMonitor.events,notifications:windowMonitor.pageNotificationMutations,notificationApiPermission:windowMonitor.notificationApi,systemNotifications:'not observable by page-level CDP harness'},
    interruptions: windowMonitor.events.filter(e=>['blur','pagehide','visibilitychange'].includes(e.type)|| (e.type==='focus'&&!baselineStart.focused)).length,
    notificationTelemetry: {pageMutationObserver:true,events:windowMonitor.pageNotificationMutations,systemToastNotifications:'not observable; requires separate Windows notification instrumentation'},
    diagnostic: {seconds: diagnosticSeconds, instrumentationOverheadSeparateFromBaseline: true, ...diagnostic},
    uiResponsiveness: headed ? {probe:'headed mode did not automate UI input; any gameplay interaction must be recorded outside the helper',manualInteractionCaptured:false,samples:[]} : uiResponsiveness ? {probe:'four real CDP clicks toggling the visible Autosave option twice on and off; disposable profile only',initialAutosave:uiResponsiveness.initial,finalAutosave:uiResponsiveness.final,samples:uiResponsiveness.records} : {probe:'not run: this workload interactionSequence does not request the Autosave toggle (--ui-interaction not set)',requested:false,samples:[]},
    ...(bulkDiagnostics ? {bulkAttribution:bulkDiagnostics} : {}),
    ...(correctness ? {correctness} : {}),
    exceptions,
    consoleErrors,
    failedRequests
  };
  setPhase('report-write');
  log('Writing result JSON.');
  const partialResultFile = `${resultFile}.partial`;
  fs.writeFileSync(partialResultFile, JSON.stringify(result, null, 2));
  JSON.parse(fs.readFileSync(partialResultFile, 'utf8'));
  fs.renameSync(partialResultFile, resultFile);
  log('Result JSON is complete; closing CDP connection.');
  setPhase('shutdown');
  if (activeBrowserSocket) { await closeSocket(activeBrowserSocket, 2000); activeBrowserSocket = null; }
  await closeSocket(ws, 2000);
  setPhase('done');
}

if (process.argv.includes('--check-expressions')) {
  try {
    const checked = checkBrowserExpressions();
    console.log(`PASS: compiled ${checked.length} actual browser-side expressions: ${checked.join(', ')}`);
  } catch (error) {
    console.error(`FAIL: ${error.stack || String(error)}`);
    process.exitCode = 1;
  }
} else {
  main().catch(error => {
    try { setPhase('error'); } catch { }
    console.error(`[PlagueTree profiler] ERROR: ${error.stack || String(error)}`);
    try { activeSocket?.close(); } catch { }
    try { activeBrowserSocket?.close(); } catch { }
    process.exitCode = 1;
  });
}
