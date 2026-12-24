import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {firstLegalHeight, proofScore, raidRange, scoreLimit, timedTarget, workProof, workUint64} from '../../src/js/util/WorkDifficulty';
import {NonceHasher} from '../../src/js/util/NonceHasher';
import {estimatedBits} from '../../src/js/util/DifficultyEstimator';
import {TaskStateFactory} from '../../src/js/factories/TaskStateFactory';
import {TaskProcess} from '../../src/js/models/TaskProcess';
import {TASK} from '../../src/js/constants/TaskConstants';
import {TASK_STATUS} from '../../src/js/constants/TaskStatus';
import {TASK_TYPES} from '../../src/js/constants/TaskTypes';
import {EVENTS} from '../../src/js/constants/Events';

// Fixed consensus vectors from structsd v0.24.0 (0cc3a0b9), production_work_test.go and timed_work_test.go.
const EXTRACT='879ca5f58008ccc782e6622f45e9209601d09c65c20319b021a678460c77f005';
const RAID='de356aaeba5a939d6c166370a32bd22d8fe14e87ad821f71e896947eb0f7e2c4';
for (const [challenge,nonce,proof] of [
  [EXTRACT,'24258','0000b42cf43edec03a788ba0f7dab46f73d3a14b4107846174d05e8f12eff837'],
  ['9524bace7104fc9bf3f80c50b81f41e014837d98c958b8696fd8f353222614ad','7933','0000d7da858bf518f33db1a8b2d464db65618514685baa1a44d806790aafd5f4'],
  [RAID,'18446744073709551615','00036ceb6027a97bc2faa166675044372caa5634c0ce5b4df7664af84ae03e70']]) {
  assert.equal(workProof(challenge,nonce),proof);
  if (nonce.length<16) {
    const hasher=new NonceHasher(challenge);hasher.scan(Number(nonce),1);
    assert.equal(hasher.bestScore(),proofScore(proof));
    assert.equal(hasher.bestNonce,Number(nonce));
  }
}
assert.equal(scoreLimit(65536)>=proofScore(workProof(EXTRACT,'24258')),true);
assert.equal(scoreLimit(600000000),30744573456n);
assert.equal(scoreLimit(2n**31n),8589934591n);
assert.equal(scoreLimit(0),0n);
for (const [start,height,range] of [[0,100,25],[100,99,25],[1,1,25],[1,2,25],[1,500,1],[1,500,0]]) {
  assert.equal(timedTarget(start,range,height).work,0n);
}
[93,95,97,99,101].forEach((age,i)=>assert.deepEqual([timedTarget(1,160,age+1).bits,timedTarget(1,160,age+1).work],[31-i,1n<<BigInt(31-i)]));
for (const [displayed,want] of [[0,0n],[24,0n],[25,25n],[26,25n],[29,28n],[212,165n],[224,174n],[225,175n],[226,176n],[275,225n],
  ['18446744073709551615',2n**64n-51n]]) assert.equal(raidRange(displayed),want);
assert.equal(firstLegalHeight(6,160),99n);
assert.equal(firstLegalHeight(1,raidRange(212)),97n);
assert.equal(firstLegalHeight(1,raidRange(225)),102n);
assert.equal(firstLegalHeight('18446744073709551615',160),0n);
// Every live build range, against an independent linear reference at both edges of the gate.
for (const range of [10,160,200,215,220,250,305,450,455,460,515,600,700,720,765,1440,2880,3600,5000]) {
  const open=firstLegalHeight(100,range);
  for (const height of [open-1n,open,100n+BigInt(range)-1n,100n+BigInt(range)]) {
    const ceiling=(height-100n)**252n;let power=1n,want=256;
    while (want>4 && (power*=BigInt(range))<=ceiling) want--;
    const target=timedTarget(100,range,String(height));
    assert.equal(target.bits,want,`${range}@${height}`);
    assert.equal(target.limit>0n,height>=open);
    assert.ok(Math.abs(estimatedBits(Number(height-100n),range)-want)<=1,'display estimate stays within one bit');
  }
}
for (const invalid of [null,undefined,-1,1.5,Number.MAX_SAFE_INTEGER+1,'01','1e3','-1','18446744073709551616']) {
  assert.throws(()=>workUint64(invalid));
}
// The fast hasher agrees with an independent SHA-256, including where the nonce carries into its high word.
{
  const reference=nonce=>{const input=Buffer.alloc(40);Buffer.from(RAID,'hex').copy(input);input.writeBigUInt64BE(BigInt(nonce),32);
    return createHash('sha256').update(input).digest('hex');};
  for (const start of [0,2**32-50,2**52]) {
    const hasher=new NonceHasher(RAID);hasher.scan(start,60);hasher.scan(start+60,40);
    const best=Array.from({length:100},(_,i)=>[reference(start+i),start+i]).sort()[0];
    assert.equal(workProof(RAID,String(best[1])),best[0]);
    assert.deepEqual([hasher.bestNonce,hasher.bestScore()],[best[1],proofScore(best[0])]);
  }
  assert.throws(()=>new NonceHasher('00'));
}

