<?php

namespace App\Tests;

use App\Manager\StructManager;
use Doctrine\DBAL\DriverManager;

/**
 * The chain frees a destroyed struct's slot at the start of the block
 * STRUCT_SWEEP_DELAY (5) blocks later, when a replacement can already take it.
 */
class StructSweepDatabaseTest extends ApiManagerTestCase
{
    public function testWreckIsGoneInTheBlockItsSlotIsFreed(): void
    {
        $url = getenv('INTEGRATION_DATABASE_URL');
        if (!$url) {
            $this->markTestSkipped('Requires the disposable Sqitch database');
        }
        $db = DriverManager::getConnection(['url' => $url]);
        $db->beginTransaction();
        try {
            $db->executeStatement('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
            $db->executeStatement("INSERT INTO structs.struct_type(id,category) VALUES (990950,'fleet')");
            $db->executeStatement("INSERT INTO structs.struct(id,index,type,owner,location_type,location_id,operating_ambit,slot,is_destroyed,destroyed_block)
                VALUES ('5-990950',990950,990950,'1-990950','fleet','9-990950','space',0,true,4796001),
                       ('5-990951',990951,990950,'1-990950','fleet','9-990950','space',0,false,NULL)");

            $this->assertSame([true, ['5-990950', '5-990951']], $this->readAt($db, 4796005));
            $this->assertSame([false, ['5-990951']], $this->readAt($db, 4796006));
        } finally {
            $db->rollBack();
            $db->close();
        }
    }

    /**
     * @return array{bool, string[]} whether the wreck can be read alone, then the ids its owner's list holds
     */
    private function readAt(\Doctrine\DBAL\Connection $db, int $height): array
    {
        $db->executeStatement('DELETE FROM structs.current_block');
        $db->executeStatement("INSERT INTO structs.current_block(chain,height,updated_at) VALUES ('structstestnet-111',$height,NOW())");
        $db->executeStatement('SET LOCAL ROLE structs_webapp');
        $db->executeStatement('SET LOCAL search_path=cache,public,structs');
        $structs = new StructManager($this->entityManager($db), $this->validator());
        $one = json_decode($structs->getStruct('5-990950')->getContent(), true)['data'];
        $listed = json_decode($structs->getStructsByPlayerId('1-990950')->getContent(), true)['data'];
        $db->executeStatement('RESET ROLE');
        $db->executeStatement('RESET search_path');
        $ids = array_column($listed, 'id');
        sort($ids);

        return [!empty($one), $ids];
    }
}
