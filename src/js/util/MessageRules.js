import {AMBIT_ENUM} from "../constants/Ambits";
import {PERMISSIONS} from "../constants/Permissions";
import {isObjectId, uint64} from "./ExactInteger";

const GUILD = 0, PLAYER = 1, PLANET = 2, REACTOR = 3, SUBSTATION = 4, STRUCT = 5, ALLOCATION = 6;
const PROVIDER = 10, AGREEMENT = 11, FLEET_DEPOT = 12;
const ASSET_OWNERS = [GUILD, PLAYER];
const DELIVERY_AMBITS = [AMBIT_ENUM.WATER, AMBIT_ENUM.LAND, AMBIT_ENUM.AIR, AMBIT_ENUM.SPACE];
const DEPOT_RIGHTS = PERMISSIONS.ADMIN | PERMISSIONS.TOKEN_TRANSFER | PERMISSIONS.SUBSTATION_CONNECTION;
const MAX_PROVIDER_DELETE_BATCH = 32;
const MAX_PRIORITY_DENOMS = 100;
const MAX_DEACTIVATE_BATCH = 65;
const LEGACY_CHARTER_FIELDS = ['proof', 'nonce', 'founderPlayerId', 'address', 'proofPubKey', 'proofSignature'];

function must(condition, message) {
  if (!condition) throw new Error(message);
}

const id = (value, type, name) => must(isObjectId(value, type), `Invalid ${name}`);
const amount = value => uint64(value ?? '0');
const isPositiveAmount = value => /^[1-9][0-9]{0,77}$/.test(value ?? '');
const isDepot = value => typeof value === 'string' && value.startsWith(`${FLEET_DEPOT}-`);
const parentGuild = depotId => `${GUILD}-${depotId.slice(depotId.indexOf('-') + 1)}`;
const isAssetOwner = value => ASSET_OWNERS.some(type => isObjectId(value, type));
const distinct = values => new Set(values).size === values.length;
const isDenom = value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9/:._-]{2,127}$/.test(value);

function depot(payload) {
  id(payload.depotId, FLEET_DEPOT, 'Fleet Depot');
}

function shipType(payload) {
  const type = amount(payload.typeId);
  must(type >= 2n && type <= 13n, 'Fleet Depots trade ship types 2 to 13');
}

/** A depot trades only in its own guild's token. */
function trade(payload, limit) {
  must(payload.denom === `uguild.${parentGuild(payload.depotId)}`, "Trades use the depot guild's token");
  must(amount(limit) > 0n, 'A trade needs a price limit');
}

function station(payload) {
  depot(payload);
  id(payload.substationId, SUBSTATION, 'substation');
}

function objectPermission(payload) {
  must(!isObjectId(payload.objectId, STRUCT), 'Permissions cannot be granted on individual structs');
  must(!isDepot(payload.objectId) || (amount(payload.permissions) & ~BigInt(DEPOT_RIGHTS)) === 0n,
    'Permission does not apply to a Fleet Depot');
}

function rankPermission(payload) {
  must(!isObjectId(payload.objectId, STRUCT), 'Permissions cannot be granted on individual structs');
  if (!isDepot(payload.objectId)) return;
  must(payload.guildId === parentGuild(payload.objectId), 'Only the depot guild can hold rank permissions on it');
  must([PERMISSIONS.TOKEN_TRANSFER, PERMISSIONS.SUBSTATION_CONNECTION].includes(Number(payload.permission)),
    'Permission does not apply to a Fleet Depot');
}

/** Every named field must hold an object of that type; an optional one may be empty. */
const objects = (required, optional = {}) => payload => {
  for (const [field, type] of Object.entries(required)) id(payload[field], type, field);
  for (const [field, type] of Object.entries(optional)) if (payload[field]) id(payload[field], type, field);
};
const positive = (...fields) => payload => fields.forEach(field => must(amount(payload[field]) > 0n, `${field} must be positive`));
const all = (...rules) => payload => rules.forEach(rule => rule(payload));