const factory = new TaskStateFactory();
function task(range='25', height='4796001') {
  const state = factory.initStructTask('5-1',TASK_TYPES.BUILD,'4796000',range);
  state.nonce_start=0;state.nonce_current=0;
  state.setBlockCheckpoint(height);
  return state;
}
const NOW=Math.floor(Date.now()/1000);
function daily(extra={}) {
  const state = factory.initTaskFromWork({object_id:'5-31',target_id:'5-31',category:TASK_TYPES.MINE,challenge:EXTRACT,
    block_start:'321',work_range:null,score_limit:String(scoreLimit(65536)),first_legal_height:'322',deadline:String(NOW+3600),step:1,
    submission_blocker:'',snapshot_meta:{height:'322'},...extra});
  state.nonce_start=0;state.nonce_current=0;
  state.setBlockCheckpoint('322');
  return state;
}
const state = task();
state.block_checkpoint_time = new Date(0);
assert.equal(state.getScoreLimit(),0n,'elapsed wall time cannot advance proof eligibility');
state.setBlockCheckpoint('4796025');
let nonce=0;
do {state.setCandidate(++nonce);} while(!state.checkResultProof() && nonce<10000);
assert.equal(state.checkResultProof(),true);
assert.ok(proofScore(state.result_hash)<=scoreLimit(16));
state.result_nonce+='1';
assert.equal(state.checkResultProof(),false,'proof must match its exact input');
state.result_nonce=String(nonce);
state.result_hash='0'.repeat(64);
assert.equal(state.checkResultProof(),false,'an invented zero hash is not a proof');
state.setBlockCheckpoint('4796001');
assert.equal(state.block_checkpoint,'4796025','late blocks cannot move observation backwards');
{
  const step=daily();step.setCandidate(24258);
  assert.equal(step.checkResultProof(),true);
  step.first_legal_height='323';
  assert.equal(step.checkResultProof(),false,'the activation block itself cannot be solved');
  assert.equal(step.isExpired(null),false);assert.equal(step.isExpired((NOW+3600)*1000-1),false);assert.equal(step.isExpired((NOW+3600)*1000),true);
  const idle=step.getPercentCompleteEstimate(1000,0);step.iterations=65536;
  assert.ok(step.getPercentCompleteEstimate(1000,0)>idle && step.getPercentCompleteEstimate(1000,0)<1);
  assert.ok(Math.abs(daily().getTimeRemainingEstimate(1000,0)-65.536)<0.001);
}

