import assert from 'node:assert/strict';
import {Registry, DirectSecp256k1HdWallet} from '@cosmjs/proto-signing';
import {SigningStargateClient, defaultRegistryTypes} from '@cosmjs/stargate';
import {msgTypes} from '../../src/js/ts/structs.structs/registry';
import {SigningQueueManager} from '../../src/js/managers/SigningQueueManager';
import {TaskManager} from '../../src/js/managers/TaskManager';
import {TaskStateFactory} from '../../src/js/factories/TaskStateFactory';
import {TaskProcess} from '../../src/js/models/TaskProcess';
import {TASK_MANAGER_STATUS} from '../../src/js/constants/TaskManagerStatus';
import {TX_STATUS} from '../../src/js/models/SigningTransaction';
import {CHAIN} from '../../src/js/constants/ChainConstants';
import {signedSubmission} from '../../src/js/util/SignedSubmission';
import {workMessageIdentity, workSubmissionMatches, workSubmissionCommit, workAttemptHeight} from '../../src/js/util/WorkSubmission';
import {workProof} from '../../src/js/util/WorkDifficulty';
import {TEST_MNEMONIC} from './helpers';

let actor,registry,offline;
const factory=new TaskStateFactory(),height=4796000;
const challenges=(type,anchor,target)=>factory.initLocalTask(type,'x',target,anchor,2n).challenge;
function state(type='BUILD',anchor=height-10,rules=height,extra={}) {
  const object=type==='RAID' ? '9-1' : '5-1',target=type==='RAID' ? '2-1' : '5-1';
  const timed=type==='BUILD' || type==='RAID';
  const result=factory.initTaskFromWork({object_id:object,target_id:target,category:type,challenge:challenges(type,anchor,target),
    block_start:String(anchor),work_range:timed ? '2' : null,score_limit:timed ? null : String(2n**60n),first_legal_height:String(anchor+2),
    deadline:timed ? null : String(Math.floor(Date.now()/1000)+3600),snapshot_meta:{height:String(rules)},...extra});
  result.setBlockCheckpoint(height+20);
  return result;
}
function finish(work) {
  for(let nonce=0;;nonce++) {
    work.setCandidate(nonce);
    if(work.checkResultProof()) {work.setCompleted();return work;}
  }
}
function fixture() {
  const values=new Map(),control={signed:0,sent:0,lost:false,found:false,code:0,quota:false};
  globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,
    getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(control.quota)throw new Error('Quota exceeded');values.set(k,v);},removeItem:k=>values.delete(k)};
  globalThis.window=new EventTarget();globalThis.setInterval=()=>0;
  control.workers=[];globalThis.Worker=class {constructor(){control.workers.push(this);} postMessage(message){this.message=message;} terminate(){}};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(name,options,run)=>run({name})}}});
  const game={currentBlockHeight:height,currentBlockTime:Date.now(),signingAccount:actor,signingClient:offline,keyPlayers:{player:{id:'1-1'}},isSessionCurrent:()=>true};
  const submission={prepare:async tx=>{
    control.signed++;
    const messages=[{typeUrl:tx.intent.typeUrl,value:{...tx.intent.payload,creator:actor.address}}];
    const fee={gas:'20000000',amount:[{denom:'ualpha',amount:'0'}]};
    const raw=await offline.sign(actor.address,messages,fee,'',{chainId:CHAIN.ID,accountNumber:1,sequence:control.signed});
    return signedSubmission(raw,{messages,registry,fee,accountAddress:actor.address,accountNumber:1,sequence:control.signed,
      context:{chainId:CHAIN.ID,protocol:CHAIN.PROTOCOL,observedHeight:String(game.currentBlockHeight),timeoutHeight:'0'}});
  },assertSendable:()=>{},send:async tx=>{
    control.sent++;if(control.lost)throw new Error('Reply lost');
    return {stage:'check_tx',code:control.code,transactionHash:tx.submission.hash,chainId:CHAIN.ID,height:String(game.currentBlockHeight)};
  },find:async tx=>control.found ? {stage:'committed',code:control.code,chainId:CHAIN.ID,
    transactionHash:tx.submission.hash,blockHash:'A'.repeat(64),height:String(game.currentBlockHeight)} : null};
  const create=()=>{
    const signing={registry,queue:new SigningQueueManager(game,{registry,wsUrl:'ws://proof-fixture',submission})};
    const tasks=new TaskManager(game,{},signing,factory);tasks.setManagerStatus(TASK_MANAGER_STATUS.ONLINE);
    return {signing,tasks};
  };
  return {control,game,create,...create()};
}
function candidate(f,work=finish(state())) {f.tasks.processes[work.getPID()]=new TaskProcess(work);return work;}
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