const guild = objects({guildId: GUILD});
const substation = objects({substationId: SUBSTATION});
const provider = objects({providerId: PROVIDER});
const allocation = objects({allocationId: ALLOCATION});
const agreement = objects({agreementId: AGREEMENT});
const guildSubstation = {guildId: GUILD, substationId: SUBSTATION};
// Where one may be empty, the chain fills in the signer's own guild or player.
const membership = objects({}, {...guildSubstation, playerId: PLAYER});
const guildSide = objects({playerId: PLAYER}, guildSubstation);

const bypass = all(guild, payload => must([0, 1, 2].includes(payload.guildJoinBypassLevel), 'Unknown guild join policy'));

function convertFee(field) {
  return all(guild, payload => must(/^0(\.[0-9]{1,18})?$/.test(payload[field]), 'A conversion fee is at least 0 and below 1'));
}

/** The guild whose token is being spent. */
function tokenGuild({amountToken}) {
  const guildId = amountToken?.denom?.startsWith('uguild.') ? amountToken.denom.slice('uguild.'.length) : '';
  must(isObjectId(guildId, GUILD) && isPositiveAmount(amountToken.amount), 'Expected a positive amount of a guild token');
  return guildId;
}

function stake({amount: coin}) {
  must(coin?.denom === 'ualpha' && isPositiveAmount(coin.amount), 'Expected a positive amount of Alpha');
}

const addressPermission = payload => must(amount(payload.permissions) <= BigInt(PERMISSIONS.ALL), 'Unknown permission');

