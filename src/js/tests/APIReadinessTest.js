import {toBech32} from "@cosmjs/encoding";
import {DTest, DTestSuite} from "../framework/DTestFramework";
import {GuildAPIResponseFactory} from "../factories/GuildAPIResponseFactory";
import {PlayerFactory} from "../factories/PlayerFactory";
import {InfusionFactory} from "../factories/InfusionFactory";
import {CHAIN} from "../constants/ChainConstants";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {TaskManager} from "../managers/TaskManager";
import {KeyPlayer} from "../models/KeyPlayer";
import {validateSigningSnapshot} from "../util/ChainProtocol";
import {transferLimit} from "../util/TransferLimit";

export class APIReadinessTest extends DTestSuite {
  constructor() {
    super('APIReadinessTest');
  }

  /**
   * Metadata from an indexer that is complete at its own height but 30 blocks behind the chain.
   *
   * @param {string} model
   * @return {object}
   */
  static catchingUpMeta(model) {
    return {
      height: '4796100', indexed_height: '4796100', observed_tip: '4796130',
      chain_id: CHAIN.ID, protocol: CHAIN.PROTOCOL, observed_protocol: CHAIN.PROTOCOL,
      activation_height: CHAIN.UPGRADE_HEIGHT, api_contract: CHAIN.API_CONTRACT,
      cache_epoch: `${CHAIN.API_CONTRACT}:${CHAIN.PROTOCOL}`, inventory_authority: 'current-claims-v1',
      required_models: [model], models: {[model]: {ready: true, height: '4796100'}},
      data_ready: true, transaction_ready: false
    };
  }

  /**
   * @param {function} action
   * @return {boolean}
   */
  static throws(action) {
    try {
      action();
      return false;
    } catch {
      return true;
    }
  }

  preservesUnavailableMetadataTest = new DTest('preservesUnavailableMetadataTest', function() {
    const meta = {height: null, indexed_height: '4796000', protocol: 'v0.24.0', data_ready: false};
    const response = new GuildAPIResponseFactory().make({success: true, errors: [], data: [], meta, total: 0});
    this.assertEquals(response.meta, meta);
    this.assertEquals(response.meta.height, null);
    this.assertEquals(response.meta.data_ready, false);
    this.assertEquals(response.total, 0);
    const legacy = new GuildAPIResponseFactory().make({success: true, errors: [], data: []});
    this.assertEquals(legacy.meta, null);
  });

  preservesRawGridValuesBeforeDisplayConversionTest = new DTest('preservesRawGridValuesBeforeDisplayConversionTest', function() {
    const raw = '18446744073709551615';
    const meta = {height: '4796000', protocol: 'v0.24.0', data_ready: true};
    const player = new PlayerFactory().make({load: raw, structs_load: '0', capacity: raw,
      connection_capacity: raw, ore: '9007199254740993', pfp_client_render_attributes: null}, meta);
    this.assertEquals(player.capacity_p, raw);
    this.assertEquals(player.load_p, raw);
    this.assertEquals(player.connection_capacity_p, raw);
    this.assertEquals(player.ore_p, '9007199254740993');
    this.assertEquals(player.snapshot_meta, meta);
    this.assertEquals(typeof player.capacity, 'number');
    const restored = JSON.parse(JSON.stringify(player));
    this.assertEquals(restored.capacity_p, raw);
    this.assertEquals(restored.snapshot_meta.height, '4796000');
  });

  preservesExactReactorPositionsAndUnknownTest = new DTest('preservesExactReactorPositionsAndUnknownTest', function() {
    const meta = {height: '4796000', protocol: 'v0.24.0', data_ready: true};
    const raw = {fuel_p: '18446744073709551616', defusing_p: null, power_p: '3', owner_power_p: '1',
      positions_meta: {complete: false}, positions: [{address: 'vault', is_vault: true, fuel_p: '18446744073709551616'}]};
    const infusion = new InfusionFactory().make(raw, meta);
    this.assertEquals(infusion.snapshot_meta, meta);
    this.assertEquals(infusion.fuel_p, raw.fuel_p);
    this.assertEquals(infusion.defusing_p, null);
    this.assertEquals(infusion.owner_power_p, '1');
    this.assertEquals(infusion.positions_meta.complete, false);
    const restored = new InfusionFactory().make(JSON.parse(JSON.stringify(infusion)));
    this.assertEquals(restored.snapshot_meta.height, '4796000');
    this.assertEquals(restored.positions[0].fuel_p, raw.fuel_p);
    this.assertEquals(new InfusionFactory().make(null, meta).snapshot_meta, meta);
  });