async function identityTests() {
  for(const type of ['BUILD','MINE','REFINE','RAID']) {
    const f=fixture(),work=candidate(f,finish(state(type)));
    f.tasks.submitCompletedProof(work);const tx=f.signing.queue.findWorkSubmission(work);
    assert.ok(tx);assert.equal(workSubmissionMatches(tx,work,registry),true);
    assert.equal(workSubmissionMatches(tx,state(type,height-9),registry),false);
    if(type==='RAID'){const other=state(type);other.challenge=challenges(type,height-10,'2-2');assert.equal(workSubmissionMatches(tx,other,registry),false);}
    await f.signing.queue.transactOnBlock();assert.equal(tx.status,TX_STATUS.UNKNOWN);
    const signed=JSON.parse(JSON.stringify(tx));signed.intent.payload.proof='f'.repeat(64);
    assert.equal(workSubmissionMatches(signed,work,registry),true,'Signed bytes outrank mutable saved intent');
    signed.submission.hash='B'.repeat(64);assert.throws(()=>workSubmissionMatches(signed,work,registry),/hash mismatch/);
    f.tasks.closeSession();await tick();
  }
  const f=fixture(),bad=finish(state());bad.result_nonce+='1';candidate(f,bad);f.tasks.submitCompletedProof(bad);
  assert.equal(f.signing.queue.immediateQueue.length,0,'A proof that does not match its challenge is never queued');
  assert.equal(bad.isCompleted(),false);assert.equal(bad.result_hash,workProof(bad.challenge,bad.result_nonce));
  assert.equal(f.control.workers.length,1,'The work goes on instead');f.tasks.closeSession();
  console.log('All four proof identities bind the challenge, signed bytes and creator.');
}
async function recoveryTests() {
  const f=fixture(),work=candidate(f);f.control.lost=true;
  f.tasks.submitCompletedProof(work);f.tasks.submitCompletedProof(work);
  assert.equal(f.signing.queue.immediateQueue.length,1);assert.equal(f.tasks.proofObservers.size,1);
  const tx=f.signing.queue.findWorkSubmission(work);await f.signing.queue.transactOnBlock();
  assert.equal(tx.status,TX_STATUS.UNKNOWN);const originalBytes=tx.submission.bytes;
  f.tasks.closeSession();await tick();
  const reload=f.create();reload.signing.queue.loadPersistedState();reload.tasks.spawn(state());
  assert.equal(Object.keys(reload.tasks.processes).length,0,'A pending proof owns the work after reload');
  assert.equal(reload.tasks.proofObservers.size,1);
  await reload.signing.queue.transactOnBlock();await reload.signing.queue.transactOnBlock();
  assert.equal(f.control.signed,1);assert.equal(f.control.sent,1);
  assert.equal(reload.signing.queue.findWorkSubmission(work).submission.bytes,originalBytes);
  f.game.currentBlockHeight++;f.control.found=true;
  await reload.signing.queue.transactOnBlock();await tick();
  const committed=reload.signing.queue.findWorkSubmission(work);
  assert.equal(committed.status,TX_STATUS.SUCCEEDED);assert.equal(workSubmissionCommit(committed,work,registry),String(height+1));
  assert.equal(reload.tasks.workHeightFloor,BigInt(height+1));
  reload.tasks.spawn(state());assert.equal(Object.keys(reload.tasks.processes).length,0,'Stale work cannot rehash a committed completion');
  const bad={...committed,response:{...committed.response,transactionHash:'B'.repeat(64)}};
  assert.throws(()=>workSubmissionCommit(bad,work,registry),/committed evidence/);
  reload.tasks.closeSession();await tick();
  console.log('Double completion, lost reply, reload and delayed inclusion preserve one signed transaction.');
}
async function retryTests() {
  const f=fixture(),work=candidate(f);f.control.code=7;
  f.tasks.submitCompletedProof(work);await f.signing.queue.transactOnBlock();await tick();
  assert.equal(f.signing.queue.findWorkSubmission(work).status,TX_STATUS.DROPPED);
  assert.equal(f.tasks.processes['5-1'].state,work,'A refused proof is kept');assert.equal(f.tasks.workHeightFloor,BigInt(height+1));
  // Offers the proof on a block, along with the work as indexed by then.
  const offer=async(tasks,block,rules=block)=>{
    f.game.currentBlockHeight=block;tasks.spawn(state('BUILD',height-10,rules));tasks.retryCompletedProofs();
    await tasks.signingClientManager.queue.transactOnBlock();await tick();
  };
  await offer(f.tasks,height+1,height);assert.equal(f.control.signed,1,'Same indexed snapshot cannot retry a rejected proof');
  await offer(f.tasks,height+2);assert.equal(f.control.signed,2,'A newer ready snapshot can');
  await offer(f.tasks,height+3);assert.equal(f.control.signed,2,'Each refusal doubles the wait');
  await offer(f.tasks,height+4);assert.equal(f.control.signed,3);
  f.tasks.closeSession();await tick();

  // The proof outlives a reload, and is sent without hashing for it again.
  f.control.code=0;f.control.found=true;
  const reload=f.create();reload.signing.queue.loadPersistedState();
  await offer(reload.tasks,height+8);
  const settled=reload.signing.queue.findWorkSubmission(work);
  assert.equal(settled.status,TX_STATUS.SUCCEEDED);assert.equal(settled.intent.payload.nonce,work.result_nonce);
  assert.equal(f.control.signed,4);assert.equal(f.control.workers.length,0);
  assert.equal(Object.keys(reload.tasks.processes).length,0,'An accepted proof ends its work');
  reload.tasks.closeSession();await tick();

  // Reloading at the height of a refusal asks for newer work on the next block,
  // and still sits out the wait those refusals had earned.
  const refused=fixture(),kept=candidate(refused);refused.control.code=7;
  refused.tasks.submitCompletedProof(kept);await refused.signing.queue.transactOnBlock();await tick();
  const again=async(tasks,block,rules=block)=>{
    refused.game.currentBlockHeight=block;tasks.spawn(state('BUILD',height-10,rules));tasks.retryCompletedProofs();
    await tasks.signingClientManager.queue.transactOnBlock();await tick();
  };
  await again(refused.tasks,height+2);assert.equal(refused.control.signed,2);
  refused.tasks.closeSession();await tick();
  const reopened=refused.create();reopened.signing.queue.loadPersistedState();
  assert.equal(reopened.tasks.proofRetryNeeded,false);
  await again(reopened.tasks,height+2);
  assert.equal(Object.keys(reopened.tasks.processes).length,0,'The same snapshot cannot retry it');
  assert.equal(reopened.tasks.proofRetryNeeded,true,'So a newer one is asked for on the next block');
  assert.equal(reopened.tasks.workHeightFloor,BigInt(height+3));
  await again(reopened.tasks,height+3);assert.equal(refused.control.signed,2,'A reload does not skip the wait');
  await again(reopened.tasks,height+4);assert.equal(refused.control.signed,3);
  await again(reopened.tasks,height+7);assert.equal(refused.control.signed,3,'Nor does it start the count over');
  await again(reopened.tasks,height+8);assert.equal(refused.control.signed,4);
  reopened.tasks.closeSession();await tick();

  // A proof can wait in the queue, then fail before it is ever sent.
  const unsent=fixture(),waited=candidate(unsent);
  const prepare=unsent.signing.queue.submission.prepare;
  unsent.signing.queue.submission.prepare=async()=>{throw new Error('Simulation refused');};
  unsent.tasks.submitCompletedProof(waited);unsent.game.currentBlockHeight=height+30;
  await unsent.signing.queue.transactOnBlock();await tick();
  const failed=unsent.signing.queue.findWorkSubmission(waited);
  assert.equal(failed.status,TX_STATUS.DROPPED);assert.equal(failed.enqueuedAtBlock,height);
  assert.equal(failed.submission,null);assert.equal(failed.response,null);
  assert.equal(workAttemptHeight(failed),BigInt(height+30));
  assert.equal(unsent.tasks.workHeightFloor,BigInt(height+31));
  unsent.signing.queue.submission.prepare=prepare;
  const reloaded=unsent.create();reloaded.signing.queue.loadPersistedState();
  assert.equal(workAttemptHeight(reloaded.signing.queue.findWorkSubmission(waited)),BigInt(height+30),'The refusal height is saved');
  unsent.tasks.spawn(state('BUILD',height-10,height+1));unsent.tasks.retryCompletedProofs();
  assert.equal(unsent.signing.queue.immediateQueue.length,0,'Rules from before the refusal cannot retry it');
  unsent.game.currentBlockHeight=height+31;
  unsent.tasks.spawn(state('BUILD',height-10,height+31));unsent.tasks.retryCompletedProofs();
  assert.equal(unsent.signing.queue.immediateQueue.length,1);
  unsent.tasks.closeSession();reloaded.tasks.closeSession();await tick();

  // A stronger shield can leave a finished proof short of the bar.
  const raised=fixture(),short=candidate(raised);
  short.checkResultProof=()=>false;raised.tasks.submitCompletedProof(short);
  assert.equal(raised.signing.queue.immediateQueue.length,0);assert.equal(short.isCompleted(),false);
  assert.equal(raised.control.workers.length,1);
  assert.equal(raised.control.workers[0].message.state.result_nonce,short.result_nonce,'The search goes on from the best proof so far');
  raised.tasks.closeSession();await tick();

  const quota=fixture(),held=candidate(quota);quota.control.quota=true;quota.tasks.submitCompletedProof(held);
  assert.equal(quota.signing.queue.immediateQueue.length,0);assert.equal(quota.tasks.processes['5-1'].state,held);
  quota.control.quota=false;quota.tasks.retryCompletedProofs();assert.equal(quota.signing.queue.immediateQueue.length,1);
  quota.tasks.closeSession();await tick();

  const pressure=fixture(),older=candidate(pressure);pressure.control.lost=true;
  pressure.tasks.submitCompletedProof(older);await pressure.signing.queue.transactOnBlock();
  const newer=finish(state('BUILD',height-5,height));pressure.tasks.spawn(newer);
  pressure.tasks.submitCompletedProof(newer);assert.equal(pressure.signing.queue.immediateQueue.length,0);
  assert.equal(pressure.tasks.processes['5-1'].state,newer,'A new candidate waits behind uncertain account evidence');
  pressure.control.found=true;pressure.game.currentBlockHeight++;await pressure.signing.queue.transactOnBlock();await tick();
  assert.equal(pressure.tasks.processes['5-1'].state,newer,'Settling old work cannot remove a newer anchor');
  pressure.tasks.retryCompletedProofs();assert.equal(pressure.signing.queue.immediateQueue.length,1);
  pressure.tasks.closeSession();await tick();
  console.log('Refused proofs are kept, backed off and sent again on newer work, even after a reload; quota/unknown pressure retains candidates without duplicate sends.');
}
async function heldTests() {
  const f=fixture(),work=candidate(f,finish(state('MINE',height-10,height,{submission_blocker:'under_raid'})));
  f.tasks.submitCompletedProof(work);f.tasks.retryCompletedProofs();
  assert.equal(f.signing.queue.immediateQueue.length,0,'A raid holds a finished daily proof');
  assert.equal(f.tasks.processes['5-1'].state,work);
  f.tasks.spawn(state('MINE',height-10,height+1,{submission_blocker:''}));
  assert.equal(f.tasks.processes['5-1'].state.result_hash,work.result_hash,'The same challenge keeps its proof once the raid ends');
  f.tasks.retryCompletedProofs();assert.equal(f.signing.queue.immediateQueue.length,1);
  f.tasks.closeSession();await tick();

  const late=fixture();candidate(late,finish(state('MINE',height-10,height,{submission_blocker:'no_ore',deadline:'1'})));
  late.tasks.dropExpiredWork();
  assert.equal(Object.keys(late.tasks.processes).length,0,'A daily proof is worthless after its deadline');
  assert.equal(late.tasks.proofRetryNeeded,true);late.tasks.closeSession();
  console.log('Raids and missing ore hold a daily proof until they clear or its deadline passes.');
}
async function logoutTests() {
  const f=fixture(),work=candidate(f);f.tasks.submitCompletedProof(work);await f.signing.queue.transactOnBlock();
  assert.equal(f.signing.queue.settlementWaiters.size,1);f.tasks.closeSession();await tick();
  assert.equal(f.signing.queue.settlementWaiters.size,0);f.control.found=true;f.game.currentBlockHeight++;
  await f.signing.queue.transactOnBlock();await tick();
  assert.equal(f.tasks.workHeightFloor,0n);assert.equal(f.tasks.proofRetryNeeded,false);
  f.tasks.submitCompletedProof(work);assert.equal(f.signing.queue.immediateQueue.length,0,'A closed task cannot enqueue a late completion');
  console.log('Logout cancels task observers without deleting signed recovery evidence.');
}
async function removalTests() {
  const f=fixture(),work=candidate(f);f.tasks.submitCompletedProof(work);await f.signing.queue.transactOnBlock();
  const tx=f.signing.queue.findWorkSubmission(work);
  f.tasks.isWorkCurrent=()=>true;
  f.tasks.fetchWork=async()=>[];
  await f.tasks.fetchAndSpawnOutstandingWork();
  assert.equal(Object.keys(f.tasks.processes).length,0,'Authoritative empty work removes a completed candidate outside the task lanes');
  assert.equal(f.signing.queue.findWorkSubmission(work).id,tx.id,'Removing work preserves its durable transaction');
  f.tasks.closeSession();await tick();
  console.log('Authoritative work removal stops completed candidates without erasing queued or signed records.');
}
(async()=>{
  const wallet=await DirectSecp256k1HdWallet.fromMnemonic(TEST_MNEMONIC,{prefix:'structs'});
  [actor]=await wallet.getAccounts();registry=new Registry([...defaultRegistryTypes,...msgTypes]);
  offline=await SigningStargateClient.offline(wallet,{registry});
  await identityTests();await recoveryTests();await retryTests();await heldTests();await logoutTests();await removalTests();
})().then(()=>{process.exitCode=0;},error=>{console.error(error);process.exitCode=1;});
