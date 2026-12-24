<?php

use App\Entity\Player;
use App\Manager\ObjectiveStateManager;
use App\Tests\ApiManagerTestCase;
use Doctrine\DBAL\DriverManager;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\Request;

/**
 * Runs the objective state manager against the real schema as structs_webapp,
 * inside a transaction that is rolled back.
 */
class ObjectiveStateDatabaseTest extends ApiManagerTestCase
{
    public function testStateIsCreatedMergedAndNeverDeletedByTheWebappRole(): void
    {
        if (!$url = getenv('INTEGRATION_DATABASE_URL')) {
            $this->markTestSkipped('Requires the disposable Sqitch database');
        }
        $db = DriverManager::getConnection(['url' => $url]);
        if ($db->fetchOne("SELECT to_regclass('structs.player_objective_state')") === null) {
            $this->markTestSkipped('The disposable database predates table-player-objective-state-20261201');
        }

        $db->beginTransaction();
        try {
            $db->executeStatement('SET LOCAL search_path=cache,public,structs');
            $db->executeStatement('SET LOCAL ROLE structs_webapp');

            $manager = new ObjectiveStateManager($this->entityManager($db));
            $security = $this->security('1-990971');

            $empty = json_decode($manager->getState(new Request(), $security)->getContent(), true);
            $this->assertSame(0, $empty['data']['revision']);

            $first = $manager->putState($this->put(['s' => ['intro' => 1764599000000]]), $security);
            $this->assertSame(1, json_decode($first->getContent(), true)['data']['revision']);

            $second = $manager->putState($this->put(['s' => ['intro' => 1764599500000, 'fact.mined' => 1764650000000]]), $security);
            $secondBody = json_decode($second->getContent(), true);
            $this->assertSame(2, $secondBody['data']['revision']);
            $this->assertSame(1764599000000, $secondBody['data']['state']['s']['intro']);

            $unchanged = $manager->putState($this->put(['s' => ['intro' => 1764599900000]]), $security);
            $this->assertSame(2, json_decode($unchanged->getContent(), true)['data']['revision']);

            $this->assertSame(
                1764650000000,
                (int) $db->fetchOne("SELECT (state->'s'->>'fact.mined')::bigint FROM player_objective_state WHERE player_id = '1-990971'")
            );

            $facts = json_decode($manager->getFacts(new Request(), $security)->getContent(), true);
            $this->assertTrue($facts['success']);
            $this->assertNull($facts['data']['mined']);

            $inheritsSuperuser = (bool) $db->fetchOne(
                "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolsuper AND pg_has_role(current_user, oid, 'member'))"
            );
            if ($inheritsSuperuser) {
                return; // A development role set up as a superuser member can always delete.
            }

            $db->executeStatement('SAVEPOINT before_delete');
            try {
                $db->executeStatement("DELETE FROM player_objective_state WHERE player_id = '1-990971'");
                $this->fail('structs_webapp must not delete objective state');
            } catch (\Doctrine\DBAL\Exception $expected) {
                $this->assertStringContainsString('permission denied', $expected->getMessage());
                $db->executeStatement('ROLLBACK TO SAVEPOINT before_delete');
            }
        } finally {
            $db->rollBack();
        }
    }

    public function testFactsCountOnlyStructsThatFinishedBuilding(): void
    {
        if (!$url = getenv('INTEGRATION_DATABASE_URL')) {
            $this->markTestSkipped('Requires the disposable Sqitch database');
        }
        $db = DriverManager::getConnection(['url' => $url]);

        $db->beginTransaction();
        try {
            $db->executeStatement('SET LOCAL search_path=cache,public,structs');
            $tank = 990971;
            $extractor = 990972;
            // The chain's own catalog may or may not be loaded.
            $db->executeStatement("DELETE FROM struct_type WHERE type IN ('Tank', 'Ore Extractor')");
            $db->executeStatement(
                "INSERT INTO struct_type (id, type) VALUES (:tank, 'Tank'), (:extractor, 'Ore Extractor')",
                ['tank' => $tank, 'extractor' => $extractor]
            );
            $finishedAt = '2026-11-01T00:00:00Z';

            // A Tank that finished building and was later destroyed (status keeps BUILT),
            // and an Ore Extractor whose build was only started (MATERIALIZED, not BUILT).
            $db->executeStatement(
                "INSERT INTO struct (id, type, owner, created_at, is_destroyed) VALUES
                   ('5-990971001', :tank, '1-990972', :finished_at, true),
                   ('5-990971002', :extractor, '1-990972', '2026-11-02T00:00:00Z', false)",
                ['tank' => $tank, 'extractor' => $extractor, 'finished_at' => $finishedAt]
            );
            $db->executeStatement(
                "INSERT INTO struct_attribute (id, object_id, object_type, sub_index, attribute_type, val) VALUES
                   ('1-5-990971001', '5-990971001', 'struct', 0, 'status', 7 | 32),
                   ('1-5-990971002', '5-990971002', 'struct', 0, 'status', 1)"
            );

            $db->executeStatement('SET LOCAL ROLE structs_webapp');
            $manager = new ObjectiveStateManager($this->entityManager($db));
            $facts = json_decode($manager->getFacts(new Request(), $this->security('1-990972'))->getContent(), true);

            $this->assertSame(['Tank' => strtotime($finishedAt) * 1000], $facts['data']['struct_types']);
        } finally {
            $db->rollBack();
        }
    }

    private function put(array $state): Request
    {
        return Request::create(
            '/api/player/objective-state',
            'PUT',
            [],
            [],
            [],
            [],
            json_encode(['state' => ['v' => 1, 'e' => 0] + $state])
        );
    }

    private function security(string $id): Security
    {
        $player = new Player();
        $player->setId($id);
        $security = $this->createStub(Security::class);
        $security->method('getUser')->willReturn($player);

        return $security;
    }
}