// Run the actual production worker bundle with a deterministic message queue. A batch
// returns control to this host before the next message; an infinite loop fails.
const source=fs.readFileSync(process.env.STRUCTS_WORKER_TEST_BUNDLE,'utf8');
function workerHarness() {
  const messages=[], timers=new Map();let timerId=0;
  const context={onmessage:null,console,Date,TextEncoder,TextDecoder,
    postMessage(value){messages.push(structuredClone(value));},
    setTimeout(fn){timers.set(++timerId,fn);return timerId;},
    clearTimeout(id){timers.delete(id);}};
  context.MessageChannel = class {
    constructor() {
      this.port1 = {onmessage:null};
      this.port2 = {postMessage:() => timers.set(++timerId, () => this.port1.onmessage({data:null}))};
    }
  };
  context.self=context;
  vm.createContext(context);
  vm.runInContext(source,context,{timeout:1000});
  return {messages,timers,
    send(kind,state,revision,version=TASK.WORKER_VERSION){context.onmessage({data:{version,revision,kind,state:structuredClone(state)}});},
    step(){const [id,fn]=timers.entries().next().value??[];assert.ok(fn,'scheduled batch');timers.delete(id);fn();}};
}
const run=(h,limit=400)=>{for(let i=0;h.timers.size && i<limit;i++)h.step();};
{
  const h=workerHarness(), s=task();s.status=TASK_STATUS.STARTING;
  h.send('start',s,1);h.step();
  assert.equal(h.messages.at(-1).state.status,TASK_STATUS.WAITING);
  assert.equal(h.timers.size,0,'waiting requires observed height, not a wall-clock timer');
  s.setBlockCheckpoint('4796025');h.send('update',s,2);run(h);
  const result=factory.make(h.messages.at(-1).state);
  assert.equal(result.status,TASK_STATUS.COMPLETED);
  assert.equal(result.checkResultProof(),true);
  assert.equal(result.block_start,'4796000');
  const count=h.messages.length;
  h.send('update',s,1);h.send('update',s,3,'old-worker');
  assert.equal(h.messages.length,count,'obsolete protocol/revision is refused');
  // A harder range at the same challenge invalidates the candidate without losing it.
  s.work_range='1953125';h.send('update',s,3);h.step();
  assert.equal(h.messages.at(-1).state.status,TASK_STATUS.WAITING);
  assert.equal(h.messages.at(-1).state.result_hash,result.result_hash);
  s.work_range='25';h.send('update',s,4);h.step();
  assert.equal(h.messages.at(-1).state.status,TASK_STATUS.COMPLETED);
  assert.equal(h.messages.at(-1).state.result_hash,result.result_hash);
}
{
  // Hashing starts before the gate opens, and the best score found so far completes as soon as it does.
  const h=workerHarness(), s=task('160','4796085');s.status=TASK_STATUS.STARTING;
  assert.equal(s.getScoreLimit(),0n);assert.equal(s.isWorthHashing(),true);
  h.send('start',s,1);h.step();h.step();
  assert.equal(h.messages.at(-1).state.status,TASK_STATUS.RUNNING);
  assert.equal(h.timers.size,1,'forced hashing yields for control messages');
  h.send('update',s,2);
  const early=h.messages.at(-1).state;
  assert.equal(early.iterations,2*TASK.HASH_BATCH_SIZE);
  assert.equal(early.nonce_current,2*TASK.HASH_BATCH_SIZE);
  assert.equal(early.result_exists,true);
  s.setBlockCheckpoint('4796160');h.send('update',s,3);h.step();
  const result=factory.make(h.messages.at(-1).state);
  assert.equal(result.status,TASK_STATUS.COMPLETED);
  assert.equal(result.result_hash,early.result_hash,'no further hashing was needed');
  assert.equal(result.checkResultProof(),true);
  // A replacement worker continues from the candidate and nonces it was given.
  const next=workerHarness(), resumed=factory.make(structuredClone(early));
  resumed.status=TASK_STATUS.STARTING;resumed.setBlockCheckpoint('4796160');
  next.send('start',resumed,1);next.step();
  assert.equal(next.messages.at(-1).state.result_hash,early.result_hash);
}
{
  const h=workerHarness(), s=daily();s.status=TASK_STATUS.STARTING;
  h.send('start',s,1);run(h);
  const result=factory.make(h.messages.at(-1).state);
  assert.equal(result.status,TASK_STATUS.COMPLETED);assert.equal(result.checkResultProof(),true);
  assert.equal(result.challenge,EXTRACT);
}

