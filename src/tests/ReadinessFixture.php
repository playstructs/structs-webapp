<?php

namespace App\Tests;

use Doctrine\DBAL\Connection;

/** Synthetic block evidence for API fixtures, not a writer-ingestion test. */
class ReadinessFixture
{
    private const MODELS = "('inventory'),('guild_bank'),('leaderboard_player'),('leaderboard_guild'),
        ('leaderboard_reactor'),('leaderboard_provider'),('leaderboard_substation'),('work')";

    /**
     * Records everything structs.api_readiness() needs to report a complete
     * v0.24.0 block for the sync cursor the caller has already written.
     */
    public static function economyCoverage(Connection $db): void
    {
        if (!$db->isTransactionActive()) {
            throw new \LogicException('Readiness fixtures require an enclosing test transaction');
        }
        $db->executeStatement("UPDATE sync_state.sync_cursor SET last_block_hash=repeat('A',64)");
        $db->executeStatement('DELETE FROM sync_state.economy_contract');
        $db->executeStatement("INSERT INTO sync_state.economy_contract(chain_id,contract,activation_height,last_height,last_block_hash)
            SELECT chain_id,'events-v022-1',3353000,last_height,last_block_hash
            FROM sync_state.sync_cursor WHERE chain_id='structstestnet-111' AND last_height>=3353000");
        $db->executeStatement('DELETE FROM sync_state.v024_contract');
        $db->executeStatement("INSERT INTO sync_state.v024_contract(chain_id,activation_height,activation_hash,last_height,last_block_hash)
            SELECT chain_id,4796000,repeat('A',64),last_height,last_block_hash
            FROM sync_state.sync_cursor WHERE chain_id='structstestnet-111' AND last_height>=4796000");
        $db->executeStatement("INSERT INTO sync_state.v024_event
            (chain_id,block_height,block_hash,block_time,phase,tx_index,msg_index,event_index,event_type,payload)
            VALUES('structstestnet-111',4796000,repeat('A',64),'2026-10-29T12:00:00Z',0,-1,-1,0,
                'structs.structs.EventProductionDay','{}') ON CONFLICT DO NOTHING");
        $db->executeStatement("INSERT INTO structs.struct_type(id,type,build_difficulty) VALUES(1,'Command Ship',160)
            ON CONFLICT(id) DO UPDATE SET type=EXCLUDED.type,build_difficulty=EXCLUDED.build_difficulty");
        $db->executeStatement('DELETE FROM structs.production_clock');
        $db->executeStatement("INSERT INTO structs.production_clock
            SELECT true,chain_id,last_height,last_block_time,20000,1,86400,3,6,1,0
            FROM sync_state.sync_cursor WHERE chain_id='structstestnet-111' AND last_height>=4796000");
        // The caller owns the inventory row; the other projections just keep up.
        $db->executeStatement("INSERT INTO structs.api_refresh_state(model,source_height,source_time,inventory_authority)
            SELECT m.model,c.last_height,c.last_block_time,'ledger'
            FROM sync_state.sync_cursor c CROSS JOIN (VALUES " . self::MODELS . ") m(model)
            WHERE m.model<>'inventory'
            ON CONFLICT(model) DO UPDATE SET source_height=EXCLUDED.source_height,source_time=EXCLUDED.source_time");
    }
}
