import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Secp256k1, ripemd160} from '@cosmjs/crypto';
import {toBech32} from '@cosmjs/encoding';
import {Registry, DirectSecp256k1HdWallet} from '@cosmjs/proto-signing';
import {SigningStargateClient, defaultRegistryTypes} from '@cosmjs/stargate';
import {BaseAccount} from 'cosmjs-types/cosmos/auth/v1beta1/auth';
import {QueryAccountResponse} from 'cosmjs-types/cosmos/auth/v1beta1/query';
import {SimulateRequest, SimulateResponse} from 'cosmjs-types/cosmos/tx/v1beta1/service';
import {AuthInfo, TxBody, TxRaw} from 'cosmjs-types/cosmos/tx/v1beta1/tx';
import * as Structs from '../../src/js/ts/structs.structs/types/structs/structs/query';
import {msgTypes} from '../../src/js/ts/structs.structs/registry';
import {SigningTransaction, TX_STATUS} from '../../src/js/models/SigningTransaction';
import {SigningQueueManager} from '../../src/js/managers/SigningQueueManager';
import {SigningClientManager} from '../../src/js/managers/SigningClientManager';
import {TransactionJournal} from '../../src/js/managers/TransactionJournal';
import {SigningSubmission, SigningDeferredError} from '../../src/js/managers/SigningSubmission';
import {GAMEPLAY_PERMISSIONS, gameplayIntent} from '../../src/js/util/GameplayIntent';
import {submissionBytes} from '../../src/js/util/SignedSubmission';
import {workAttemptHeight} from '../../src/js/util/WorkSubmission';
import {PERMISSIONS} from '../../src/js/constants/Permissions';
import {CHAIN} from '../../src/js/constants/ChainConstants';
import {STRUCTS_FREE_GAS} from '../../src/js/constants/Fee';
import {TEST_MNEMONIC,memoryStorage} from './helpers';
import marketMessages from './market-messages.json';
import managementMessages from './management-messages.json';

