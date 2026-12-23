package app_test

import (
	"bytes"
	"fmt"
	"testing"

	"cosmossdk.io/math"
	"github.com/cosmos/cosmos-sdk/crypto/keys/ed25519"
	sdk "github.com/cosmos/cosmos-sdk/types"
	stakingkeeper "github.com/cosmos/cosmos-sdk/x/staking/keeper"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	"github.com/stretchr/testify/require"
	keeperlib "structs/x/structs/keeper"
	"structs/x/structs/types"
)

// The guild, reactor, energy, provider and account messages no screen sends;
// `management` in gameplay.test.js.
func TestClientManagementMessages(t *testing.T) {
	key := clientKey(t)
	actor := sdk.AccAddress(key.PubKey().Address())
	a, ctx := setupClientReactorApp(t)
	k := a.StructsKeeper
	account := func(filler byte) sdk.AccAddress { return bytes.Repeat([]byte{filler}, 20) }
	alpha := func(amount int64) sdk.Coins { return sdk.NewCoins(sdk.NewInt64Coin("ualpha", amount)) }
	vaultOf := func(owner string) sdk.AccAddress {
		vault, err := types.VaultAddress(owner)
		require.NoError(t, err)
		return vault
	}

	// Validators first: each brings a reactor, and a player for its operator.
	k.SetReactorCount(ctx, 20)
	k.SetPlayerCount(ctx, 90)
	validators := []sdk.ValAddress{sdk.ValAddress(account(0x21)), sdk.ValAddress(account(0x22))}
	for i, validator := range validators {
		fundRedelegationAccount(t, a, ctx, sdk.AccAddress(validator), alpha(20_000_000))
		message, err := stakingtypes.NewMsgCreateValidator(validator.String(), ed25519.GenPrivKey().PubKey(), alpha(10_000_000)[0],
			stakingtypes.NewDescription(fmt.Sprintf("validator-%d", i), "", "", "", ""),
			stakingtypes.NewCommissionRates(math.LegacyNewDecWithPrec(1, 1), math.LegacyNewDecWithPrec(2, 1), math.LegacyNewDecWithPrec(1, 2)), math.OneInt())
		require.NoError(t, err)
		_, err = stakingkeeper.NewMsgServerImpl(a.StakingKeeper).CreateValidator(ctx, message)
		require.NoError(t, err)
		require.Equal(t, fmt.Sprintf("3-%d", 20+i), jailGateReactorId(t, a, ctx, validator))
	}
	_, err := a.StakingKeeper.ApplyAndReturnValidatorSetUpdates(ctx)
	require.NoError(t, err)

	// 1-42 signs everything; 0x08 is a second key of theirs with no rights yet.
	for index, address := range map[uint64]sdk.AccAddress{42: actor, 43: account(0x73), 44: account(0x74), 45: account(0x75)} {
		k.SetPlayer(ctx, types.Player{Id: fmt.Sprintf("1-%d", index), Index: index, Creator: address.String(), PrimaryAddress: address.String()})
		require.NoError(t, k.SetPlayerIndexForAddress(ctx, address.String(), index))
		k.SetPermissionsByBytes(ctx, keeperlib.GetAddressPermissionIDBytes(address.String()), types.PermAll)
	}
	require.NoError(t, k.SetPlayerIndexForAddress(ctx, account(8).String(), 42))
	player, _ := k.GetPlayer(ctx, "1-42")
	player.PlanetId, player.FleetId = "2-42", "9-42"
	k.SetPlayer(ctx, player)
	fundRedelegationAccount(t, a, ctx, actor, alpha(1))
	fundRedelegationAccount(t, a, ctx, vaultOf(player.Id), alpha(20_000_000))

	k.SetPlanet(ctx, types.Planet{Id: player.PlanetId, Owner: player.Id, Status: types.PlanetStatus_active, LandSlots: 4, Land: []string{"5-124", "", "", ""}})
	fleet := types.CreateEmptyFleet()
	fleet.Id, fleet.Owner, fleet.LocationId = player.FleetId, player.Id, player.PlanetId
	fleet.LocationType, fleet.Status = types.ObjectType_planet, types.FleetStatus_onStation
	fleet.CommandStruct, fleet.Land = "5-122", []string{"5-123", "", "", ""}
	k.SetFleet(ctx, fleet)
	grid := func(kind types.GridAttributeType, id string, value uint64) {
		k.SetGridAttribute(ctx, keeperlib.GetGridAttributeIDByObjectId(kind, id), value)
	}
	draw := uint64(types.PlayerPassiveDraw)
	for i, kind := range []uint64{types.CommandStructTypeId, 9, 20} { // command ship, tank, field generator
		index := uint64(122 + i)
		id := fmt.Sprintf("5-%d", index)
		shape, found := k.GetStructType(ctx, kind)
		require.True(t, found)
		location, locationType := fleet.Id, types.ObjectType_fleet
		if kind == 20 {
			location, locationType = player.PlanetId, types.ObjectType_planet
		}
		k.SetStruct(ctx, types.Struct{Id: id, Index: index, Owner: player.Id, Creator: player.Creator, Type: kind,
			LocationId: location, LocationType: locationType, OperatingAmbit: types.Ambit_land})
		k.SetStructAttribute(ctx, keeperlib.GetStructAttributeIDByObjectId(types.StructAttributeType_status, id),
			uint64(types.StructStateMaterialized|types.StructStateBuilt|types.StructStateOnline))
		k.SetStructAttribute(ctx, keeperlib.GetStructAttributeIDByObjectId(types.StructAttributeType_health, id), shape.MaxHealth)
		k.SetStructAttribute(ctx, keeperlib.GetStructAttributeIDByObjectIdAndSubIndex(types.StructAttributeType_typeCount, player.Id, kind), 1)
		draw += shape.PassiveDraw
	}
	k.SetStructCount(ctx, 125)
	grid(types.GridAttributeType_capacity, player.Id, 2000000)
	grid(types.GridAttributeType_structsLoad, player.Id, draw)
	k.SetSubstation(ctx, types.Substation{Id: "4-1", Owner: player.Id})
	k.SetSubstationCount(ctx, 2)
	grid(types.GridAttributeType_capacity, "4-1", 5000000)
	k.SetProviderCount(ctx, 5)
	k.SetAllocationCount(ctx, 9)

	guilds, depots := []types.Guild{}, []types.FleetDepot{}
	for index, owner := range map[uint64]string{71: "1-42", 72: "1-43", 73: "1-42", 74: "1-43", 76: "1-43", 77: "1-43"} {
		guild := types.CreateEmptyGuild()
		guild.Id, guild.Index, guild.Owner = fmt.Sprintf("0-%d", index), index, owner
		guild.EntryRank, guild.PrimaryReactorId, guild.EntrySubstationId = 5, "3-20", "4-1"
		guild.JoinInfusionMinimumBypassByRequest = types.GuildJoinBypassLevel_permissioned
		if index == 71 {
			guild.EntrySubstationId = "" // set by the story
		}
		if index == 77 {
			guild.JoinInfusionMinimum = 1000
		}
		k.SetGuild(ctx, guild)
		guilds, depots = append(guilds, guild), append(depots, types.NewFleetDepot(guild.Id))
	}
	k.SetGuildCount(ctx, 80)
	require.NoError(t, k.InitFleetDepots(ctx, guilds, depots, true))
	for _, id := range []string{"0-71", "0-73"} {
		fundRedelegationAccount(t, a, ctx, vaultOf(id), alpha(1000))
	}
	fundRedelegationAccount(t, a, ctx, account(0x73), sdk.NewCoins(sdk.NewInt64Coin("uguild.0-71", 5)))
	for _, pending := range []types.GuildMembershipApplication{
		{GuildId: "0-71", PlayerId: "1-44", JoinType: types.GuildJoinType_request, Proposer: "1-44"},
		{GuildId: "0-71", PlayerId: "1-45", JoinType: types.GuildJoinType_request, Proposer: "1-45"},
		{GuildId: "0-72", PlayerId: "1-42", JoinType: types.GuildJoinType_invite, Proposer: "1-43"},
		{GuildId: "0-74", PlayerId: "1-42", JoinType: types.GuildJoinType_invite, Proposer: "1-43"},
	} {
		pending.RegistrationStatus = types.RegistrationStatus_proposed
		k.SetGuildMembershipApplication(ctx, pending)
	}

	guild := func(c sdk.Context, id string) types.Guild {
		value, found := k.GetGuild(c, id)
		require.True(t, found)
		return value
	}
	person := func(c sdk.Context, id string) types.Player {
		value, found := k.GetPlayer(c, id)
		require.True(t, found)
		return value
	}
	balance := func(c sdk.Context, address sdk.AccAddress, denom string) int64 {
		return a.BankKeeper.GetBalance(c, address, denom).Amount.Int64()
	}
	pending := func(c sdk.Context, guildId, playerId string) bool {
		_, found := k.GetGuildMembershipApplication(c, guildId, playerId)
		return found
	}
	staked := func(c sdk.Context, validator int) int64 {
		delegation, err := a.StakingKeeper.GetDelegation(c, vaultOf(player.Id), validators[validator])
		require.NoError(t, err)
		return delegation.Shares.TruncateInt64()
	}
	allocation := func(c sdk.Context, id string) types.Allocation {
		value, found := k.GetAllocation(c, id)
		require.True(t, found)
		return value
	}
	power := func(c sdk.Context, id string) uint64 {
		return k.GetGridAttribute(c, keeperlib.GetGridAttributeIDByObjectId(types.GridAttributeType_power, id))
	}
	station := func(c sdk.Context) types.Substation {
		value, found := k.GetSubstation(c, "4-2")
		require.True(t, found)
		return value
	}
	provider := func(c sdk.Context) types.Provider {
		value, found := k.GetProvider(c, "10-5")
		require.True(t, found)
		return value
	}
	online := func(c sdk.Context, id string) bool {
		return types.StructState(k.GetStructAttribute(c, keeperlib.GetStructAttributeIDByObjectId(types.StructAttributeType_status, id)))&types.StructStateOnline != 0
	}
	rights := func(want types.Permission) func(sdk.Context, int) {
		return func(c sdk.Context, _ int) {
			require.Equal(t, want, k.GetPermissionsByBytes(c, keeperlib.GetAddressPermissionIDBytes(account(8).String())))
		}
	}
	// ReactorRestart only queues work that the same block then finishes, so it
	// leaves nothing of its own to read back.
	playClientStory(t, a, ctx, key, "client_management_messages.json", map[string]func(c sdk.Context, run int){
		"ReactorInfuse": func(c sdk.Context, _ int) { require.Equal(t, int64(3_000_000), staked(c, 0)) },
		"ReactorDefuse": func(c sdk.Context, _ int) { require.Equal(t, int64(2_000_000), staked(c, 0)) },
		"ReactorCancelDefusion": func(c sdk.Context, _ int) {
			require.Equal(t, int64(3_000_000), staked(c, 0))
			_, err := a.StakingKeeper.GetUnbondingDelegation(c, vaultOf(player.Id), validators[0])
			require.Error(t, err)
		},
		"ReactorBeginMigration": func(c sdk.Context, _ int) {
			require.Equal(t, []int64{2_000_000, 1_000_000}, []int64{staked(c, 0), staked(c, 1)})
		},

		"GuildUpdateName":              func(c sdk.Context, _ int) { require.Equal(t, "Vanguard", guild(c, "0-71").Name) },
		"GuildUpdatePfp":               func(c sdk.Context, _ int) { require.Equal(t, "emblem-1", guild(c, "0-71").Pfp) },
		"GuildUpdateEndpoint":          func(c sdk.Context, _ int) { require.Equal(t, "https://vanguard.example/", guild(c, "0-71").Endpoint) },
		"GuildUpdateEntrySubstationId": func(c sdk.Context, _ int) { require.Equal(t, "4-1", guild(c, "0-71").EntrySubstationId) },
		"GuildUpdateEntryRank":         func(c sdk.Context, _ int) { require.Equal(t, uint64(7), guild(c, "0-71").EntryRank) },
		"GuildUpdateJoinInfusionMinimum": func(c sdk.Context, _ int) {
			require.Equal(t, uint64(5), guild(c, "0-71").JoinInfusionMinimum)
		},
		"GuildUpdateJoinInfusionMinimumBypassByInvite": func(c sdk.Context, _ int) {
			require.Equal(t, types.GuildJoinBypassLevel_permissioned, guild(c, "0-71").JoinInfusionMinimumBypassByInvite)
		},
		"GuildUpdateJoinInfusionMinimumBypassByRequest": func(c sdk.Context, _ int) {
			require.Equal(t, types.GuildJoinBypassLevel_permissioned, guild(c, "0-71").JoinInfusionMinimumBypassByRequest)
		},
		"GuildUpdatePrimaryReactor": func(c sdk.Context, _ int) { require.Equal(t, "3-21", guild(c, "0-71").PrimaryReactorId) },
		"GuildUpdateBankConvertInFee": func(c sdk.Context, _ int) {
			require.Equal(t, "0.010000000000000000", guild(c, "0-71").BankConvertInFee.String())
		},
		"GuildUpdateBankConvertOutFee": func(c sdk.Context, _ int) {
			require.Equal(t, "0.020000000000000000", guild(c, "0-71").BankConvertOutFee.String())
		},
		"GuildUpdateOwnerId": func(c sdk.Context, _ int) { require.Equal(t, "1-43", guild(c, "0-73").Owner) },

		"GuildBankMint": func(c sdk.Context, run int) {
			id := []string{"0-71", "0-73"}[run]
			require.Equal(t, []int64{2000, 1000}[run], balance(c, vaultOf(id), "uguild."+id))
			require.Zero(t, balance(c, vaultOf(id), "ualpha"))
		},
		// 100 Alpha less 1%, at 2005 tokens to 1000 Alpha.
		"GuildBankConvert": func(c sdk.Context, _ int) {
			require.Equal(t, int64(198), balance(c, vaultOf(player.Id), "uguild.0-71"))
		},
		"GuildBankRedeem": func(c sdk.Context, _ int) {
			require.Equal(t, int64(148), balance(c, vaultOf(player.Id), "uguild.0-71"))
		},
		"GuildBankConvertToken": func(c sdk.Context, _ int) {
			require.Equal(t, int64(48), balance(c, vaultOf(player.Id), "uguild.0-71"))
			require.Positive(t, balance(c, vaultOf(player.Id), "uguild.0-73"))
		},
		"GuildBankConfiscateAndBurn": func(c sdk.Context, _ int) { require.Zero(t, balance(c, account(0x73), "uguild.0-71")) },

		"GuildMembershipInvite":       func(c sdk.Context, _ int) { require.True(t, pending(c, "0-71", "1-43")) },
		"GuildMembershipInviteRevoke": func(c sdk.Context, _ int) { require.False(t, pending(c, "0-71", "1-43")) },
		"GuildMembershipRequestApprove": func(c sdk.Context, _ int) {
			require.Equal(t, "0-71", person(c, "1-44").GuildId)
			require.Equal(t, uint64(7), person(c, "1-44").GuildRank)
		},
		"GuildMembershipRequestDeny": func(c sdk.Context, _ int) {
			require.False(t, pending(c, "0-71", "1-45"))
			require.Empty(t, person(c, "1-45").GuildId)
		},
		"PlayerUpdateGuildRank": func(c sdk.Context, _ int) { require.Equal(t, uint64(9), person(c, "1-44").GuildRank) },
		"GuildMembershipKick":   func(c sdk.Context, _ int) { require.Empty(t, person(c, "1-44").GuildId) },
		"GuildMembershipInviteDeny": func(c sdk.Context, _ int) {
			require.False(t, pending(c, "0-74", player.Id))
			require.Empty(t, person(c, player.Id).GuildId)
		},
		"GuildMembershipRequest":       func(c sdk.Context, _ int) { require.True(t, pending(c, "0-76", player.Id)) },
		"GuildMembershipRequestRevoke": func(c sdk.Context, _ int) { require.False(t, pending(c, "0-76", player.Id)) },
		"GuildMembershipInviteApprove": func(c sdk.Context, _ int) { require.Equal(t, "0-72", person(c, player.Id).GuildId) },
		"GuildMembershipJoin":          func(c sdk.Context, _ int) { require.Equal(t, "0-77", person(c, player.Id).GuildId) },
		"GuildCreate": func(c sdk.Context, _ int) {
			require.Equal(t, player.Id, guild(c, "0-80").Owner)
			require.Equal(t, "https://founders.example/", guild(c, "0-80").Endpoint)
			require.Equal(t, "0-80", person(c, player.Id).GuildId)
		},
		"GuildMembershipJoinProxy": func(c sdk.Context, _ int) {
			var recruits []types.Player
			for _, value := range k.GetAllPlayer(c) {
				if value.Name == "Recruit" {
					recruits = append(recruits, value)
				}
			}
			require.Len(t, recruits, 1)
			require.Equal(t, []string{"0-80", "4-1", "emblem-2", `{"hue":120}`},
				[]string{recruits[0].GuildId, recruits[0].SubstationId, recruits[0].Pfp, recruits[0].PfpClientRenderAttributes})
		},

		"PlayerUpdatePfp": func(c sdk.Context, _ int) { require.Equal(t, "emblem-3", person(c, player.Id).Pfp) },
		"PlayerUpdatePfpClientRenderAttributes": func(c sdk.Context, _ int) {
			require.Equal(t, `{"hue":240}`, person(c, player.Id).PfpClientRenderAttributes)
		},
		"PlanetUpdateName": func(c sdk.Context, _ int) {
			planet, _ := k.GetPlanet(c, player.PlanetId)
			require.Equal(t, "Homeworld", planet.Name)
		},

		"AllocationCreate": func(c sdk.Context, run int) {
			id := []string{"6-9", "6-10"}[run]
			require.Equal(t, []uint64{1000, 500}[run], power(c, id))
			require.Equal(t, types.AllocationType_dynamic, allocation(c, id).Type)
		},
		"AllocationUpdate":   func(c sdk.Context, _ int) { require.Equal(t, uint64(2000), power(c, "6-9")) },
		"AllocationTransfer": func(c sdk.Context, _ int) { require.Equal(t, "1-43", allocation(c, "6-10").Controller) },
		"AllocationDelete": func(c sdk.Context, _ int) {
			_, found := k.GetAllocation(c, "6-10")
			require.False(t, found)
		},
		"SubstationCreate": func(c sdk.Context, _ int) {
			require.Equal(t, player.Id, station(c).Owner)
			require.Equal(t, "4-2", allocation(c, "6-9").DestinationId)
		},
		"SubstationUpdateName":           func(c sdk.Context, _ int) { require.Equal(t, "Relay", station(c).Name) },
		"SubstationUpdatePfp":            func(c sdk.Context, _ int) { require.Equal(t, "emblem-4", station(c).Pfp) },
		"SubstationAllocationDisconnect": func(c sdk.Context, _ int) { require.Empty(t, allocation(c, "6-9").DestinationId) },
		"SubstationAllocationConnect":    func(c sdk.Context, _ int) { require.Equal(t, "4-2", allocation(c, "6-9").DestinationId) },
		"SubstationPlayerConnect":        func(c sdk.Context, _ int) { require.Equal(t, "4-2", person(c, player.Id).SubstationId) },
		"SubstationPlayerMigrate":        func(c sdk.Context, _ int) { require.Equal(t, "4-1", person(c, player.Id).SubstationId) },
		"SubstationPlayerDisconnect":     func(c sdk.Context, _ int) { require.Empty(t, person(c, player.Id).SubstationId) },
		"SubstationDelete": func(c sdk.Context, _ int) {
			_, found := k.GetSubstation(c, "4-2")
			require.False(t, found)
		},

		"ProviderUpdateCapacityMinimum": func(c sdk.Context, _ int) { require.Equal(t, uint64(2000), provider(c).CapacityMinimum) },
		"ProviderUpdateCapacityMaximum": func(c sdk.Context, _ int) { require.Equal(t, uint64(9000), provider(c).CapacityMaximum) },
		"ProviderUpdateDurationMinimum": func(c sdk.Context, _ int) { require.Equal(t, uint64(5), provider(c).DurationMinimum) },
		"ProviderUpdateDurationMaximum": func(c sdk.Context, _ int) { require.Equal(t, uint64(900), provider(c).DurationMaximum) },
		"ProviderUpdateAccessPolicy": func(c sdk.Context, _ int) {
			require.Equal(t, types.ProviderAccessPolicy_guildMarket, provider(c).AccessPolicy)
		},
		"AgreementDurationIncrease": func(c sdk.Context, _ int) {
			agreement, found := k.GetAgreement(c, "11-11")
			require.True(t, found)
			require.Equal(t, uint64(150), agreement.EndBlock-agreement.StartBlock)
		},
		"AgreementClose": func(c sdk.Context, _ int) {
			_, found := k.GetAgreement(c, "11-11")
			require.False(t, found)
		},
		"ProviderWithdrawBalance": func(c sdk.Context, _ int) { require.Positive(t, balance(c, account(8), "ualpha")) },

		"StructGeneratorInfuse": func(c sdk.Context, _ int) {
			infusion, found := k.GetInfusion(c, "5-124", vaultOf(player.Id).String())
			require.True(t, found)
			require.Equal(t, uint64(1_000_000), infusion.Fuel)
		},
		"StructDeactivateBatch": func(c sdk.Context, _ int) {
			require.Equal(t, []bool{false, false, true}, []bool{online(c, "5-122"), online(c, "5-123"), online(c, "5-124")})
		},
		"StructTrash": func(c sdk.Context, _ int) {
			status := types.StructState(k.GetStructAttribute(c, keeperlib.GetStructAttributeIDByObjectId(types.StructAttributeType_status, "5-123")))
			_, found := k.GetStruct(c, "5-123")
			require.True(t, !found || status&types.StructStateDestroyed != 0)
		},

		"PermissionGrantOnAddress":  rights(types.PermPlay),
		"PermissionSetOnAddress":    rights(types.PermPlay | types.PermUpdate),
		"PermissionRevokeOnAddress": rights(types.PermPlay),
		"PlayerUpdatePrimaryAddress": func(c sdk.Context, _ int) {
			require.Equal(t, account(8).String(), person(c, player.Id).PrimaryAddress)
			rights(types.PermAll)(c, 0)
		},
	})
}
