package app_test

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"testing"
	"time"

	abci "github.com/cometbft/cometbft/abci/types"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	"github.com/cosmos/cosmos-sdk/crypto/hd"
	"github.com/cosmos/cosmos-sdk/crypto/keys/secp256k1"
	simtestutil "github.com/cosmos/cosmos-sdk/testutil/sims"
	sdk "github.com/cosmos/cosmos-sdk/types"
	authtx "github.com/cosmos/cosmos-sdk/x/auth/tx"
	transfertypes "github.com/cosmos/ibc-go/v10/modules/apps/transfer/types"
	"github.com/stretchr/testify/require"
	"structs/app"
	"structs/app/ante"
	keeperlib "structs/x/structs/keeper"
	"structs/x/structs/types"
)

// clientKey is the public BIP39 test vector the client suite signs with.
func clientKey(t *testing.T) *secp256k1.PrivKey {
	seed, err := hd.Secp256k1.Derive()("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", "", "m/44'/118'/0'/0/0")
	require.NoError(t, err)
	return &secp256k1.PrivKey{Key: seed}
}

// playClientStory sends messages the web client built, byte for byte; see
// gameplay.test.js. Each one is simulated and then included in a block of its
// own, against state only the earlier ones and the caller's setup have written.
// A check reads back what its message must have changed; `run` counts repeats.
func playClientStory(t *testing.T, a *app.App, ctx sdk.Context, key *secp256k1.PrivKey, file string, checks map[string]func(c sdk.Context, run int)) {
	var sent []struct {
		Name    string `json:"name"`
		TypeURL string `json:"type_url"`
		Value   []byte `json:"value"`
	}
	data, err := os.ReadFile(file)
	require.NoError(t, err)
	require.NoError(t, json.Unmarshal(data, &sent))
	require.NotEmpty(t, sent)

	start, height := ctx.BlockTime(), int64(0)
	block := func(txs ...[]byte) *abci.ResponseFinalizeBlock {
		height++
		// Height 1 is the reference block the client's sale proof was made for.
		header := make([]byte, 32)
		for i := range header {
			header[i] = byte(i)
		}
		result, err := a.FinalizeBlock(&abci.RequestFinalizeBlock{Height: height, Time: start.Add(time.Duration(height) * time.Second), Hash: header, Txs: txs})
		require.NoError(t, err)
		_, err = a.Commit()
		require.NoError(t, err)
		return result
	}
	block()
	config := authtx.NewTxConfig(a.AppCodec(), authtx.DefaultSignModes)
	seen := map[string]int{}
	for _, step := range sent {
		var message sdk.Msg
		require.NoError(t, a.AppCodec().InterfaceRegistry().UnpackAny(&codectypes.Any{TypeUrl: step.TypeURL, Value: step.Value}, &message), step.Name)
		native, err := codectypes.NewAnyWithValue(message)
		require.NoError(t, err)
		require.Equal(t, base64.StdEncoding.EncodeToString(step.Value), base64.StdEncoding.EncodeToString(native.Value), "%s encodes differently", step.Name)

		current := a.NewUncachedContext(false, ctx.BlockHeader())
		signer := a.AccountKeeper.GetAccount(current, sdk.AccAddress(key.PubKey().Address()))
		tx, err := simtestutil.GenSignedMockTx(rand.New(rand.NewSource(1)), config, []sdk.Msg{message}, sdk.NewCoins(),
			ante.DefaultFreeGasCap, jailGateChainID, []uint64{signer.GetAccountNumber()}, []uint64{signer.GetSequence()}, key)
		require.NoError(t, err)
		wire, err := config.TxEncoder()(tx)
		require.NoError(t, err)
		_, _, err = a.Simulate(wire)
		require.NoError(t, err, "%s simulation", step.Name)
		result := block(wire).TxResults[0]
		require.Zero(t, result.Code, "%s: %s", step.Name, result.Log)
		if check := checks[step.Name]; check != nil {
			check(a.NewUncachedContext(false, ctx.BlockHeader()).WithBlockHeight(height), seen[step.Name])
		}
		seen[step.Name]++
		t.Logf("%-48s %d gas", step.Name, result.GasUsed)
	}
	for name := range checks {
		require.NotZero(t, seen[name], "%s was not sent", name)
	}
}

