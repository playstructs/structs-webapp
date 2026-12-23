import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as Structs from '../../src/js/ts/structs.structs/types/structs/structs/query';
import {SigningClientManager} from '../../src/js/managers/SigningClientManager';
import {TASK} from '../../src/js/constants/TaskConstants';
import {TASK_STATUS} from '../../src/js/constants/TaskStatus';
import {depotSaleChallenge, verifyDepotSaleWork} from '../../src/js/util/FleetDepotWork';

// structsd v0.24.0 (0cc3a0b9), x/structs/keeper/fleet_depot_test.go.
const CHAIN_ID='depot-test-1', PLAYER='1-42', SHIP='5-123', NONCE=155425483;
const PROOF='00000001838c8025d2418c320b638e1acf500cc76034b6052277bf02d635823b';
const WORK={version:'structs/fleet-depot-sell/v1',structId:SHIP,playerId:PLAYER,typeId:'9',referenceHeight:'100',expiresAt:'3700',
  work:'600000000',limit:'30744573456',header:Buffer.from(Array.from({length:32},(_,i)=>i)).toString('hex'),
  challenge:'5421adf1af355b55cd13e8ebb675cf4ba450383f6cd3d616788055036b77ca37',height:'101',blockedReason:''};

function saleWork() {
  assert.equal(depotSaleChallenge(CHAIN_ID,WORK),WORK.challenge);
  verifyDepotSaleWork(CHAIN_ID,PLAYER,SHIP,WORK);
  for (const [chain,player,ship] of [['structstestnet-111',PLAYER,SHIP],[CHAIN_ID,'1-4',SHIP],[CHAIN_ID,PLAYER,'5-12']]) {
    assert.throws(()=>verifyDepotSaleWork(chain,player,ship,WORK),/Invalid Fleet Depot sale work/);
  }
  for (const change of [{version:'structs/fleet-depot-sell/v2'},{typeId:'4'},{typeId:'1'},{work:'1',limit:'18446744073709551615'},
    {limit:'30744573457'},{referenceHeight:'101'},{challenge:'0'.repeat(64)},{header:'f'.repeat(64)}]) {
    assert.throws(()=>verifyDepotSaleWork(CHAIN_ID,PLAYER,SHIP,{...WORK,...change}),/Invalid Fleet Depot sale work/);
  }
  assert.throws(()=>verifyDepotSaleWork(CHAIN_ID,PLAYER,SHIP,{...WORK,blockedReason:'damaged_or_unaccounted_ship'}),/damaged/);
  console.log('Sale challenge matches the release vector and any other ship, seller, chain or target is refused before hashing.');
}

// The production worker bundle, started just short of the release's own nonce.
const source=fs.readFileSync(process.env.STRUCTS_WORKER_TEST_BUNDLE,'utf8');
const workers=[];
let behaviour='solve';
class BundledWorker {
  constructor(url) {
    assert.match(String(url),/workers\/TaskWorker.*\.js$/);
    workers.push(this);
    const later=fn=>setImmediate(()=>{if(!this.terminated)fn();});
    const reply=value=>{const data=structuredClone(value);later(()=>this.onmessage({data}));};
    this.context={onmessage:null,console,Date,TextEncoder,TextDecoder,postMessage:reply,
      MessageChannel:class {constructor(){this.port1={onmessage:null};this.port2={postMessage:()=>later(()=>this.port1.onmessage({data:null}))};}}};
    this.context.self=this.context;
    vm.createContext(this.context);vm.runInContext(source,this.context,{timeout:1000});
  }
  postMessage(value) {
    const request=structuredClone(value);
    this.request=request;
    if (behaviour==='silent') return;
    if (behaviour==='outdated') request.version='old-worker',setImmediate(()=>this.onmessage({data:{version:'old-worker',state:request.state}}));
    if (behaviour==='forged') setImmediate(()=>this.onmessage({data:{version:TASK.WORKER_VERSION,
      state:{...request.state,status:TASK_STATUS.COMPLETED,result_nonce:'1',result_hash:'0'.repeat(64)}}}));
    if (behaviour!=='solve') return;
    request.state.nonce_current=NONCE-TASK.HASH_BATCH_SIZE-10;
    this.context.onmessage({data:request});
  }
  terminate() {this.terminated=true;}
}
globalThis.Worker=BundledWorker;

function client(work=WORK) {
  const manager=Object.create(SigningClientManager.prototype), session=new AbortController();
  Object.defineProperty(manager,'sessionSignal',{value:session.signal});
  manager.gameState={keyPlayers:{player:{id:PLAYER}}};
  manager.chainQuery={readSnapshot:async read=>({chainId:CHAIN_ID,height:'101',data:await read({request:async(service,method,bytes)=>{
    assert.equal(`${service}/${method}`,'structs.structs.Query/FleetDepotSellWork');
    assert.equal(Structs.QueryFleetDepotSellWorkRequest.decode(bytes).structId,SHIP);
    return Structs.QueryFleetDepotSellWorkResponse.encode(Structs.QueryFleetDepotSellWorkResponse.fromPartial(work)).finish();
  }})})};
  return {manager,session};
}
async function saleProof() {
  const proof=await client().manager.proveFleetDepotSale(SHIP);
  assert.deepEqual(proof,{referenceHeight:'100',expiresAt:'3700',proof:PROOF,nonce:String(NONCE)});
  assert.equal(workers.length,1);assert.equal(workers[0].terminated,true);

  await assert.rejects(client({...WORK,blockedReason:'not_home_online'}).manager.proveFleetDepotSale(SHIP),/not_home_online/);
  await assert.rejects(client({...WORK,playerId:'1-9'}).manager.proveFleetDepotSale(SHIP),/Invalid Fleet Depot/);
  assert.equal(workers.length,1,'No worker starts for a sale the chain would refuse');
  for (behaviour of ['outdated','forged']) {
    await assert.rejects(client().manager.proveFleetDepotSale(SHIP),/Hashing worker/);
    assert.equal(workers.at(-1).terminated,true);
  }
  behaviour='silent';
  for (const stop of ['caller','session']) {
    const {manager,session}=client(), caller=new AbortController();
    const count=workers.length, hashing=manager.proveFleetDepotSale(SHIP,caller.signal);
    while (workers.length===count) await new Promise(setImmediate);
    (stop==='caller'?caller:session).abort(new Error(`stopped by ${stop}`));
    await assert.rejects(hashing,new RegExp(`stopped by ${stop}`));
    assert.equal(workers.at(-1).terminated,true);
    await assert.rejects(manager.proveFleetDepotSale(SHIP,caller.signal),stop==='caller'?/stopped by caller/:/stopped by session/);
    assert.equal(workers.length,count+1);
  }
  const offline=client().manager;offline.chainQuery=null;
  await assert.rejects(offline.proveFleetDepotSale(SHIP),/connection unavailable/);
  console.log('The production worker reproduces the release proof; blocked, forged, outdated and cancelled sales stop cleanly.');
}

async function main() {saleWork();await saleProof();}
main().then(()=>{process.exitCode=0;},error=>{console.error(error);process.exitCode=1;});