  // Balances stay on screen while the indexer catches up, but cannot be spent.
  fundsShowWhileIndexerCatchesUpTest = new DTest('fundsShowWhileIndexerCatchesUpTest', function(params) {
    const meta = {...APIReadinessTest.catchingUpMeta('inventory'), data_ready: params.dataReady};
    const player = {
      id: '1-1', snapshot_meta: meta, vault_address: toBech32('structs', new Uint8Array(20).fill(1)),
      spendable_alpha_p: '5000000', available_alpha_p: '5000000',
      funds_meta: {ready: params.fundsReady, height: meta.height, provisioned: true}
    };
    const keyPlayer = new KeyPlayer(PLAYER_TYPES.PLAYER, false);
    keyPlayer.id = '1-1';
    keyPlayer.player = {id: '1-1'};

    this.assertEquals(keyPlayer.setFunds(player, '4796100'), params.shown);
    this.assertEquals(keyPlayer.alphaSnapshot?.alpha ?? null, params.shown ? '5' : null);
    this.assertEquals(
      APIReadinessTest.throws(() => validateSigningSnapshot(meta, {chainId: CHAIN.ID, height: '4796130'}, ['inventory'])),
      true
    );
    this.assertEquals(APIReadinessTest.throws(() => transferLimit(player, '1-1', '4796130')), true);
  }, function() {
    return [
      {dataReady: true, fundsReady: true, shown: true},
      {dataReady: false, fundsReady: true, shown: false},
      {dataReady: true, fundsReady: false, shown: false}
    ];
  });

  // A proof can commit 30 blocks past the indexer. Work read before then is
  // refused and asked for again, without being reported as a fault.
  workWaitsQuietlyForIndexerTest = new DTest('workWaitsQuietlyForIndexerTest', async function() {
    const work = Object.assign([], {snapshot_meta: APIReadinessTest.catchingUpMeta('work')});
    let response = () => Promise.resolve(work);
    // Only what the lookup touches, so no listeners or timers are left behind.
    const taskManager = Object.assign(Object.create(TaskManager.prototype), {
      gameState: {
        currentBlockHeight: 4796100, currentBlockTime: null,
        signingAccount: {address: 'a'}, keyPlayers: {[PLAYER_TYPES.PLAYER]: {id: '1-1'}}
      },
      guildAPI: {getWorkByPlayerId: () => response()},
      processes: {}, workSession: 0, work_request: null, outstanding_work_lookup: null,
      workSnapshot: null, workHeightFloor: 4796130n, proofRetryNeeded: false
    });
    const warnings = [];
    const warn = console.warn;
    // Other suites' task managers run meanwhile and log failures of their own.
    console.warn = (...args) => {
      const message = args[1]?.message;
      if (message === 'Work snapshot is older than the current state' || message === 'work lookup offline') {
        warnings.push(message);
      } else {
        warn(...args);
      }
    };
    try {
      await taskManager.lookUpWork();
      const waiting = {retry: taskManager.proofRetryNeeded, warnings: warnings.length};

      taskManager.proofRetryNeeded = false;
      taskManager.workHeightFloor = 4796100n;
      await taskManager.lookUpWork();
      const caughtUp = {retry: taskManager.proofRetryNeeded, height: taskManager.workSnapshot?.height};

      response = () => Promise.reject(new Error('work lookup offline'));
      await taskManager.lookUpWork();

      this.assertEquals(waiting.retry, true);
      this.assertEquals(waiting.warnings, 0);
      this.assertEquals(caughtUp.retry, false);
      this.assertEquals(caughtUp.height, '4796100');
      this.assertEquals(warnings.length, 1);
    } finally {
      console.warn = warn;
    }
  });
}