const RULES = {
  PlanetUpdateName: objects({planetId: PLANET}),
  PlayerUpdatePfp: objects({playerId: PLAYER}),
  PlayerUpdatePfpClientRenderAttributes: objects({playerId: PLAYER}),
  PlayerUpdateGuildRank: all(objects({playerId: PLAYER}, {guildId: GUILD}), positive('guildRank')),
  PermissionGrantOnAddress: all(positive('permissions'), addressPermission),
  PermissionRevokeOnAddress: addressPermission,
  PermissionSetOnAddress: addressPermission,

  StructDeactivateBatch: ({structId = []}) => {
    must(structId.length > 0 && structId.length <= MAX_DEACTIVATE_BATCH && distinct(structId),
      `Expected 1 to ${MAX_DEACTIVATE_BATCH} different structs`);
    structId.forEach(value => id(value, STRUCT, 'struct'));
  },
  StructTrash: objects({structId: STRUCT}),
  // This burns the Alpha. The chain reads one coin, in either denomination.
  StructGeneratorInfuse: all(objects({structId: STRUCT}),
    payload => must(/^[1-9][0-9]{0,19}u?alpha$/.test(payload.infuseAmount), 'Expected one positive amount of Alpha')),

  GuildCreate: all(objects({reactorId: REACTOR}, {entrySubstationId: SUBSTATION}),
    payload => must(LEGACY_CHARTER_FIELDS.every(field => !payload[field]), 'Guilds are no longer founded by charter')),
  GuildUpdateName: guild,
  GuildUpdatePfp: guild,
  GuildUpdateEndpoint: guild,
  GuildUpdateEntrySubstationId: objects({guildId: GUILD}, {entrySubstationId: SUBSTATION}),
  GuildUpdateJoinInfusionMinimum: guild,
  GuildUpdateJoinInfusionMinimumBypassByInvite: bypass,
  GuildUpdateJoinInfusionMinimumBypassByRequest: bypass,
  GuildUpdateOwnerId: objects({guildId: GUILD, owner: PLAYER}),
  GuildUpdatePrimaryReactor: objects({guildId: GUILD, reactorId: REACTOR}),
  GuildUpdateBankConvertInFee: convertFee('bankConvertInFee'),
  GuildUpdateBankConvertOutFee: convertFee('bankConvertOutFee'),
  GuildUpdateEntryRank: all(objects({}, {guildId: GUILD}), positive('newEntryRank')),

  GuildBankMint: all(objects({}, {guildId: GUILD}), positive('amountAlpha', 'amountToken')),
  GuildBankRedeem: all(tokenGuild, positive('minAmountAlpha')),
  GuildBankConvert: all(guild, positive('amountAlpha', 'minAmountToken')),
  GuildBankConvertToken: all(guild, positive('minAmountToken'),
    payload => must(tokenGuild(payload) !== payload.guildId, 'Choose a different guild to convert into')),
  GuildBankConfiscateAndBurn: all(objects({}, {guildId: GUILD}), positive('amountToken')),

  GuildMembershipInvite: guildSide,
  GuildMembershipInviteApprove: membership,
  GuildMembershipInviteDeny: membership,
  GuildMembershipInviteRevoke: membership,
  GuildMembershipJoin: all(membership, ({infusionId = []}) => must(distinct(infusionId), 'An infusion can only count once')),
  GuildMembershipJoinProxy: all(objects({}, {substationId: SUBSTATION}),
    payload => must(/^[0-9a-f]{66}$/i.test(payload.proofPubKey) && /^([0-9a-f]{128}|[0-9a-f]{130})$/i.test(payload.proofSignature),
      'Invalid proof of address ownership')),
  GuildMembershipKick: guildSide,
  GuildMembershipRequest: membership,
  GuildMembershipRequestApprove: membership,
  GuildMembershipRequestDeny: membership,
  GuildMembershipRequestRevoke: membership,

  AllocationCreate: payload => {
    must(!payload.controller || isAssetOwner(payload.controller), 'Invalid allocation controller');
    must([0, 1, 2].includes(payload.allocationType), 'Unknown allocation type');
    // An automated allocation takes whatever its source has.
    must(payload.allocationType === 2 || amount(payload.power) > 0n, 'power must be positive');
  },
  AllocationUpdate: all(allocation, positive('power')),
  AllocationTransfer: all(allocation, payload => must(isAssetOwner(payload.controller), 'Invalid allocation controller')),
  AllocationDelete: allocation,

  SubstationCreate: all(allocation, payload => must(!payload.owner || isAssetOwner(payload.owner), 'Invalid substation owner')),
  SubstationUpdateName: substation,
  SubstationUpdatePfp: substation,
  SubstationAllocationConnect: objects({allocationId: ALLOCATION, destinationId: SUBSTATION}),
  SubstationAllocationDisconnect: allocation,
  SubstationPlayerConnect: objects({substationId: SUBSTATION, playerId: PLAYER}),
  SubstationPlayerDisconnect: objects({playerId: PLAYER}),
  SubstationPlayerMigrate: all(substation, ({playerId = []}) => playerId.forEach(value => id(value, PLAYER, 'player'))),
  SubstationDelete: objects({substationId: SUBSTATION}, {migrationSubstationId: SUBSTATION}),

  ProviderUpdateAccessPolicy: all(provider, payload => must([0, 1, 2].includes(payload.accessPolicy), 'Unknown access policy')),
  ProviderUpdateCapacityMinimum: provider,
  ProviderUpdateCapacityMaximum: provider,
  ProviderUpdateDurationMinimum: provider,
  ProviderUpdateDurationMaximum: provider,
  ProviderWithdrawBalance: provider,
  AgreementClose: agreement,
  AgreementDurationIncrease: all(agreement, positive('durationIncrease')),

  ReactorInfuse: stake,
  ReactorDefuse: stake,
  ReactorBeginMigration: stake,
  ReactorCancelDefusion: all(stake, positive('creationHeight')),

  FleetDepotUpdateListing: payload => {
    depot(payload);
    shipType(payload);
  },
  SubstationFleetDepotConnect: station,
  SubstationFleetDepotDisconnect: station,
  FleetDepotBuy: payload => {
    depot(payload);
    shipType(payload);
    trade(payload, payload.maximumTotal);
    if (payload.deliveryMode === 'fleet') {
      must(amount(payload.quantity) === 1n && !payload.recipientDepotId, 'A fleet takes delivery of one ship at a time');
      must(DELIVERY_AMBITS.includes(payload.operatingAmbit), 'Invalid delivery ambit');
      return;
    }
    must(payload.deliveryMode === 'depot', 'Unknown delivery mode');
    id(payload.recipientDepotId, FLEET_DEPOT, 'receiving Fleet Depot');
    must(payload.recipientDepotId !== payload.depotId, 'A depot cannot buy from itself');
    must(amount(payload.quantity) > 0n && !payload.operatingAmbit && amount(payload.slot) === 0n, 'Invalid depot delivery');
  },
  FleetDepotSell: payload => {
    depot(payload);
    id(payload.structId, STRUCT, 'struct');
    trade(payload, payload.minimumTotal);
    must(amount(payload.referenceHeight) > 0n, 'Invalid sale reference height');
    must(/^[0-9a-f]{64}$/.test(payload.proof), 'Invalid sale proof');
    uint64(payload.nonce);
  },
  FleetDepotSabotage: payload => {
    depot(payload);
    shipType(payload);
  },
  VaultSend: payload => {
    const owners = [payload.ownerId, payload.recipientOwnerId];
    for (const owner of owners) {
      must([...ASSET_OWNERS, FLEET_DEPOT].some(type => isObjectId(owner, type)), 'Invalid vault owner');
    }
    // A depot vault only exchanges funds with the guild it belongs to.
    const depotId = owners.find(isDepot);
    must(!depotId || owners.includes(parentGuild(depotId)), 'A Fleet Depot vault only trades funds with its own guild');
  },
  VaultIBCTransfer: payload => {
    must(isAssetOwner(payload.ownerId), 'Invalid vault owner');
    must(/^channel-(0|[1-9][0-9]*)$/.test(payload.sourceChannel), 'Invalid IBC channel');
    must(typeof payload.receiver === 'string' && payload.receiver.trim() !== '', 'Missing IBC receiver');
    // v0.24.0 approves no route for native Alpha.
    must(/^ibc\/[A-F0-9]{64}$/.test(payload.amount?.denom), 'Only IBC vouchers can leave a vault');
    must(isPositiveAmount(payload.amount.amount) && BigInt(payload.amount.amount) < 2n ** 256n - 1n,
      'Expected a positive fixed IBC amount');
    must(amount(payload.timeoutHeight) > 0n
      || (amount(payload.timeoutTimestamp) > 0n && amount(payload.timeoutRevision) === 0n), 'Missing IBC packet timeout');
  },
  GuildUpdateRankPurchase: payload => {
    id(payload.guildId, GUILD, 'guild');
    must(!payload.joinByRankPurchaseEnabled || amount(payload.minimumRank) > 0n, 'Joining by purchase needs a minimum rank');
  },
  GuildRankPurchase: payload => {
    id(payload.guildId, GUILD, 'guild');
    must(amount(payload.targetRank) > 0n, 'Invalid guild rank');
  },
  GuildMembershipJoinByRankPurchase: payload => {
    id(payload.guildId, GUILD, 'guild');
    must(amount(payload.targetRank) > 0n, 'Invalid guild rank');
    if (payload.expectedGuildId) id(payload.expectedGuildId, GUILD, 'current guild');
  },
  SubstationUpdateConnectionCapacityMaximum: substation,
  ProviderRecoverBalance: provider,
  ProviderDelete: payload => {
    id(payload.providerId, PROVIDER, 'provider');
    must((payload.batchSize ?? 0) <= MAX_PROVIDER_DELETE_BATCH, 'Provider deletion batch is too large');
  },
  ProviderCreate: payload => {
    const unit = amount(payload.rateCapacity) || 1n, maximum = amount(payload.capacityMaximum) || 1n;
    must(unit <= maximum && maximum - maximum % unit >= amount(payload.capacityMinimum),
      'No whole multiple of the rate capacity fits the capacity range');
  },
  AddressRevoke: ({priorityDenoms = []}) => must(priorityDenoms.length <= MAX_PRIORITY_DENOMS
    && distinct(priorityDenoms) && priorityDenoms.every(isDenom), 'Invalid priority denominations'),
  PlayerSend: payload => must(!payload.fromOwnerId || isAssetOwner(payload.fromOwnerId), 'Invalid vault owner'),
  PermissionGrantOnObject: objectPermission,
  PermissionRevokeOnObject: objectPermission,
  PermissionSetOnObject: objectPermission,
  PermissionGuildRankSet: rankPermission,
  PermissionGuildRankRevoke: rankPermission,
};

/**
 * Refuses inputs v0.24.0 can never accept, before anything is queued. Rules
 * that depend on chain state, such as an agreement's capacity being a whole
 * multiple of its provider's rate capacity, are left to the signed simulation.
 *
 * @param {string} typeUrl
 * @param {object} payload normalized by {@link normalizeMessagePayload}
 */
export function validateMessage(typeUrl, payload) {
  RULES[typeUrl.replace('/structs.structs.Msg', '')]?.(payload);
}
