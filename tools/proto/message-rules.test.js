import assert from 'node:assert/strict';
import {normalizeMessagePayload} from '../../src/js/util/MessagePayload';
import {validateMessage} from '../../src/js/util/MessageRules';

const PROOF='00000001838c8025d2418c320b638e1acf500cc76034b6052277bf02d635823b';
const VOUCHER=`ibc/${'A'.repeat(64)}`, coin=(denom,amount='1')=>({denom,amount});
const DEPOT={depotId:'12-1',typeId:'9'};
const FLEET={...DEPOT,denom:'uguild.0-1',maximumTotal:'110',deliveryMode:'fleet',operatingAmbit:3,slot:'0',quantity:'1'};
const IMPORT={...DEPOT,denom:'uguild.0-1',maximumTotal:'110',deliveryMode:'depot',recipientDepotId:'12-2',quantity:'2'};
const SALE={depotId:'12-1',structId:'5-123',denom:'uguild.0-1',minimumTotal:'90',referenceHeight:'100',proof:PROOF,nonce:'155425483'};
const IBC={ownerId:'1-1',sourceChannel:'channel-0',receiver:'remote',amount:coin(VOUCHER),timeoutTimestamp:'1'};
const PROVIDER={capacityMinimum:'1000',capacityMaximum:'10000',rateCapacity:'1000'};
// Each message: a payload the chain accepts, then changes it can never accept.
const RULES=[
  ['FleetDepotUpdateListing',DEPOT,[{depotId:'0-1'},{typeId:'1'},{typeId:'14'}]],
  ['FleetDepotSabotage',DEPOT,[{depotId:'12-01'},{typeId:'0'}]],
  ['SubstationFleetDepotConnect',{depotId:'12-1',substationId:'4-1'},[{substationId:'5-1'},{depotId:''}]],
  ['SubstationFleetDepotDisconnect',{depotId:'12-1',substationId:'4-1'},[{substationId:''}]],
  ['FleetDepotBuy',FLEET,[{denom:'uguild.0-2'},{denom:'ualpha'},{maximumTotal:'0'},{quantity:'2'},{operatingAmbit:0},{recipientDepotId:'12-2'},{deliveryMode:'mail'}]],
  ['FleetDepotBuy',IMPORT,[{recipientDepotId:'12-1'},{recipientDepotId:''},{quantity:'0'},{slot:'1'},{operatingAmbit:3}]],
  ['FleetDepotSell',SALE,[{denom:'ualpha'},{minimumTotal:'0'},{referenceHeight:'0'},{proof:PROOF.toUpperCase()},{proof:'00'},{structId:'9-1'}]],
  ['VaultSend',{ownerId:'0-1',recipientOwnerId:'12-1',amount:[coin('uguild.0-1')]},[{ownerId:'1-1'},{ownerId:'0-2'},{recipientOwnerId:'5-1'}]],
  ['VaultSend',{ownerId:'12-1',recipientOwnerId:'0-1',amount:[coin('uguild.0-1')]},[{recipientOwnerId:'12-2'}]],
  ['VaultSend',{ownerId:'1-1',recipientOwnerId:'1-2',amount:[coin('ualpha')]},[{ownerId:'structs1'}]],
  ['VaultIBCTransfer',IBC,[{amount:coin('ualpha')},{amount:coin('uguild.0-1')},{amount:coin(VOUCHER,'0')},{amount:coin(VOUCHER,String(2n**256n-1n))},
    {ownerId:'12-1'},{sourceChannel:'07-tendermint-0'},{receiver:' '},{timeoutTimestamp:'0'},{timeoutRevision:'1'}]],
  ['VaultIBCTransfer',{...IBC,timeoutTimestamp:'0',timeoutHeight:'9',timeoutRevision:'2'},[{timeoutHeight:'0'}]],
  ['GuildUpdateRankPurchase',{guildId:'0-1',minimumRank:'1',joinByRankPurchaseEnabled:true},[{minimumRank:'0'},{guildId:'1-1'}]],
  ['GuildUpdateRankPurchase',{guildId:'0-1',minimumRank:'0',joinByRankPurchaseEnabled:false},[]],
  ['GuildRankPurchase',{guildId:'0-1',targetRank:'1'},[{targetRank:'0'}]],
  ['GuildMembershipJoinByRankPurchase',{guildId:'0-1',targetRank:'1',expectedGuildId:'0-2'},[{targetRank:'0'},{expectedGuildId:'1-2'}]],
  ['GuildMembershipJoinByRankPurchase',{guildId:'0-1',targetRank:'1',expectedGuildId:''},[]],
  ['SubstationUpdateConnectionCapacityMaximum',{substationId:'4-1',connectionCapacityMaximum:'0'},[{substationId:'0-1'}]],
  ['ProviderRecoverBalance',{providerId:'10-1'},[{providerId:'11-1'}]],
  ['ProviderDelete',{providerId:'10-1',batchSize:32},[{batchSize:33}]],
  ['ProviderCreate',PROVIDER,[{rateCapacity:'10001'},{capacityMinimum:'9001',capacityMaximum:'9999'}]],
  ['ProviderCreate',{...PROVIDER,rateCapacity:'0'},[]],
  ['AddressRevoke',{address:'structs1',priorityDenoms:['ualpha',VOUCHER]},[{priorityDenoms:['ualpha','ualpha']},{priorityDenoms:['1']},
    {priorityDenoms:Array.from({length:101},(_,i)=>`denom${i}`)}]],
  ['PlayerSend',{fromOwnerId:'0-1'},[{fromOwnerId:'12-1'}]],
  ['PermissionGrantOnObject',{objectId:'12-1',permissions:'1042'},[{permissions:'1'},{objectId:'5-1'}]],
  ['PermissionRevokeOnObject',{objectId:'4-1',permissions:'1'},[{objectId:'5-1'}]],
  ['PermissionSetOnObject',{objectId:'12-1',permissions:'0'},[{permissions:'4'}]],
  ['PermissionGuildRankSet',{objectId:'12-1',guildId:'0-1',permission:'16'},[{guildId:'0-2'},{permission:'2'},{permission:'1040'}]],
  ['PermissionGuildRankRevoke',{objectId:'4-1',guildId:'0-2',permission:'2'},[{objectId:'5-1'}]],
  ['PlanetUpdateName',{planetId:'2-1',name:'Home'},[{planetId:'1-1'}]],
  ['PlayerUpdatePfp',{playerId:'1-1',pfp:''},[{playerId:''}]],
  ['PlayerUpdatePfpClientRenderAttributes',{playerId:'1-1'},[{playerId:'0-1'}]],
  ['PlayerUpdateGuildRank',{playerId:'1-1',guildRank:'1',guildId:''},[{guildRank:'0'},{playerId:''},{guildId:'1-1'}]],
  ['PermissionGrantOnAddress',{address:'structs1',permissions:'1'},[{permissions:'0'},{permissions:'33554432'}]],
  ['PermissionRevokeOnAddress',{address:'structs1',permissions:'33554431'},[{permissions:'33554432'}]],
  ['PermissionSetOnAddress',{address:'structs1',permissions:'0'},[{permissions:'33554432'}]],
  ['StructDeactivateBatch',{structId:['5-1','5-2']},[{structId:[]},{structId:['5-1','5-1']},{structId:['9-1']},
    {structId:Array.from({length:66},(_,i)=>`5-${i+1}`)}]],
  ['StructTrash',{structId:'5-1'},[{structId:'9-1'}]],
  ['StructGeneratorInfuse',{structId:'5-1',infuseAmount:'3alpha'},[{infuseAmount:'0ualpha'},{infuseAmount:'3'},{infuseAmount:'3uguild.0-1'},
    {infuseAmount:'3ualpha,4uguild.0-1'},{structId:'3-1'}]],
  ['GuildCreate',{reactorId:'3-1',endpoint:'',entrySubstationId:''},[{proof:'0'},{nonce:'1'},{founderPlayerId:'1-1'},{address:'structs1'},
    {reactorId:''},{entrySubstationId:'0-1'}]],
  ['GuildUpdateName',{guildId:'0-1',name:'Guild'},[{guildId:''}]],
  ['GuildUpdatePfp',{guildId:'0-1'},[{guildId:'4-1'}]],
  ['GuildUpdateEndpoint',{guildId:'0-1'},[{guildId:'4-1'}]],
  ['GuildUpdateEntrySubstationId',{guildId:'0-1',entrySubstationId:'4-1'},[{entrySubstationId:'0-1'}]],
  ['GuildUpdateJoinInfusionMinimum',{guildId:'0-1',joinInfusionMinimum:'0'},[{guildId:'4-1'}]],
  ['GuildUpdateJoinInfusionMinimumBypassByInvite',{guildId:'0-1',guildJoinBypassLevel:2},[{guildJoinBypassLevel:3}]],
  ['GuildUpdateJoinInfusionMinimumBypassByRequest',{guildId:'0-1',guildJoinBypassLevel:0},[{guildJoinBypassLevel:-1}]],
  ['GuildUpdateOwnerId',{guildId:'0-1',owner:'1-1'},[{owner:'0-1'},{owner:''}]],
  ['GuildUpdatePrimaryReactor',{guildId:'0-1',reactorId:'3-1'},[{reactorId:'4-1'}]],
  ['GuildUpdateBankConvertInFee',{guildId:'0-1',bankConvertInFee:'0'},[{bankConvertInFee:'1'},{bankConvertInFee:'-0.1'}]],
  ['GuildUpdateBankConvertOutFee',{guildId:'0-1',bankConvertOutFee:'0.999999999999999999'},[{bankConvertOutFee:'1.5'}]],
  ['GuildUpdateEntryRank',{newEntryRank:'1',guildId:''},[{newEntryRank:'0'},{guildId:'1-1'}]],
  ['GuildBankMint',{amountAlpha:'1',amountToken:'1',guildId:''},[{amountAlpha:'0'},{amountToken:'0'},{guildId:'1-1'}]],
  ['GuildBankRedeem',{amountToken:coin('uguild.0-1'),minAmountAlpha:'1'},[{amountToken:coin('ualpha')},{amountToken:coin('uguild.0-1','0')},{minAmountAlpha:'0'}]],
  ['GuildBankConvert',{guildId:'0-1',amountAlpha:'1',minAmountToken:'1'},[{amountAlpha:'0'},{minAmountToken:'0'},{guildId:''}]],
  ['GuildBankConvertToken',{amountToken:coin('uguild.0-1'),guildId:'0-2',minAmountToken:'1'},[{guildId:'0-1'},{amountToken:coin('uguild.1-1')},{minAmountToken:'0'}]],
  ['GuildBankConfiscateAndBurn',{address:'structs1',amountToken:'1',guildId:'0-1'},[{amountToken:'0'}]],
  ['GuildMembershipInvite',{guildId:'',playerId:'1-1',substationId:''},[{playerId:''},{substationId:'5-1'}]],
  ['GuildMembershipInviteApprove',{guildId:'0-1',playerId:'',substationId:''},[{guildId:'4-1'}]],
  ['GuildMembershipInviteDeny',{guildId:'0-1',playerId:''},[{playerId:'0-1'}]],
  ['GuildMembershipInviteRevoke',{guildId:'0-1',playerId:'1-1'},[{playerId:'0-1'}]],
  ['GuildMembershipJoin',{guildId:'0-1',playerId:'',substationId:'',infusionId:['3-1-a','3-1-b']},[{infusionId:['3-1-a','3-1-a']}]],
  ['GuildMembershipJoinProxy',{address:'structs1',substationId:'',proofPubKey:'02'.repeat(33),proofSignature:'0a'.repeat(64)},
    [{proofPubKey:'02'.repeat(32)},{proofSignature:'0a'.repeat(63)},{proofSignature:'0a'.repeat(66)},{substationId:'0-1'}]],
  ['GuildMembershipKick',{guildId:'',playerId:'1-1'},[{playerId:''}]],
  ['GuildMembershipRequest',{guildId:'0-1',playerId:'',substationId:''},[{guildId:'1-1'}]],
  ['GuildMembershipRequestApprove',{guildId:'0-1',playerId:'1-1',substationId:'4-1'},[{substationId:'0-1'}]],
  ['GuildMembershipRequestDeny',{guildId:'0-1',playerId:'1-1'},[{playerId:'0-1'}]],
  ['GuildMembershipRequestRevoke',{guildId:'0-1',playerId:''},[{playerId:'0-1'}]],
  ['AllocationCreate',{controller:'',sourceObjectId:'1-1',allocationType:2,power:'0'},[{allocationType:1},{allocationType:3},{controller:'4-1'}]],
  ['AllocationUpdate',{allocationId:'6-1',power:'1'},[{power:'0'},{allocationId:'4-1'}]],
  ['AllocationTransfer',{allocationId:'6-1',controller:'0-1'},[{controller:''},{controller:'4-1'}]],
  ['AllocationDelete',{allocationId:'6-1'},[{allocationId:''}]],
  ['SubstationCreate',{owner:'',allocationId:'6-1'},[{owner:'4-1'},{allocationId:''}]],
  ['SubstationUpdateName',{substationId:'4-1',name:'Relay'},[{substationId:''}]],
  ['SubstationUpdatePfp',{substationId:'4-1'},[{substationId:'0-1'}]],
  ['SubstationAllocationConnect',{allocationId:'6-1',destinationId:'4-1'},[{destinationId:''},{allocationId:'4-1'}]],
  ['SubstationAllocationDisconnect',{allocationId:'6-1'},[{allocationId:'4-1'}]],
  ['SubstationPlayerConnect',{substationId:'4-1',playerId:'1-1'},[{playerId:''},{substationId:''}]],
  ['SubstationPlayerDisconnect',{playerId:'1-1'},[{playerId:''}]],
  ['SubstationPlayerMigrate',{substationId:'4-1',playerId:['1-1','1-2']},[{playerId:['4-1']},{substationId:''}]],
  ['SubstationDelete',{substationId:'4-1',migrationSubstationId:''},[{migrationSubstationId:'0-1'},{substationId:''}]],
  ['ProviderUpdateAccessPolicy',{providerId:'10-1',accessPolicy:2},[{accessPolicy:3},{providerId:'11-1'}]],
  ['ProviderUpdateCapacityMinimum',{providerId:'10-1',newMinimumCapacity:'0'},[{providerId:''}]],
  ['ProviderUpdateCapacityMaximum',{providerId:'10-1',newMaximumCapacity:'0'},[{providerId:''}]],
  ['ProviderUpdateDurationMinimum',{providerId:'10-1',newMinimumDuration:'0'},[{providerId:''}]],
  ['ProviderUpdateDurationMaximum',{providerId:'10-1',newMaximumDuration:'0'},[{providerId:''}]],
  ['ProviderWithdrawBalance',{providerId:'10-1',destinationAddress:''},[{providerId:'0-1'}]],
  ['AgreementClose',{agreementId:'11-1'},[{agreementId:'10-1'}]],
  ['AgreementDurationIncrease',{agreementId:'11-1',durationIncrease:'1'},[{durationIncrease:'0'},{agreementId:''}]],
  ['ReactorInfuse',{amount:coin('ualpha')},[{amount:coin('ualpha','0')},{amount:coin('uguild.0-1')}]],
  ['ReactorDefuse',{amount:coin('ualpha')},[{amount:coin('alpha')}]],
  ['ReactorBeginMigration',{amount:coin('ualpha')},[{amount:coin('ualpha','-1')}]],
  ['ReactorCancelDefusion',{amount:coin('ualpha'),creationHeight:'1'},[{creationHeight:'0'},{creationHeight:'-1'}]],
];
function rules() {
  let refused=0;
  for (const [name,valid,changes] of RULES) {
    const typeUrl=`/structs.structs.Msg${name}`, check=payload=>validateMessage(typeUrl,normalizeMessagePayload(typeUrl,payload));
    check(valid);
    for (const change of changes) {
      assert.throws(()=>check({...valid,...change}),undefined,`${name} ${JSON.stringify(change)}`);
      refused++;
    }
  }
  console.log(`${RULES.length} valid message shapes pass and ${refused} the chain can never accept are refused before queueing.`);
}

/** Go reads a leading zero as octal, so "010" would move 8. */
function coins() {
  for (const amount of ['010','00','0x10','0b1','0o7','1_000','+1','-1','1.0','1e3',' 1','','9'.repeat(79),1,null]) {
    for (const [typeUrl,payload] of [
      ['/structs.structs.MsgPlayerSend',{amount:[{denom:'ualpha',amount}]}],
      ['/structs.structs.MsgVaultSend',{amount:[{denom:'ualpha',amount}]}],
      ['/structs.structs.MsgVaultIBCTransfer',{amount:{denom:VOUCHER,amount}}],
      ['/structs.structs.MsgProviderCreate',{rate:{denom:'ualpha',amount}}],
      ['/structs.structs.MsgReactorInfuse',{amount:{denom:'ualpha',amount}}],
    ]) assert.throws(()=>normalizeMessagePayload(typeUrl,payload),undefined,`${typeUrl} ${amount}`);
  }
  for (const amount of ['0','10','9007199254740993','9'.repeat(78)]) {
    assert.equal(normalizeMessagePayload('/structs.structs.MsgPlayerSend',{amount:[{denom:'ualpha',amount}]}).amount[0].amount,amount);
  }
}

rules();
coins();
process.exitCode=0;