const max='18446744073709551615', prefix='/structs.structs.Msg';
const cases=[
  ['FleetMove',['9-1','2-2'],true,0],
  ['PlanetExplore',['1-1','New World'],true,0],
  ['PlanetRaidComplete',['9-1','0'.repeat(64),'123'],false,null],
  ['PlayerUpdateName',['1-1','Explorer'],false,null],
  ['StructActivate',['5-1',3],true,3],
  ['StructAttack',['5-1',['5-2','5-3'],'primary',4],true,4],
  ['StructBuildCancel',['5-1'],false,null],
  ['StructBuildComplete',['5-1','0'.repeat(64),'123'],false,null],
  ['StructBuildInitiate',['1-1',max,'land',max,5],true,5],
  ['StructDeactivate',['5-1'],true,0],
  ['StructDefenseClear',['5-1',2],true,2],
  ['StructDefenseSet',['5-1','5-2',2],true,2],
  ['StructMove',['5-1','planet','land',max,3],true,3],
  ['StructOreMinerComplete',['5-1','0'.repeat(64),'123'],false,null],
  ['StructOreRefineryComplete',['5-1','0'.repeat(64),'123'],false,null],
  ['StructStealthActivate',['5-1',3],true,3],
  ['StructStealthDeactivate',['5-1',3],true,3],
];
const digest=text=>createHash('sha256').update(text).digest();
const address=bytes=>toBech32('structs',bytes), REVOKED=address(new Uint8Array(20).fill(7));
const VOUCHER=`ibc/${digest('transfer/channel-0/uosmo').toString('hex').toUpperCase()}`;
const coin=(denom,amount)=>({denom,amount:String(amount)});
const vault=owner=>address(digest(`structs/vault/${owner}`).subarray(0,20));
// v0.24.0's new and changed messages, as one story: market-release_test.go runs
// these exact bytes, in this order, through the pinned release's own app.
const SALE={referenceHeight:'1',nonce:'821579280',proof:'00000006cbf28fb6ca320340feb2740e118bce8f9638cdd6a3e94723aa5eceda'};
const market=()=>[
  ['PlayerSend',[vault('0-75'),actor.address,[coin('ualpha',7)],{fromOwnerId:'0-75'}]],
  ['VaultSend',['0-71','12-71',[coin('uguild.0-71',500)]]],
  ['VaultSend',['0-72','12-72',[coin('uguild.0-71',500)]]],
  ['SubstationFleetDepotConnect',['12-71','4-1']],
  ['SubstationFleetDepotConnect',['12-72','4-1']],
  ['SubstationUpdateConnectionCapacityMaximum',['4-1','1500000']],
  ['FleetDepotUpdateListing',['12-71',9,90,110,5]],
  ['FleetDepotUpdateListing',['12-72',9,'0','0','5']],
  ['FleetDepotSell',['12-71','5-123','uguild.0-71',90,SALE]],
  ['FleetDepotBuy',['12-71',9,'uguild.0-71',110,'land',0]],
  ['FleetDepotImport',['12-71',9,'uguild.0-71',220,'12-72',2]],
  ['FleetDepotSabotage',['12-74',9]],
  ['SubstationFleetDepotDisconnect',['12-71','4-1']],
  ['GuildUpdateRankPurchase',['0-71',10,2,1,true]],
  ['GuildMembershipJoinByRankPurchase',['0-73',4,100,'']],
  ['GuildRankPurchase',['0-73',3,100,4]],
  ['ProviderCreate',['4-1',coin('ualpha',2),0,'0','0',1000,10000,1,1000,{rateCapacity:1000}]],
  ['AgreementOpen',['10-5',100,2000]],
  ['AgreementCapacityIncrease',['11-9',1000]],
  ['AgreementCapacityDecrease',['11-9',1000]],
  ['ProviderDelete',['10-5',{batchSize:1}]],
  ['ProviderRecoverBalance',['10-4']],
  ['AddressRevoke',[REVOKED,{priorityDenoms:['ualpha',VOUCHER]}]],
  ['PermissionGrantOnObject',['12-71','1-43',PERMISSIONS.TOKEN_TRANSFER]],
  ['PermissionSetOnObject',['12-71','1-43',PERMISSIONS.SUBSTATION_CONNECTION]],
  ['PermissionRevokeOnObject',['12-71','1-43',PERMISSIONS.SUBSTATION_CONNECTION]],
  ['PermissionGuildRankSet',['12-71','0-71',PERMISSIONS.TOKEN_TRANSFER,3]],
  ['PermissionGuildRankRevoke',['12-71','0-71',PERMISSIONS.TOKEN_TRANSFER]],
  ['VaultIBCTransfer',['1-42','channel-0','remote',coin(VOUCHER,7),{timestamp:'9223372036854775808'},{packetMemo:'memo'}]],
];
// Every other builder, again as one story; management-release_test.go runs it.
const VALIDATORS=[0x21,0x22].map(byte=>toBech32('structsvaloper',new Uint8Array(20).fill(byte)));
const NEIGHBOUR=address(new Uint8Array(20).fill(0x73)), SPARE=address(new Uint8Array(20).fill(8));
let recruit;
const management=()=>[
  ['ReactorInfuse',['',VALIDATORS[0],coin('ualpha',3000000)]],
  ['ReactorDefuse',['',VALIDATORS[0],coin('ualpha',1000000)]],
  ['ReactorCancelDefusion',['',VALIDATORS[0],coin('ualpha',1000000),3]], // the height of the block before this one
  ['ReactorBeginMigration',['',VALIDATORS[0],VALIDATORS[1],coin('ualpha',1000000)]],
  ['ReactorRestart',[VALIDATORS[0]]],
  ['GuildUpdateName',['0-71','Vanguard']],
  ['GuildUpdatePfp',['0-71','emblem-1']],
  ['GuildUpdateEndpoint',['0-71','https://vanguard.example/']],
  ['GuildUpdateEntrySubstationId',['0-71','4-1']],
  ['GuildUpdateEntryRank',[7,{guildId:'0-71'}]],
  ['GuildUpdateJoinInfusionMinimum',['0-71',5]],
  ['GuildUpdateJoinInfusionMinimumBypassByInvite',['0-71',1]],
  ['GuildUpdateJoinInfusionMinimumBypassByRequest',['0-71',1]],
  ['GuildUpdatePrimaryReactor',['0-71','3-21']],
  ['GuildUpdateBankConvertInFee',['0-71','0.01']],
  ['GuildUpdateBankConvertOutFee',['0-71','0.02']],
  ['GuildBankMint',[1000,2000,'0-71']],
  ['GuildBankMint',[1000,1000,'0-73']],
  ['GuildBankConvert',['0-71',100,1]],
  ['GuildBankRedeem',[coin('uguild.0-71',50),1]],
  ['GuildBankConvertToken',[coin('uguild.0-71',100),'0-73',1]],
  ['GuildBankConfiscateAndBurn',[NEIGHBOUR,5,'0-71']],
  ['GuildMembershipInvite',['0-71','1-43','']],
  ['GuildMembershipInviteRevoke',['0-71','1-43']],
  ['GuildMembershipRequestApprove',['0-71','1-44','']],
  ['GuildMembershipRequestDeny',['0-71','1-45']],
  ['PlayerUpdateGuildRank',['1-44',9,{guildId:'0-71'}]],
  ['GuildMembershipKick',['0-71','1-44']],
  ['GuildMembershipInviteDeny',['0-74','1-42']],
  ['GuildMembershipRequest',['0-76','1-42','']],
  ['GuildMembershipRequestRevoke',['0-76','1-42']],
  ['GuildMembershipInviteApprove',['0-72','1-42','']],
  ['GuildMembershipJoin',['0-77','1-42','',[`3-20-${vault('1-42')}`]]],
  ['GuildUpdateOwnerId',['0-73','1-43']],
  ['GuildCreate',['3-20','https://founders.example/','4-1']],
  ['GuildMembershipJoinProxy',[recruit.address,'',recruit.publicKey,recruit.signature,'Recruit','emblem-2','{"hue":120}']],
  ['PlayerUpdatePfp',['1-42','emblem-3']],
  ['PlayerUpdatePfpClientRenderAttributes',['1-42','{"hue":240}']],
  ['PlanetUpdateName',['2-42','Homeworld']],
  ['AllocationCreate',['1-42','1-42',1,1000]],
  ['AllocationUpdate',['6-9',2000]],
  ['SubstationCreate',['1-42','6-9']],
  ['SubstationUpdateName',['4-2','Relay']],
  ['SubstationUpdatePfp',['4-2','emblem-4']],
  ['SubstationAllocationDisconnect',['6-9']],
  ['SubstationAllocationConnect',['6-9','4-2']],
  ['SubstationPlayerConnect',['4-2','1-42']],
  ['SubstationPlayerMigrate',['4-1',['1-42']]],
  ['SubstationPlayerDisconnect',['1-42']],
  ['SubstationDelete',['4-2','4-1']],
  ['AllocationCreate',['1-42','1-42',1,500]],
  ['AllocationTransfer',['6-10','1-43']],
  ['AllocationDelete',['6-10']],
  ['ProviderCreate',['4-1',coin('ualpha',2),0,'0','0',1000,10000,1,1000,{rateCapacity:1000}]],
  ['ProviderUpdateCapacityMinimum',['10-5',2000]],
  ['ProviderUpdateCapacityMaximum',['10-5',9000]],
  ['ProviderUpdateDurationMinimum',['10-5',5]],
  ['ProviderUpdateDurationMaximum',['10-5',900]],
  ['AgreementOpen',['10-5',100,2000]],
  ['AgreementDurationIncrease',['11-11',50]],
  ['AgreementClose',['11-11']],
  ['ProviderWithdrawBalance',['10-5',SPARE]],
  ['ProviderUpdateAccessPolicy',['10-5',1]],
  ['StructGeneratorInfuse',['5-124','1000000ualpha']],
  ['StructDeactivateBatch',[['5-122','5-123']],true,0],
  ['StructTrash',['5-123',8],true,8],
  ['PermissionGrantOnAddress',[SPARE,PERMISSIONS.PLAY]],
  ['PermissionSetOnAddress',[SPARE,PERMISSIONS.PLAY|PERMISSIONS.UPDATE]],
  ['PermissionRevokeOnAddress',[SPARE,PERMISSIONS.UPDATE]],
  ['PlayerUpdatePrimaryAddress',[SPARE]],
];
const pinned={market:marketMessages,management:managementMessages};
const scenarios=()=>[
  ...cases.map(args=>[null,...args]),
  ...Object.entries({market:market(),management:management()})
    .flatMap(([story,steps])=>steps.map(([name,args,action=false,charge=null])=>[story,name,args,action,charge])),
].map(([story,...scenario])=>({story,scenario}));
const typeOf=name=>prefix+(name==='FleetDepotImport'?'FleetDepotBuy':name);
let actor, registry, offline;
function fixture(height='4796000') {
  globalThis.localStorage=memoryStorage();globalThis.window=new EventTarget();
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(name,options,read)=>read({name})}}});
  const control={height,owner:'1-1',mask:String(PERMISSIONS.ALL),signed:0,simulated:0,sends:0,gas:1000n,ready:true};
  const meta=()=>{
    const protocol=CHAIN.PROTOCOL;
    return {chain_id:CHAIN.ID,height:control.height,indexed_height:control.height,observed_tip:control.height,
      activation_height:CHAIN.UPGRADE_HEIGHT,api_contract:CHAIN.API_CONTRACT,cache_epoch:`${CHAIN.API_CONTRACT}:${protocol}`,
      protocol,observed_protocol:protocol,data_ready:control.ready,transaction_ready:control.ready,
      required_models:[],models:{},inventory_authority:'current-claims-v1'};
  };
  const encode=(type,value)=>type.encode(type.fromPartial(value)).finish();
  const request=async(service,method,bytes)=>{
    if(control.unavailable===method)throw new Error('Native query unavailable');
    if(service==='cosmos.auth.v1beta1.Query' && method==='Account')return encode(QueryAccountResponse,{account:{typeUrl:'/cosmos.auth.v1beta1.BaseAccount',
      value:encode(BaseAccount,{address:actor.address,accountNumber:1n,sequence:2n})}});
    if(service==='structs.structs.Query' && method==='Address') {
      assert.equal(Structs.QueryGetAddressRequest.decode(bytes).address,actor.address);
      return encode(Structs.QueryAddressResponse,{address:control.address??actor.address,playerId:control.owner,permissions:control.mask});
    }
    if(service==='cosmos.tx.v1beta1.Service' && method==='Simulate'){
      control.simulated++;control.bytes=SimulateRequest.decode(bytes).txBytes;
      if(control.reject)throw new Error(control.reject);
      return encode(SimulateResponse,{gasInfo:{gasUsed:control.gas}});
    }
    throw new Error(`Unexpected query ${service}/${method}`);
  };
  const player={id:'1-1',confirmedLastActionLoaded:true,confirmedLastActionBlockHeight:Number(height)-10,
    lastActionBlockHeight:0,setOptimisticLastActionBlockHeight(h){this.lastActionBlockHeight=h;}};
  const manager=Object.create(SigningClientManager.prototype);
  Object.assign(manager,{registry,connectionEpoch:1,gameState:{keyPlayers:{player},currentBlockHeight:Number(height),signingAccount:actor,
    guildAPI:{getBlockSnapshot:async()=>({meta:meta()})}}});
  manager.gameState.signingClient={sign:async(...args)=>{control.signed++;return offline.sign(...args);}};
  manager.chainQuery={closed:false,status:async()=>({chainId:CHAIN.ID,height:control.height}),readSnapshot:async(read,options={})=>{
    const h=options.height??control.height;
    if(options.height)assert.equal(h,height,'Simulation must use the authority/account height');
    return {chainId:CHAIN.ID,height:h,observedHeight:control.height,data:await read({chainId:CHAIN.ID,height:h,request})};
  },cometClient:{broadcastTxSync:async()=>{control.sends++;throw new Error('Reply lost after send');}}};
  const submission=new SigningSubmission(manager);
  const makeQueue=()=>new SigningQueueManager(manager.gameState,{registry,wsUrl:'ws://fixture',submission});
  manager.queue=makeQueue();
  return {manager,control,submission,makeQueue};
}
async function build(f,scenario) {
  const original=f.manager.queue.whenSettled;
  f.manager.queue.whenSettled=async id=>f.manager.queue.getTransaction(id);
  try {return await f.manager['queueMsg'+scenario[0]](...scenario[1]);}
  finally {f.manager.queue.whenSettled=original;}
}
async function builders() {
  const all=scenarios(),sent={market:[],management:[]};
  assert.deepEqual([...new Set(all.map(({scenario})=>typeOf(scenario[0])))].sort(),Object.keys(GAMEPLAY_PERMISSIONS).sort());
  const height='4796000';
  for(const {story,scenario} of all){
    const f=fixture(height),tx=await build(f,scenario);
    assert.equal(tx.intent.kind,'gameplay');assert.equal(tx.intent.typeUrl,typeOf(scenario[0]));
    assert.equal(tx.isAction,scenario[2]);assert.equal(tx.chargeCost,scenario[3]);
    if(tx.chargeCost>0)assert.equal(f.manager.gameState.keyPlayers.player.lastActionBlockHeight,Number(height));
    const restored=SigningTransaction.fromJSON(JSON.parse(JSON.stringify(tx)));
    assert.deepEqual(restored.intent,tx.intent);
    const result=await f.submission.prepare(restored),raw=TxRaw.decode(submissionBytes(result)),body=TxBody.decode(raw.bodyBytes);
    assert.equal(body.messages.length,1);assert.equal(body.messages[0].typeUrl,tx.intent.typeUrl);
    assert.equal(body.timeoutHeight,4796060n);
    assert.equal(AuthInfo.decode(raw.authInfoBytes).fee.gasLimit,BigInt(STRUCTS_FREE_GAS));
    assert.equal(result.gameplay.ownerId,'1-1');assert.equal(result.transfer,undefined);
    assert.equal(f.control.signed,1);assert.equal(f.control.simulated,1);assert.equal(f.control.sends,0);
    assert.deepEqual(submissionBytes(result),f.control.bytes);
    const decoded=registry.decode(body.messages[0]);assert.equal(decoded.creator,actor.address);
    if(story)sent[story].push({name:scenario[0],type_url:tx.intent.typeUrl,value:Buffer.from(body.messages[0].value).toString('base64')});
    if(scenario[0]==='StructBuildInitiate'){
      assert.equal(decoded.structTypeId,max);assert.equal(decoded.slot,max);
      if(process.env.STRUCTS_GAMEPLAY_FIXTURE)fs.writeFileSync(process.env.STRUCTS_GAMEPLAY_FIXTURE,JSON.stringify({
        release:'0cc3a0b9ec0974dcfd668ab862f9ab562ec0575d',signed_tx:result.bytes,account_number:result.accountNumber,
        timeout_height:result.timeoutHeight,messages:[{type_url:tx.intent.typeUrl,expected:registry.lookupType(tx.intent.typeUrl).toJSON(decoded)}],
      },null,2)+'\n');
    }
  }
  // After a deliberate change, write new files here and rerun verify-market-release.cjs on them.
  for(const [story,messages] of Object.entries(sent)){
    if(process.env.STRUCTS_MESSAGES_DIR)fs.writeFileSync(path.join(process.env.STRUCTS_MESSAGES_DIR,`${story}-messages.json`),JSON.stringify(messages,null,2)+'\n');
    else assert.deepEqual(messages,pinned[story],story);
  }
  console.log(`All ${all.length} builder cases preserve lanes/charge, exact payloads, a bounded timeout and signed simulation.`);
}
async function refusals() {
  for(const {scenario} of scenarios().filter(({scenario:[name]})=>GAMEPLAY_PERMISSIONS[typeOf(name)]!==null)){
    const f=fixture(),tx=await build(f,scenario);f.control.mask=String(PERMISSIONS.ALL^GAMEPLAY_PERMISSIONS[tx.intent.typeUrl]);
    await assert.rejects(()=>f.submission.prepare(tx),/gameplay permission/);assert.equal(f.control.signed,0);
  }
  for(const patch of [{owner:''},{owner:'1-9'},{address:'changed'}]){
    const f=fixture(),tx=await build(f,cases[0]);Object.assign(f.control,patch);
    await assert.rejects(()=>f.submission.prepare(tx),/authority changed/);assert.equal(f.control.signed,0);
  }
  for(const method of ['Account','Address','Simulate']){
    const f=fixture(),tx=await build(f,cases[0]);f.control.unavailable=method;
    await assert.rejects(()=>f.submission.prepare(tx),/unavailable/);assert.equal(f.control.sends,0);
  }
  for(const failure of ['stale proof anchor','destroyed struct','insufficient charge','target permission denied']){
    const f=fixture(),tx=await build(f,cases[7]);f.control.reject=failure;
    await assert.rejects(()=>f.submission.prepare(tx),new RegExp(failure));assert.equal(f.control.simulated,1);assert.equal(f.control.sends,0);
  }
  const unready=fixture(),tx=await build(unready,cases[0]);unready.control.ready=false;
  await assert.rejects(()=>unready.submission.prepare(tx),SigningDeferredError);assert.equal(unready.control.signed,0);
  const gas=fixture(),gasTx=await build(gas,cases[0]);gas.control.gas=BigInt(STRUCTS_FREE_GAS)+1n;
  await assert.rejects(()=>gas.submission.prepare(gasTx),/gas limit/);
  const late=fixture(),lateTx=await build(late,cases[0]);
  late.manager.gameState.signingClient.sign=async(...args)=>{
    late.control.signed++;const raw=await offline.sign(...args);late.control.height='4796060';return raw;
  };
  await assert.rejects(()=>late.submission.prepare(lateTx),/expired during preparation/,'No later block can include it');
  assert.equal(late.control.sends,0);
  const switched=fixture(),switchedTx=await build(switched,cases[0]);
  switched.manager.gameState.signingClient.sign=async(...args)=>{
    const raw=await offline.sign(...args);switched.manager.gameState.signingAccount={address:'other'};return raw;
  };
  await assert.rejects(()=>switched.submission.prepare(switchedTx),/Signing connection changed/);
  assert.equal(switched.control.simulated,0);assert.equal(switched.control.sends,0);
  const dynamic=fixture(),nameTx=await build(dynamic,cases[3]);dynamic.control.mask='0';dynamic.control.reject='native UGC permission denied';
  await assert.rejects(()=>dynamic.submission.prepare(nameTx),/UGC permission/);assert.equal(dynamic.control.simulated,1);
  assert.throws(()=>gameplayIntent({...tx.intent,typeUrl:'/structs.structs.MsgUpdateParams'}),/Invalid gameplay/);
  assert.throws(()=>gameplayIntent({...tx.intent,payload:{...tx.intent.payload,creator:actor.address}}),/signer/);
  assert.throws(()=>gameplayIntent({...tx.intent,payload:{...tx.intent.payload,ownerId:'1-9'}}),/Unknown field/);
  const attack=fixture(),targets=['5-2'],attackTx=await build(attack,['StructAttack',['5-1',targets,'primary',0],true,0]);
  targets.push('5-9');assert.deepEqual(attackTx.intent.payload.targetStructId,['5-2']);
  assert.throws(()=>attackTx.intent.payload.targetStructId.push('5-9'));
  console.log('Authority/permission, unready index, failed native reads/simulation, gas ceiling and immutable selection refusals passed.');
}
async function queueRecovery() {
  const f=fixture(),first=await build(f,cases[4]),second=await build(f,cases[11]);
  const player=f.manager.gameState.keyPlayers.player;
  player.confirmedLastActionBlockHeight=f.manager.gameState.currentBlockHeight;
  await f.manager.queue.transactOnBlock();assert.equal(f.control.signed,0,'Action lane retains its charge gate');
  player.confirmedLastActionBlockHeight-=10;
  await f.manager.queue.transactOnBlock();
  assert.equal(first.status,TX_STATUS.UNKNOWN);assert.equal(second.status,TX_STATUS.QUEUED);assert.equal(f.control.sends,1);
  const journal=new TransactionJournal(actor.address).read();assert.equal(journal[0].phase,'unknown');
  const restored=f.makeQueue();restored.loadPersistedState();
  await restored.transactOnBlock();await restored.transactOnBlock();
  assert.equal(f.control.signed,1);assert.equal(f.control.sends,1);assert.equal(restored.getTransaction(first.id).status,TX_STATUS.UNKNOWN);
  assert.throws(()=>restored.enqueueGameplayImmediate(prefix+'StructBuildCancel',{structId:'5-1'}),/existing submission/);
  const blocked=fixture(),id=blocked.manager.queue.enqueueImmediate(prefix+'StructActivate',{structId:'5-1'});
  const behind=blocked.manager.queue.enqueueImmediate(prefix+'StructActivate',{structId:'5-2'});
  await blocked.manager.queue.transactOnBlock();assert.equal(blocked.manager.queue.getTransaction(id).status,TX_STATUS.DROPPED);
  assert.equal(blocked.control.signed,0,'An old generic payload is not silently promoted to reviewed intent');
  blocked.manager.gameState.currentBlockHeight++;await blocked.manager.queue.transactOnBlock();
  assert.equal(blocked.manager.queue.getTransaction(behind).status,TX_STATUS.DROPPED,'The refusal does not hold the lane');
  const prepared=fixture(),preparedTx=await build(prepared,cases[7]);
  preparedTx.submission=await prepared.submission.prepare(preparedTx);preparedTx.status=TX_STATUS.PREPARING;
  new TransactionJournal(actor.address).write(preparedTx,'prepared');
  prepared.control.mask='0';const reload=prepared.makeQueue();reload.loadPersistedState();
  await reload.transactOnBlock();assert.equal(reload.getTransaction(preparedTx.id).status,TX_STATUS.DROPPED);
  assert.equal(prepared.control.signed,1);assert.equal(prepared.control.sends,0,'Unsent recovered proof must recheck current authority');
  // The node can be ahead of the last block announced to the page. Its rules are
  // the ones that refused the proof, so only newer ones are a reason to retry.
  for(const [announced,refusal] of [[4796000,{reject:'stale proof anchor'}],[4796000,{mask:'0'}],[4796005,{reject:'stale proof anchor'}]]){
    const ahead=fixture('4796001');ahead.manager.gameState.currentBlockHeight=announced;Object.assign(ahead.control,refusal);
    const proof=await build(ahead,cases[7]);await ahead.manager.queue.transactOnBlock();
    assert.equal(proof.status,TX_STATUS.DROPPED);assert.equal(proof.submission,null);
    const saved=ahead.makeQueue();saved.loadPersistedState();
    assert.equal(workAttemptHeight(saved.getTransaction(proof.id)),BigInt(Math.max(announced,4796001)));
  }
  console.log('Real queue preserves action charge/order, uncertain bytes across reload and the final unreviewed legacy-payload refusal.');
}
/** Someone joining a guild by proxy signs their consent with their own key. */
async function signRecruit() {
  const {privkey,pubkey}=await Secp256k1.makeKeypair(new Uint8Array(32).fill(9)),publicKey=Secp256k1.compressPubkey(pubkey);
  const joining=address(ripemd160(digest(publicKey)));
  const signature=await Secp256k1.createSignature(digest(`GUILD0-80ADDRESS${joining}NONCE0`),privkey);
  return {address:joining,publicKey:Buffer.from(publicKey).toString('hex'),
    signature:Buffer.from(signature.toFixedLength().slice(0,64)).toString('hex')};
}
async function main() {
  const wallet=await DirectSecp256k1HdWallet.fromMnemonic(TEST_MNEMONIC,{prefix:'structs'});
  [actor]=await wallet.getAccounts();registry=new Registry([...defaultRegistryTypes,...msgTypes]);
  offline=await SigningStargateClient.offline(wallet,{registry});
  recruit=await signRecruit();
  await builders();await refusals();await queueRecovery();
}
main().then(()=>{process.exitCode=0;},error=>{console.error(error);process.exitCode=1;});
