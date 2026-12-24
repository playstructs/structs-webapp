import {PERMISSIONS} from "../constants/Permissions";
import {normalizeMessagePayload} from "./MessagePayload";
import {validateMessage} from "./MessageRules";
import {isObjectId} from "./ExactInteger";

// Reviewed against v0.24.0's handlers and ante maps. Adding a builder here requires
// reviewing its semantics; the presence of a generated codec is not sufficient.
// Null means the handler picks the permission, and the signed simulation runs it.
export const GAMEPLAY_PERMISSIONS = Object.freeze({
  '/structs.structs.MsgFleetMove': PERMISSIONS.PLAY,
  '/structs.structs.MsgPlanetExplore': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructActivate': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructAttack': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructBuildCancel': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructBuildInitiate': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructDeactivate': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructDefenseClear': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructDefenseSet': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructMove': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructStealthActivate': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructStealthDeactivate': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructBuildComplete': PERMISSIONS.HASH_BUILD,
  '/structs.structs.MsgStructOreMinerComplete': PERMISSIONS.HASH_MINE,
  '/structs.structs.MsgStructOreRefineryComplete': PERMISSIONS.HASH_REFINE,
  '/structs.structs.MsgPlanetRaidComplete': PERMISSIONS.HASH_RAID,
  // Own-player editing and guild moderation have different permission paths.
  // The native handler, exercised by signed simulation, chooses the required bit.
  '/structs.structs.MsgPlayerUpdateName': null,

  '/structs.structs.MsgFleetDepotUpdateListing': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgFleetDepotBuy': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgFleetDepotSell': PERMISSIONS.PLAY | PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgFleetDepotSabotage': PERMISSIONS.PLAY,
  '/structs.structs.MsgSubstationFleetDepotConnect': PERMISSIONS.SUBSTATION_CONNECTION,
  // Either the depot's managers or the substation's administrators may disconnect.
  '/structs.structs.MsgSubstationFleetDepotDisconnect': null,
  '/structs.structs.MsgSubstationUpdateConnectionCapacityMaximum': PERMISSIONS.UPDATE,

  '/structs.structs.MsgPlayerSend': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgVaultSend': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgVaultIBCTransfer': PERMISSIONS.TOKEN_TRANSFER,

  '/structs.structs.MsgGuildUpdateRankPurchase': PERMISSIONS.ADMIN,
  '/structs.structs.MsgGuildRankPurchase': PERMISSIONS.TOKEN_TRANSFER | PERMISSIONS.GUILD_MEMBERSHIP,
  '/structs.structs.MsgGuildMembershipJoinByRankPurchase': PERMISSIONS.TOKEN_TRANSFER | PERMISSIONS.GUILD_MEMBERSHIP,

  '/structs.structs.MsgProviderCreate': PERMISSIONS.SOURCE_ALLOCATION,
  '/structs.structs.MsgProviderDelete': PERMISSIONS.DELETE,
  '/structs.structs.MsgProviderRecoverBalance': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgAgreementOpen': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgAgreementCapacityIncrease': PERMISSIONS.UPDATE,
  '/structs.structs.MsgAgreementCapacityDecrease': PERMISSIONS.UPDATE,

  '/structs.structs.MsgAddressRevoke': PERMISSIONS.DELETE,
  '/structs.structs.MsgPermissionGrantOnObject': PERMISSIONS.ADMIN,
  '/structs.structs.MsgPermissionRevokeOnObject': PERMISSIONS.ADMIN,
  '/structs.structs.MsgPermissionSetOnObject': PERMISSIONS.ADMIN,
  '/structs.structs.MsgPermissionGuildRankSet': PERMISSIONS.ADMIN,
  '/structs.structs.MsgPermissionGuildRankRevoke': PERMISSIONS.ADMIN,
  // The signer may hand another key only what it holds itself.
  '/structs.structs.MsgPermissionGrantOnAddress': null,
  '/structs.structs.MsgPermissionRevokeOnAddress': null,
  '/structs.structs.MsgPermissionSetOnAddress': null,

  '/structs.structs.MsgPlayerUpdatePfp': null,
  '/structs.structs.MsgPlayerUpdatePfpClientRenderAttributes': null,
  '/structs.structs.MsgPlayerUpdatePrimaryAddress': PERMISSIONS.ALL,
  '/structs.structs.MsgPlayerUpdateGuildRank': PERMISSIONS.ADMIN,
  '/structs.structs.MsgPlanetUpdateName': null,

  '/structs.structs.MsgStructDeactivateBatch': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructTrash': PERMISSIONS.PLAY,
  '/structs.structs.MsgStructGeneratorInfuse': PERMISSIONS.TOKEN_INFUSE,

  '/structs.structs.MsgGuildCreate': PERMISSIONS.PLAY | PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgGuildUpdateName': null,
  '/structs.structs.MsgGuildUpdatePfp': null,
  '/structs.structs.MsgGuildUpdateEndpoint': PERMISSIONS.GUILD_ENDPOINT_UPDATE,
  '/structs.structs.MsgGuildUpdateEntrySubstationId': PERMISSIONS.GUILD_SUBSTATION_UPDATE,
  '/structs.structs.MsgGuildUpdateJoinInfusionMinimum': PERMISSIONS.GUILD_JOIN_CONSTRAINTS_UPDATE,
  '/structs.structs.MsgGuildUpdateJoinInfusionMinimumBypassByInvite': PERMISSIONS.GUILD_JOIN_CONSTRAINTS_UPDATE,
  '/structs.structs.MsgGuildUpdateJoinInfusionMinimumBypassByRequest': PERMISSIONS.GUILD_JOIN_CONSTRAINTS_UPDATE,
  '/structs.structs.MsgGuildUpdateOwnerId': PERMISSIONS.ADMIN,
  '/structs.structs.MsgGuildUpdatePrimaryReactor': PERMISSIONS.ADMIN,
  '/structs.structs.MsgGuildUpdateBankConvertInFee': PERMISSIONS.ADMIN,
  '/structs.structs.MsgGuildUpdateBankConvertOutFee': PERMISSIONS.ADMIN,
  '/structs.structs.MsgGuildUpdateEntryRank': PERMISSIONS.ADMIN,

  '/structs.structs.MsgGuildBankMint': PERMISSIONS.GUILD_TOKEN_MINT | PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgGuildBankRedeem': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgGuildBankConvert': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgGuildBankConvertToken': PERMISSIONS.TOKEN_TRANSFER,
  '/structs.structs.MsgGuildBankConfiscateAndBurn': PERMISSIONS.GUILD_TOKEN_BURN,

  '/structs.structs.MsgGuildMembershipJoin': PERMISSIONS.GUILD_MEMBERSHIP,
  '/structs.structs.MsgGuildMembershipInviteApprove': PERMISSIONS.GUILD_MEMBERSHIP,
  '/structs.structs.MsgGuildMembershipInviteDeny': PERMISSIONS.GUILD_MEMBERSHIP,
  '/structs.structs.MsgGuildMembershipRequestRevoke': PERMISSIONS.GUILD_MEMBERSHIP,
  // The guild's own invite and request settings decide who may do these.
  '/structs.structs.MsgGuildMembershipInvite': null,
  '/structs.structs.MsgGuildMembershipInviteRevoke': null,
  '/structs.structs.MsgGuildMembershipRequest': null,
  '/structs.structs.MsgGuildMembershipRequestApprove': null,
  '/structs.structs.MsgGuildMembershipRequestDeny': null,
  '/structs.structs.MsgGuildMembershipJoinProxy': null,
  '/structs.structs.MsgGuildMembershipKick': null,

  '/structs.structs.MsgAllocationCreate': PERMISSIONS.SOURCE_ALLOCATION,
  '/structs.structs.MsgAllocationUpdate': PERMISSIONS.SOURCE_ALLOCATION,
  '/structs.structs.MsgAllocationTransfer': PERMISSIONS.ADMIN,
  // Either side of an allocation may be allowed to delete it.
  '/structs.structs.MsgAllocationDelete': null,

  '/structs.structs.MsgSubstationCreate': PERMISSIONS.ALLOCATION_CONNECTION,
  '/structs.structs.MsgSubstationAllocationConnect': PERMISSIONS.ALLOCATION_CONNECTION,
  '/structs.structs.MsgSubstationAllocationDisconnect': PERMISSIONS.ALLOCATION_CONNECTION,
  '/structs.structs.MsgSubstationPlayerConnect': PERMISSIONS.SUBSTATION_CONNECTION,
  '/structs.structs.MsgSubstationPlayerDisconnect': PERMISSIONS.SUBSTATION_CONNECTION,
  '/structs.structs.MsgSubstationPlayerMigrate': PERMISSIONS.SUBSTATION_CONNECTION,
  '/structs.structs.MsgSubstationDelete': PERMISSIONS.DELETE,
  '/structs.structs.MsgSubstationUpdateName': null,
  '/structs.structs.MsgSubstationUpdatePfp': null,

  '/structs.structs.MsgProviderUpdateAccessPolicy': PERMISSIONS.UPDATE,
  '/structs.structs.MsgProviderUpdateCapacityMinimum': PERMISSIONS.UPDATE,
  '/structs.structs.MsgProviderUpdateCapacityMaximum': PERMISSIONS.UPDATE,
  '/structs.structs.MsgProviderUpdateDurationMinimum': PERMISSIONS.UPDATE,
  '/structs.structs.MsgProviderUpdateDurationMaximum': PERMISSIONS.UPDATE,
  '/structs.structs.MsgProviderWithdrawBalance': PERMISSIONS.PROVIDER_WITHDRAW,
  '/structs.structs.MsgAgreementClose': PERMISSIONS.UPDATE,
  '/structs.structs.MsgAgreementDurationIncrease': PERMISSIONS.UPDATE | PERMISSIONS.TOKEN_TRANSFER,

  '/structs.structs.MsgReactorInfuse': PERMISSIONS.TOKEN_INFUSE,
  '/structs.structs.MsgReactorCancelDefusion': PERMISSIONS.TOKEN_INFUSE,
  '/structs.structs.MsgReactorDefuse': PERMISSIONS.TOKEN_DEFUSE,
  '/structs.structs.MsgReactorBeginMigration': PERMISSIONS.TOKEN_MIGRATE,
  // Anyone may ask; the chain decides whether the reactor is due.
  '/structs.structs.MsgReactorRestart': null,
});

/** Immutable selection of an actor and message; no asset source is inferred. */
export function gameplayIntent(value) {
  const fields=['kind','version','ownerId','typeUrl','payload'];
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length !== fields.length || Object.keys(value).some(key=>!fields.includes(key))
      || value.kind !== 'gameplay' || value.version !== 1
      || !isObjectId(value.ownerId,1) || !Object.hasOwn(GAMEPLAY_PERMISSIONS,value.typeUrl)) {
    throw new Error('Invalid gameplay intent');
  }
  const payload=normalizeMessagePayload(value.typeUrl,value.payload);
  if (Object.hasOwn(payload,'creator')) throw new Error('Gameplay signer is selected by the queue');
  validateMessage(value.typeUrl,payload);
  for (const item of Object.values(payload)) if (Array.isArray(item)) Object.freeze(item);
  return Object.freeze({...value,payload:Object.freeze(payload)});
}