// Host-side worker generations/revisions keep a late worker from completing a replacement.
globalThis.window=new EventTarget();
globalThis.CustomEvent=class extends Event {constructor(name){super(name);}};
const workers=[];
globalThis.Worker=class {
  constructor(url){this.url=url;this.messages=[];workers.push(this);}
  postMessage(value){this.messages.push(structuredClone(value));}
  terminate(){this.terminated=true;}
};
let received=0;
window.addEventListener(EVENTS.TASK_WORKER_CHANGED,()=>received++);
const taskProcess = new TaskProcess(task('25','4796025'));
taskProcess.start();const first=workers.at(-1), firstRequest=first.messages.at(-1);
assert.match(String(first.url),/workers\/TaskWorker.*\.js$/);
const reply=(worker,request,state=request.state)=>worker.onmessage({data:{version:TASK.WORKER_VERSION,revision:request.revision,state}});
taskProcess.setBlockCheckpoint('4796026');
reply(first,firstRequest);assert.equal(received,0);
reply(first,first.messages.at(-1));assert.equal(received,1);
taskProcess.state.nonce_current=456;taskProcess.state.rules_height='4796025';
const changed=task('125','4796026');changed.rules_height='4796025';taskProcess.replaceState(changed);
assert.equal(taskProcess.state.nonce_current,456);
assert.equal(taskProcess.state.block_start,'4796000');
assert.equal(first.terminated,undefined,'same-work range change updates the worker in place');
changed.rules_height='4796026';taskProcess.replaceState(changed);
const delayed=task('1953125','4796026');delayed.rules_height='4796000';
taskProcess.replaceState(delayed);
assert.equal(taskProcess.state.work_range,'125','older snapshot cannot replace a newer rule');
delayed.rules_height=null;taskProcess.replaceState(delayed);
assert.equal(taskProcess.state.work_range,'125','unversioned hint cannot replace a versioned rule');
const oldAnchor=factory.initStructTask('5-1',TASK_TYPES.BUILD,'4795999','25');oldAnchor.setBlockCheckpoint('4796026');
taskProcess.replaceState(oldAnchor);
assert.equal(taskProcess.state.block_start,'4796000','late work response cannot restore an older anchor');
taskProcess.pause(300,0);reply(first,first.messages.at(-1));assert.equal(received,1);
taskProcess.start();const second=workers.at(-1);
reply(first,first.messages.at(-1));assert.equal(received,1);
reply(second,second.messages.at(-1));assert.equal(received,2);
const moved=factory.initStructTask('5-1',TASK_TYPES.BUILD,'4796020','25');moved.setBlockCheckpoint('4796026');
taskProcess.state.status=TASK_STATUS.WAITING;taskProcess.replaceState(moved);
assert.equal(second.terminated,true,'changed anchor replaces even a waiting worker');
assert.equal(taskProcess.state.block_start,'4796020');
const incompatible=workers.at(-1);
incompatible.onmessage({data:[taskProcess.state]});
assert.equal(incompatible.terminated,true,'old cached worker fails closed');
assert.equal(taskProcess.state.status,TASK_STATUS.TERMINATED);

// Exercise the existing ore reconciliation cases under the exact-string contract.
globalThis.setInterval=()=>0;
const {TaskManagerOreTest}=require('../../src/js/tests/TaskManagerOreTest');
const {DTest}=require('../../src/js/framework/DTestFramework');
const suite=new TaskManagerOreTest();
for(const value of Object.values(suite)) if(value instanceof DTest) {
  globalThis.window=new EventTarget();
  assert.equal(value.run(),true,value.testName);
}
console.log('Work consensus vectors, actual worker control loop, proof validation, host generation guards and ore reconciliation passed.');

async function workAPI() {
  const {GuildAPI}=require('../../src/js/api/GuildAPI');
  const api=new GuildAPI(), meta={height:'4796000',indexed_height:'4796000',observed_tip:'4796000',
    chain_id:'structstestnet-111',activation_height:'4796000',protocol:'v0.24.0',observed_protocol:'v0.24.0',
    api_contract:'structs-api-v024-1',cache_epoch:'structs-api-v024-1:v0.24.0',inventory_authority:'current-claims-v1',
    data_ready:true,transaction_ready:true,required_models:['work'],models:{work:{height:'4796000',ready:true}}};
  let rows=[];
  api.ajax={get:async()=>({success:true,errors:[],data:rows,meta})};
  const empty=await api.getWorkByPlayerId('1-1');
  assert.equal(empty.length,0);assert.equal(empty.snapshot_meta,meta);
  rows=[{object_id:'5-1',player_id:'1-1',category:TASK_TYPES.BUILD,target_id:'5-1',proof_version:1,challenge:EXTRACT,
    block_start:'9007199254740993',work_range:'18446744073709551615',score_limit:'0',first_legal_height:'0',deadline:null}];
  const work=await api.getWorkByPlayerId('1-1');
  assert.equal(work[0].snapshot_meta,meta);
  assert.equal(factory.initTaskFromWork(work[0]).block_start,'9007199254740993');
  assert.equal(factory.initTaskFromWork(work[0]).work_range,'18446744073709551615');
  assert.equal(factory.initTaskFromWork(work[0]).challenge,EXTRACT);
  for (const bad of [{proof_version:2},{challenge:null},{challenge:EXTRACT.toUpperCase()}]) {
    const good=rows;rows=[{...rows[0],...bad}];await assert.rejects(api.getWorkByPlayerId('1-1'),/work proof/);rows=good;
  }
  console.log('Work API preserves snapshot metadata for empty lists and exact uint64 inputs.');
}
workAPI().then(()=>{process.exitCode=0;},error=>{console.error(error);process.exitCode=1;});
