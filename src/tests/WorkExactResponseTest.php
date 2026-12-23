<?php

use App\Manager\WorkManager;
use App\Manager\PlayerManager;
use App\Manager\StructManager;
use App\Manager\TableReadManager;
use App\Tests\ApiManagerTestCase;
use Doctrine\DBAL\DriverManager;
use Symfony\Component\HttpFoundation\Response;

class WorkExactResponseTest extends ApiManagerTestCase
{
    public static function workValues(): array
    {
        return [['4795999', '2147483647'], ['2147483648', '9007199254740993'],
            ['9223372036854775808', '18446744073709551615']];
    }

    /** @dataProvider workValues */
    public function testAllWorkListsReturnExactDecimalStringsUnderRestrictedRole(string $start, string $difficulty): void
    {
        $url = getenv('INTEGRATION_DATABASE_URL');
        if (!$url) {
            $this->markTestSkipped('Requires the disposable Sqitch database');
        }
        $db = DriverManager::getConnection(['url' => $url]);
        $db->beginTransaction();
        try {
            $db->executeStatement('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
            $db->executeStatement("SELECT pg_advisory_xact_lock(hashtext('structs.api_work_refresh'))");
            $db->executeStatement("INSERT INTO structs.guild(id) VALUES('0-990970')");
            $db->executeStatement("INSERT INTO structs.player(id,guild_id,primary_address) VALUES('1-990970','0-990970','work-response-fixture')");
            $db->executeStatement('DELETE FROM structs.api_work');
            $db->executeStatement("INSERT INTO structs.api_work(object_id,player_id,target_id,category,block_start,
                difficulty_target,location_type,location_id,planet_id) VALUES
                ('5-990970','1-990970','5-990970','BUILD',:start,:difficulty,'planet','2-990970','2-990970')",
                ['start' => $start, 'difficulty' => $difficulty]);
            $db->executeStatement('INSERT INTO structs.struct_type(id,build_difficulty,ore_mining_difficulty,ore_refining_difficulty)
                VALUES (990970,:difficulty,:difficulty,:difficulty)', ['difficulty' => $difficulty]);
            $db->executeStatement('SET LOCAL ROLE structs_webapp');
            // SET ROLE does not apply the login role's configured search_path.
            $db->executeStatement('SET LOCAL search_path=cache,public,structs');
            $manager = new WorkManager($this->entityManager($db), $this->validator());
            foreach ([$manager->getWorkByGuildId('0-990970', 1), $manager->getAllWorkPaged(1)] as $response) {
                $payload = json_decode($response->getContent(), true);
                $this->assertSame(200, $response->getStatusCode());
                $this->assertSame($start, $payload['data'][0]['block_start']);
                $this->assertSame($difficulty, $payload['data'][0]['difficulty_target']);
                $this->assertArrayHasKey('meta', $payload);
            }
            $catalog = new StructManager($this->entityManager($db), $this->validator());
            $catalogPayload = json_decode($catalog->getAllStructTypes()->getContent(), true);
            $this->assertArrayHasKey('meta', $catalogPayload);
            $this->assertSame('structs-api-v022-1', $catalogPayload['meta']['api_contract']);
            $this->assertSame([], $catalogPayload['meta']['required_models']);
            $type = array_values(array_filter($catalogPayload['data'], static fn (array $row): bool => (int) $row['id'] === 990970))[0];
            foreach (['build_difficulty', 'ore_mining_difficulty', 'ore_refining_difficulty'] as $field) {
                $this->assertSame($difficulty, $type[$field]);
            }
            $empty = json_decode($manager->getAllWorkByPlayerId('1-990969')->getContent(), true);
            $this->assertSame([], $empty['data']);
            $this->assertArrayHasKey('meta', $empty);
        } finally {
            $db->rollBack();
            $db->close();
        }
    }

    /**
     * The challenge is structs-pg's fixed vector for this owner, planet and
     * struct on day 20756 (tests/v024-signer-work.sql).
     */
    public function testPlayerWorkAndProductionFollowTheDailyStep(): void
    {
        $url = getenv('INTEGRATION_DATABASE_URL');
        if (!$url) {
            $this->markTestSkipped('Requires the disposable Sqitch database');
        }
        $challenge = '2ef9ab5f60c7fa184f7eeb18bffc70ec1ef613ed6b8734121fc73e8d2a8ce9d1';
        $db = DriverManager::getConnection(['url' => $url]);
        $db->beginTransaction();
        try {
            $db->executeStatement('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
            $db->executeStatement("INSERT INTO structs.struct_type(id,category,planetary_mining,passive_draw_p) VALUES (990940,'planet','oreMiningRig',10)");
            $db->executeStatement("INSERT INTO structs.planet(id,owner,status,map) VALUES ('2-990940','1-990940','active','{\"land\":[\"5-990940\"]}')");
            $db->executeStatement("INSERT INTO structs.player(id,primary_address,planet_id) VALUES('1-990940','production-fixture','2-990940')");
            $db->executeStatement("INSERT INTO structs.struct(id,index,type,owner,location_type,location_id,operating_ambit,slot,is_destroyed,created_at)
                VALUES ('5-990940',990940,990940,'1-990940','planet','2-990940','land',0,false,to_timestamp(20756 * 86400::bigint))");
            $db->executeStatement("INSERT INTO structs.struct_attribute(id,object_id,object_type,attribute_type,val)
                VALUES ('1-5-990940','5-990940','struct','status',7)");
            $db->executeStatement("INSERT INTO structs.grid(id,object_id,object_type,attribute_type,val)
                VALUES ('0-2-990940','2-990940','planet','ore',1)");
            $db->executeStatement('DELETE FROM structs.production_clock');
            $db->executeStatement("INSERT INTO structs.production_clock VALUES(true,'structstestnet-111',4796001,'2026-10-30T00:00:00Z',20756,1,86400,3,6,1,0)");
            $db->executeStatement("INSERT INTO structs.production_slot(player_id,kind,struct_id,planet_id,attempt,solved_day,has_solved,progress,
                    snapshot_load,source_height,job_day,start_height,start_seconds,start_nanos,draw,step,work,header,challenge,version)
                VALUES ('1-990940',1,'5-990940','2-990940',1,0,false,0,25010,4796000,20756,4796000,20756*86400::bigint,0,10,1,1,
                    decode(repeat('aa',32),'hex'),decode('$challenge','hex'),1)");

            $work = $this->read($db, static fn (WorkManager $manager) => $manager->getAllWorkByPlayerId('1-990940'));
            $this->assertCount(1, $work);
            $this->assertSame('MINE', $work[0]['category']);
            $this->assertSame($challenge, $work[0]['challenge']);
            $this->assertSame('18446744073709551615', $work[0]['score_limit']);
            $this->assertSame('4796001', $work[0]['first_legal_height']);
            $this->assertSame((string) (20757 * 86400), $work[0]['deadline']);
            $this->assertNull($work[0]['work_range']);
            $this->assertSame('eligible', $work[0]['status']);

            $production = $this->production($db);
            $this->assertSame([3, 0, 1, true, false], [$production['required'], $production['progress'],
                $production['next_step'], $production['online'], $production['progress_reset']]);
            $this->assertSame('active', $production['activation_blocker']);
            $db->executeStatement("INSERT INTO structs.grid(id,object_id,object_type,attribute_type,val)
                VALUES ('4-1-990940','1-990940','player','structsLoad',25010)");
            $this->assertSame([[7, 7], 25010], $this->rig($db));
            $db->executeStatement("INSERT INTO structs.planet_attribute(id,object_id,object_type,attribute_type,val)
                VALUES ('14-2-990940','2-990940','planet','oreMiningActiveQuantity',1),('12-2-990940','2-990940','planet','blockStartOreMine',4796000)");
            $this->assertSame([[7, 7], [25010, 25010], [1, 1]], $this->tables($db));

            // Midnight leaves the stored status and power use as they were.
            $db->executeStatement('UPDATE structs.production_clock SET day=20757');
            $this->assertFalse($this->production($db)['online']);
            $this->assertSame([[3, 3], 25000], $this->rig($db));
            $this->assertSame([[3, 3], [25000, 25000], [0, 0]], $this->tables($db));
            $db->executeStatement('UPDATE structs.production_clock SET day=20756');

            $db->executeStatement("UPDATE structs.planet SET location_list_start='9-990941' WHERE id='2-990940'");
            $this->assertSame('under_raid', $this->production($db)['submission_blocker']);
            $db->executeStatement("UPDATE structs.planet SET location_list_start=NULL WHERE id='2-990940'");

            // Solved today: offline until the next window, with the step kept.
            $db->executeStatement("UPDATE structs.production_slot SET solved_day=20756,has_solved=true,progress=1,job_day=NULL,start_height=NULL,
                start_seconds=NULL,start_nanos=NULL,draw=NULL,step=NULL,work=NULL,header=NULL,challenge=NULL,version=NULL WHERE player_id='1-990940'");
            $db->executeStatement("UPDATE structs.struct_attribute SET val=3 WHERE id='1-5-990940'");
            $production = $this->production($db);
            $this->assertSame(['solved_today', 1, true, false, false], [$production['activation_blocker'], $production['progress'],
                $production['solved_today'], $production['progress_reset'], $production['run_complete']]);
            $this->assertSame([], $this->read($db, static fn (WorkManager $manager) => $manager->getAllWorkByPlayerId('1-990940')));

            // The next day keeps the streak, the day after loses it.
            $db->executeStatement('UPDATE structs.production_clock SET day=20757');
            $production = $this->production($db);
            $this->assertSame(['', 1, 2, false], [$production['activation_blocker'], $production['progress'],
                $production['next_step'], $production['progress_reset']]);
            $db->executeStatement('UPDATE structs.production_clock SET day=20758');
            $production = $this->production($db);
            $this->assertSame([0, 1, true], [$production['progress'], $production['next_step'], $production['progress_reset']]);

            // A replacement has no streak of its own to lose, before or after it is turned on.
            $db->executeStatement("UPDATE structs.production_slot SET struct_id='' WHERE player_id='1-990940'");
            $this->assertFalse($this->production($db)['progress_reset']);
            $db->executeStatement("UPDATE structs.production_slot SET struct_id='5-990940' WHERE player_id='1-990940'");
            $db->executeStatement("UPDATE structs.struct SET created_at=to_timestamp(20757 * 86400::bigint) WHERE id='5-990940'");
            $this->assertFalse($this->production($db)['progress_reset']);

            // Replaying the chain's history records an old rig as if it were new,
            // but keeps the blocks that its activity happened in.
            $db->executeStatement("INSERT INTO structs.ledger(time,address,amount_p,block_height,action,direction,denom) VALUES
                (to_timestamp(20757 * 86400::bigint - 1),'replay-fixture',1,4796500,'received','credit','ualpha'),
                (to_timestamp(20757 * 86400::bigint + 1),'replay-fixture',1,4796501,'received','credit','ualpha')");
            $activity = "INSERT INTO structs.planet_activity(time,seq,planet_id,category,detail,block_height)
                VALUES (to_timestamp(20758 * 86400::bigint),%d,'2-990940','struct_status','{\"struct_id\":\"%s\",\"status\":7}',%d)";
            $db->executeStatement(sprintf($activity, 990001, '5-990939', 4796000));
            $db->executeStatement(sprintf($activity, 990002, '5-990940', 4796501));
            $this->assertFalse($this->production($db)['progress_reset'], 'Another rig, or one built after that day');
            $db->executeStatement(sprintf($activity, 990003, '5-990940', 4796500));
            $this->assertTrue($this->production($db)['progress_reset']);
            $db->executeStatement("DELETE FROM structs.planet_activity WHERE planet_id='2-990940'");

            $db->executeStatement("UPDATE structs.struct SET created_at=to_timestamp(20756 * 86400::bigint) WHERE id='5-990940'");
            $this->assertTrue($this->production($db)['progress_reset']);

            // A run that paid out on its last day has no progress to lose. An
            // earlier payout belongs to an earlier run.
            $this->recordPayout($db, 20755);
            $this->assertTrue($this->production($db)['progress_reset']);
            $this->recordPayout($db, 20756);
            $this->assertFalse($this->production($db)['progress_reset']);

            // The rig that made the last step shows its finished run, but the one
            // that replaces it the same day has made none.
            $db->executeStatement('UPDATE structs.production_clock SET day=20756');
            $db->executeStatement("UPDATE structs.production_slot SET progress=0 WHERE player_id='1-990940'");
            $this->assertTrue($this->production($db)['run_complete']);
            $db->executeStatement("UPDATE structs.production_slot SET struct_id='' WHERE player_id='1-990940'");
            $production = $this->production($db);
            $this->assertSame([true, 0, false], [$production['solved_today'], $production['progress'], $production['run_complete']]);
        } finally {
            $db->rollBack();
            $db->close();
        }
    }

    /**
     * @return array{array{int, int}, int} the rig's status alone and in its owner's list, then the owner's power use
     */
    private function rig(\Doctrine\DBAL\Connection $db): array
    {
        $db->executeStatement('SET LOCAL ROLE structs_webapp');
        $db->executeStatement('SET LOCAL search_path=cache,public,structs');
        $structs = new StructManager($this->entityManager($db), $this->validator());
        $one = json_decode($structs->getStruct('5-990940')->getContent(), true)['data'];
        $listed = json_decode($structs->getStructsByPlayerId('1-990940')->getContent(), true)['data'];
        $players = new PlayerManager($this->entityManager($db), $this->validator());
        $player = json_decode($players->getPlayer('1-990940')->getContent(), true)['data'];
        $db->executeStatement('RESET ROLE');
        $db->executeStatement('RESET search_path');

        return [[(int) $one['status'], (int) $listed[0]['status']], (int) $player['structs_load']];
    }

    /**
     * @return array{array{int, int}, array{int, int}, array{int, int}} the rig's status, its owner's power use and its
     *     planet's active quantity from the table reads, by object then by attribute type
     */
    private function tables(\Doctrine\DBAL\Connection $db): array
    {
        $db->executeStatement('SET LOCAL ROLE structs_webapp');
        $db->executeStatement('SET LOCAL search_path=cache,public,structs');
        $manager = new TableReadManager($this->entityManager($db), $this->validator());
        $read = static function (Response $response, string $id): int {
            return (int) array_column(json_decode($response->getContent(), true)['data'], 'val', 'id')[$id];
        };
        $values = [
            [$read($manager->structAttributeByObject('5-990940', 1), '1-5-990940'),
                $read($manager->structAttributeByType('status', 1), '1-5-990940')],
            [$read($manager->gridByObject('1-990940', 1), '4-1-990940'),
                $read($manager->gridByAttributeType('structsLoad', 1), '4-1-990940')],
            [$read($manager->planetAttributeByObject('2-990940', 1), '14-2-990940'),
                $read($manager->planetAttributeByType('oreMiningActiveQuantity', 1), '14-2-990940')],
        ];
        $db->executeStatement('RESET ROLE');
        $db->executeStatement('RESET search_path');

        return $values;
    }

    private function recordPayout(\Doctrine\DBAL\Connection $db, int $day): void
    {
        $db->executeStatement("INSERT INTO structs.ledger(time,address,amount_p,block_height,action,direction,denom)
            VALUES(to_timestamp(:day * 86400::bigint + 60),'production-fixture',1000000,4796002,'mined','credit','ore')", ['day' => $day]);
    }

    private function production(\Doctrine\DBAL\Connection $db): array
    {
        $rows = $this->read($db, static fn (WorkManager $manager) => $manager->getProductionByPlayerId('1-990940'));
        $this->assertCount(1, $rows);

        return $rows[0];
    }

    /**
     * Reads as the restricted webapp role, then restores the fixture owner.
     */
    private function read(\Doctrine\DBAL\Connection $db, callable $query): array
    {
        $db->executeStatement('SET LOCAL ROLE structs_webapp');
        $db->executeStatement('SET LOCAL search_path=cache,public,structs');
        $response = $query(new WorkManager($this->entityManager($db), $this->validator()));
        $db->executeStatement('RESET ROLE');
        $db->executeStatement('RESET search_path');
        $this->assertSame(200, $response->getStatusCode());

        return json_decode($response->getContent(), true)['data'];
    }
}