// Everything v0.24.0 added or changed; `market` in gameplay.test.js.
func TestClientMarketMessages(t *testing.T) {
	key := clientKey(t)
	actor := sdk.AccAddress(key.PubKey().Address())
	a, ctx := setupReactorAppGenesis(t, 1, true)
	localTransferChannel(a, ctx)
	k := a.StructsKeeper
	fund := func(owner string, coins ...sdk.Coin) {
		vault, err := types.VaultAddress(owner)
		require.NoError(t, err)
		fundRedelegationAccount(t, a, ctx, vault, sdk.NewCoins(coins...))
	}
	tokens := func(denom string, amount int64) sdk.Coin { return sdk.NewInt64Coin(denom, amount) }

	player := types.Player{Id: "1-42", Index: 42, Creator: actor.String(), PrimaryAddress: actor.String(), PlanetId: "2-42", FleetId: "9-42"}
	other := sdk.AccAddress(bytes.Repeat([]byte{0x73}, 20)).String()
	revoked := sdk.AccAddress(bytes.Repeat([]byte{7}, 20))
	k.SetPlayer(ctx, player)
	k.SetPlayer(ctx, types.Player{Id: "1-43", Index: 43, Creator: other, PrimaryAddress: other})
	k.SetPlayerCount(ctx, 44)
	for address, index := range map[string]uint64{actor.String(): 42, other: 43, revoked.String(): 42} {
		require.NoError(t, k.SetPlayerIndexForAddress(ctx, address, index))
		k.SetPermissionsByBytes(ctx, keeperlib.GetAddressPermissionIDBytes(address), types.PermAll)
	}
	k.SetPlanet(ctx, types.Planet{Id: player.PlanetId, Owner: player.Id, Status: types.PlanetStatus_active})
	fleet := types.CreateEmptyFleet()
	fleet.Id, fleet.Owner, fleet.LocationId = player.FleetId, player.Id, player.PlanetId
	fleet.LocationType, fleet.Status = types.ObjectType_planet, types.FleetStatus_onStation
	fleet.CommandStruct, fleet.Land = "5-122", []string{"5-123", "", "", ""}
	k.SetFleet(ctx, fleet)
	grid := func(kind types.GridAttributeType, id string, value uint64) {
		k.SetGridAttribute(ctx, keeperlib.GetGridAttributeIDByObjectId(kind, id), value)
	}
	draw := uint64(types.PlayerPassiveDraw)
	for i, kind := range []uint64{types.CommandStructTypeId, 9} {
		index := uint64(122 + i)
		id := fmt.Sprintf("5-%d", index)
		shape, found := k.GetStructType(ctx, kind)
		require.True(t, found)
		k.SetStruct(ctx, types.Struct{Id: id, Index: index, Owner: player.Id, Creator: player.Creator, Type: kind,
			LocationId: fleet.Id, LocationType: types.ObjectType_fleet, OperatingAmbit: types.Ambit_land})
		k.SetStructAttribute(ctx, keeperlib.GetStructAttributeIDByObjectId(types.StructAttributeType_status, id),
			uint64(types.StructStateMaterialized|types.StructStateBuilt|types.StructStateOnline))
		k.SetStructAttribute(ctx, keeperlib.GetStructAttributeIDByObjectId(types.StructAttributeType_health, id), shape.MaxHealth)
		k.SetStructAttribute(ctx, keeperlib.GetStructAttributeIDByObjectIdAndSubIndex(types.StructAttributeType_typeCount, player.Id, kind), 1)
		draw += shape.PassiveDraw
	}
	k.SetStructCount(ctx, 124)
	grid(types.GridAttributeType_capacity, player.Id, 2000000)
	grid(types.GridAttributeType_structsLoad, player.Id, draw)
	k.SetSubstation(ctx, types.Substation{Id: "4-1", Owner: player.Id})
	k.SetSubstationCount(ctx, 2)
	grid(types.GridAttributeType_capacity, "4-1", 5000000)

	guilds, depots := []types.Guild{}, []types.FleetDepot{}
	for index, owner := range map[uint64]string{71: "1-42", 72: "1-42", 73: "1-43", 74: "1-43", 75: "1-42"} {
		guild := types.CreateEmptyGuild()
		guild.Id, guild.Index, guild.Owner = fmt.Sprintf("0-%d", index), index, owner
		guild.EntryRank, guild.RankPurchaseMinimumRank = 5, 1
		guild.RankPurchaseBasePrice, guild.RankPurchaseStepIncrease = 10, 2
		guild.JoinByRankPurchaseEnabled = true
		k.SetGuild(ctx, guild)
		depot := types.NewFleetDepot(guild.Id)
		if index == 71 || index == 74 { // 12-74 has no power, so anyone may sabotage it.
			depot.Listings[7].Stock = 2
		}
		guilds, depots = append(guilds, guild), append(depots, depot)
	}
	require.Equal(t, uint64(9), depots[0].Listings[7].TypeId)
	require.NoError(t, k.InitFleetDepots(ctx, guilds, depots, true))
	_, err := k.NewCurrentContext(ctx).EnsureVaults("0-71", "0-72", player.Id)
	require.NoError(t, err)
	unprovisioned, err := types.VaultAddress("0-75")
	require.NoError(t, err)
	_, provisioned := k.GetVaultOwner(ctx, unprovisioned)
	require.False(t, provisioned, "only the explicit owner can release this balance")

	voucher := transfertypes.NewDenom("uosmo", transfertypes.NewHop(transfertypes.PortID, "channel-0"))
	a.TransferKeeper.SetDenom(ctx, voucher)
	fund("0-71", tokens("uguild.0-71", 500))
	fund("0-72", tokens("uguild.0-71", 500))
	fund("0-75", tokens("ualpha", 7))
	fund(player.Id, tokens("ualpha", 1000), tokens("uguild.0-71", 110), tokens("uguild.0-73", 100), tokens(voucher.IBCDenom(), 7))
	fundRedelegationAccount(t, a, ctx, actor, sdk.NewCoins(tokens("ualpha", 1)))
	fundRedelegationAccount(t, a, ctx, revoked, sdk.NewCoins(tokens("ualpha", 3)))

	k.SetProviderCount(ctx, 5)
	k.SetAllocationCount(ctx, 9)
	k.SetProviderRecovery(ctx, types.ProviderRecovery{ProviderId: "10-4", OwnerId: player.Id, RateDenom: "ualpha"})
	k.IndexProviderPoolAddresses(ctx, "10-4")
	fundLegacyPool(t, a, ctx, keeperlib.GetProviderEarningsPoolLocation("10-4"), sdk.NewCoins(tokens("ualpha", 13)))

	// What each message must have changed, read back after its block.
	balance := func(c sdk.Context, owner, denom string) int64 {
		vault, err := types.VaultAddress(owner)
		require.NoError(t, err)
		return a.BankKeeper.GetBalance(c, vault, denom).Amount.Int64()
	}
	depot := func(c sdk.Context, id string) *types.FleetDepotView {
		view, err := k.FleetDepot(c, &types.QueryFleetDepotRequest{DepotId: id})
		require.NoError(t, err)
		return view.View
	}
	stock := func(c sdk.Context, id string) uint64 { return depot(c, id).Depot.Listings[7].Stock }
	checks := map[string]func(c sdk.Context, run int){
		"PlayerSend": func(c sdk.Context, _ int) {
			require.Equal(t, int64(8), a.BankKeeper.GetBalance(c, actor, "ualpha").Amount.Int64())
		},
		"VaultSend": func(c sdk.Context, run int) {
			require.Equal(t, int64(500), balance(c, []string{"12-71", "12-72"}[run], "uguild.0-71"))
		},
		"SubstationFleetDepotConnect": func(c sdk.Context, run int) {
			require.Equal(t, "4-1", depot(c, []string{"12-71", "12-72"}[run]).Depot.SubstationId)
		},
		"SubstationUpdateConnectionCapacityMaximum": func(c sdk.Context, _ int) {
			require.Equal(t, uint64(1500000), k.GetGridAttribute(c, keeperlib.GetGridAttributeIDByObjectId(types.GridAttributeType_connectionCapacityMaximum, "4-1")))
		},
		"FleetDepotUpdateListing": func(c sdk.Context, run int) {
			row := depot(c, []string{"12-71", "12-72"}[run]).Depot.Listings[7]
			require.Equal(t, [][3]uint64{{90, 110, 5}, {0, 0, 5}}[run], [3]uint64{row.Bid, row.Ask, row.Maximum})
		},
		"FleetDepotSell": func(c sdk.Context, _ int) {
			_, found := k.GetStruct(c, "5-123")
			require.False(t, found)
			require.Equal(t, int64(200), balance(c, player.Id, "uguild.0-71"))
			require.Equal(t, uint64(3), stock(c, "12-71"))
		},
		"FleetDepotBuy": func(c sdk.Context, _ int) {
			fleet, _ := k.GetFleet(c, player.FleetId)
			require.Equal(t, "5-124", fleet.Land[0])
			require.Equal(t, int64(90), balance(c, player.Id, "uguild.0-71"))
		},
		"FleetDepotImport": func(c sdk.Context, _ int) {
			require.Equal(t, []uint64{0, 2}, []uint64{stock(c, "12-71"), stock(c, "12-72")})
			require.Equal(t, int64(280), balance(c, "12-72", "uguild.0-71"))
		},
		"FleetDepotSabotage": func(c sdk.Context, _ int) { require.Zero(t, stock(c, "12-74")) },
		"SubstationFleetDepotDisconnect": func(c sdk.Context, _ int) {
			require.Empty(t, depot(c, "12-71").Depot.SubstationId)
		},
		"GuildUpdateRankPurchase": func(c sdk.Context, _ int) {
			guild, _ := k.GetGuild(c, "0-71")
			require.True(t, guild.JoinByRankPurchaseEnabled)
			require.Equal(t, uint64(10), guild.RankPurchaseBasePrice)
		},
		"GuildMembershipJoinByRankPurchase": func(c sdk.Context, _ int) {
			joined, _ := k.GetPlayer(c, player.Id)
			require.Equal(t, "0-73", joined.GuildId)
			require.Equal(t, uint64(4), joined.GuildRank)
		},
		"GuildRankPurchase": func(c sdk.Context, _ int) {
			ranked, _ := k.GetPlayer(c, player.Id)
			require.Equal(t, uint64(3), ranked.GuildRank)
			require.Less(t, balance(c, player.Id, "uguild.0-73"), int64(100))
		},
		"ProviderCreate": func(c sdk.Context, _ int) {
			provider, found := k.GetProvider(c, "10-5")
			require.True(t, found)
			require.Equal(t, uint64(1000), provider.RateCapacity)
		},
		"AgreementOpen": func(c sdk.Context, _ int) {
			agreement, found := k.GetAgreement(c, "11-9")
			require.True(t, found)
			require.Equal(t, uint64(2000), agreement.Capacity)
		},
		"AgreementCapacityIncrease": func(c sdk.Context, _ int) {
			agreement, _ := k.GetAgreement(c, "11-9")
			require.Equal(t, uint64(3000), agreement.Capacity)
		},
		"AgreementCapacityDecrease": func(c sdk.Context, _ int) {
			agreement, _ := k.GetAgreement(c, "11-9")
			require.Equal(t, uint64(2000), agreement.Capacity)
		},
		"ProviderDelete": func(c sdk.Context, _ int) {
			_, found := k.GetProvider(c, "10-5")
			require.False(t, found)
		},
		"ProviderRecoverBalance": func(c sdk.Context, _ int) {
			require.True(t, a.BankKeeper.GetAllBalances(c, keeperlib.GetProviderEarningsPoolLocation("10-4")).IsZero())
			_, pending := k.GetProviderRecovery(c, "10-4")
			require.False(t, pending)
		},
		"AddressRevoke": func(c sdk.Context, _ int) {
			require.Zero(t, k.GetPlayerIndexFromAddress(c, revoked.String()))
			require.True(t, a.BankKeeper.GetAllBalances(c, revoked).IsZero())
		},
		"VaultIBCTransfer": func(c sdk.Context, _ int) {
			require.NotEmpty(t, a.IBCKeeper.ChannelKeeper.GetPacketCommitment(c, transfertypes.PortID, "channel-0", 1))
			require.Zero(t, balance(c, player.Id, voucher.IBCDenom()))
		},
	}
	permission := func(want types.Permission) func(sdk.Context, int) {
		return func(c sdk.Context, _ int) {
			require.Equal(t, want, k.GetPermissionsByBytes(c, keeperlib.GetObjectPermissionIDBytes("12-71", "1-43")))
		}
	}
	checks["PermissionGrantOnObject"] = permission(types.PermTokenTransfer)
	checks["PermissionSetOnObject"] = permission(types.PermSubstationConnection)
	checks["PermissionRevokeOnObject"] = permission(0)

	playClientStory(t, a, ctx, key, "client_market_messages.json", checks)
}
