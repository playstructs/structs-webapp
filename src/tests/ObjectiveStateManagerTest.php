<?php

use App\Entity\Player;
use App\Manager\ObjectiveStateManager;
use App\Tests\ApiManagerTestCase;
use App\Util\ObjectiveStateMerger;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

class ObjectiveStateManagerTest extends ApiManagerTestCase
{
    public function testGetStateWithoutARowReturnsTheEmptyDocument(): void
    {
        $params = null;
        $connection = $this->createMock(Connection::class);
        $connection->expects($this->once())
            ->method('fetchAssociative')
            ->willReturnCallback(function (string $sql, array $bound) use (&$params) {
                $params = $bound;
                return false;
            });

        $response = $this->manager($connection)->getState($this->getRequest('1-101'), $this->securityFor('1-101'));
        $body = $this->body($response);

        $this->assertSame(Response::HTTP_OK, $response->getStatusCode());
        $this->assertSame(['player_id' => '1-101'], $params);
        $this->assertSame(['e' => 0, 'v' => 1], $body['data']['state']);
        $this->assertSame(0, $body['data']['revision']);
    }

    public function testGetStateReturnsEmptyMapsAsObjects(): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->method('fetchAssociative')->willReturn([
            'state' => '{"v": 1, "e": 0, "o": {}, "s": {"intro": 1764599000000}}',
            'revision' => 4,
        ]);

        $response = $this->manager($connection)->getState($this->getRequest('1-101'), $this->securityFor('1-101'));

        $this->assertStringContainsString('"o":{}', $response->getContent());
        $this->assertSame(4, $this->body($response)['data']['revision']);
    }

    /**
     * @dataProvider invalidBodyProvider
     */
    public function testPutStateRejectsABodyWithoutAStateObject(string $content): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->expects($this->never())->method('transactional');

        $request = Request::create('/api/player/objective-state', 'PUT', [], [], [], [], $content);
        $response = $this->manager($connection)->putState($request, $this->securityFor('1-101'));

        $this->assertSame(Response::HTTP_BAD_REQUEST, $response->getStatusCode());
        $this->assertArrayHasKey('state_required', $this->body($response)['errors']);
    }

    public static function invalidBodyProvider(): array
    {
        return [
            'not json' => ['not json'],
            'no state' => ['{"player_id": "1-101"}'],
            'state is a list' => ['{"state": [1, 2]}'],
            'state is a string' => ['{"state": "x"}'],
        ];
    }

    /**
     * The row written is always the session player's, the stored and posted documents
     * are merged (earliest timestamp wins), and the revision moves with the change.
     */
    public function testPutStateMergesIntoTheSessionPlayersRow(): void
    {
        $statements = [];
        $connection = $this->transactionalConnection(
            ['state' => '{"v":1,"e":0,"s":{"intro":1764599000000}}', 'revision' => 2],
            $statements
        );

        $request = $this->putRequest([
            'player_id' => '1-999',
            'state' => ['v' => 1, 'e' => 0, 's' => ['intro' => 1764599500000, 'fact.mined' => 1764650000000]],
        ]);
        $response = $this->manager($connection)->putState($request, $this->securityFor('1-101'));
        $body = $this->body($response);

        $this->assertSame(Response::HTTP_OK, $response->getStatusCode());
        $this->assertCount(2, $statements, 'INSERT then UPDATE');
        $this->assertStringContainsString('ON CONFLICT (player_id) DO NOTHING', $statements[0]['sql']);
        $this->assertSame('1-101', $statements[0]['params']['player_id']);
        $this->assertStringContainsString('revision = revision + 1', $statements[1]['sql']);
        $this->assertSame('1-101', $statements[1]['params']['player_id']);
        $this->assertSame(
            '{"e":0,"s":{"fact.mined":1764650000000,"intro":1764599000000},"v":1}',
            $statements[1]['params']['state']
        );
        $this->assertSame(3, $body['data']['revision']);
        $this->assertSame(1764599000000, $body['data']['state']['s']['intro']);
    }

    public function testPutStateWithNothingNewDoesNotUpdate(): void
    {
        $statements = [];
        $connection = $this->transactionalConnection(
            ['state' => '{"v":1,"e":0,"s":{"intro":1764599000000}}', 'revision' => 2],
            $statements
        );

        $request = $this->putRequest(['state' => ['v' => 1, 'e' => 0, 's' => ['intro' => 1764599900000]]]);
        $response = $this->manager($connection)->putState($request, $this->securityFor('1-101'));

        $this->assertSame(Response::HTTP_OK, $response->getStatusCode());
        $this->assertCount(1, $statements, 'INSERT only');
        $this->assertSame(2, $this->body($response)['data']['revision']);
    }

    /** A device clock a year ahead is clamped, not rejected, so the device keeps syncing. */
    public function testPutStateClampsAFutureClockInsteadOfRejecting(): void
    {
        $statements = [];
        $connection = $this->transactionalConnection(['state' => '{"v":1,"e":0}', 'revision' => 0], $statements);

        $farFuture = (int) floor(microtime(true) * 1000) + 365 * 86400000;
        $request = $this->putRequest(['state' => ['v' => 1, 'e' => 0, 's' => ['intro' => $farFuture]]]);
        $response = $this->manager($connection)->putState($request, $this->securityFor('1-101'));

        $this->assertSame(Response::HTTP_OK, $response->getStatusCode());
        $this->assertLessThan($farFuture, $this->body($response)['data']['state']['s']['intro']);
    }

    public function testPutStateRejectsAnOversizedDocument(): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->expects($this->never())->method('transactional');

        $sequences = [];
        for ($i = 0; $i < 1200; $i++) {
            $sequences["seq-{$i}-padding-to-make-this-key-long"] = 1764600000000;
        }
        $request = $this->putRequest(['state' => ['v' => 1, 'e' => 0, 's' => $sequences]]);
        $response = $this->manager($connection)->putState($request, $this->securityFor('1-101'));

        $this->assertSame(Response::HTTP_REQUEST_ENTITY_TOO_LARGE, $response->getStatusCode());
    }

    public function testFactsReadFirstOccurrencesForTheSessionPlayer(): void
    {
        $factsSql = null;
        $structSql = null;
        $connection = $this->createMock(Connection::class);
        $connection->method('fetchAssociative')
            ->willReturnCallback(function (string $sql, array $params) use (&$factsSql) {
                $factsSql = $sql;
                $this->assertSame(['player_id' => '1-101'], $params);
                return ['mined' => '1764600000000', 'refined' => null, 'seized' => null, 'reactor_infused' => '1764700000000'];
            });
        $connection->method('fetchAllAssociative')
            ->willReturnCallback(function (string $sql, array $params) use (&$structSql) {
                $structSql = $sql;
                $this->assertSame(['player_id' => '1-101', 'built' => 2], $params);
                return [
                    ['struct_type' => 'Command Ship', 'first_at' => '1764500000000'],
                    ['struct_type' => 'Ore Extractor', 'first_at' => '1764550000000'],
                ];
            });

        $response = $this->manager($connection)->getFacts($this->getRequest('1-101'), $this->securityFor('1-101'));
        $data = $this->body($response)['data'];

        $this->assertSame(Response::HTTP_OK, $response->getStatusCode());
        $this->assertSame(1764600000000, $data['mined']);
        $this->assertNull($data['refined']);
        $this->assertNull($data['seized']);
        $this->assertSame(1764700000000, $data['reactor_infused']);
        $this->assertSame(['Command Ship' => 1764500000000, 'Ore Extractor' => 1764550000000], $data['struct_types']);

        $this->assertStringContainsString("FROM asset_owner WHERE owner_type = 'player' AND owner_id = :player_id", $factsSql);
        $this->assertStringContainsString("l.counterparty LIKE 'structsvaloper%'", $factsSql);
        $this->assertStringContainsString("l.action = 'seized' AND l.direction = 'credit'", $factsSql);
        $this->assertStringContainsString('WHERE s.owner = :player_id', $structSql);
        // A struct exists from the moment its build starts: only finished builds count.
        $this->assertStringContainsString("status.attribute_type = 'status'", $structSql);
        $this->assertStringContainsString('(status.val::bigint & :built) <> 0', $structSql);
    }

    public function testFactsWithNoStructsReturnAnEmptyObject(): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->method('fetchAssociative')->willReturn(['mined' => null, 'refined' => null, 'seized' => null, 'reactor_infused' => null]);
        $connection->method('fetchAllAssociative')->willReturn([]);

        $response = $this->manager($connection)->getFacts($this->getRequest('1-101'), $this->securityFor('1-101'));

        $this->assertStringContainsString('"struct_types":{}', $response->getContent());
    }

    /**
     * A page and the session can come apart (another account signed in from a second tab),
     * and one player's review merged into another's can't be taken out again.
     */
    public function testARequestThatNamesAnotherPlayerIsRefusedUnread(): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->expects($this->never())->method($this->anything());
        $manager = $this->manager($connection);
        $security = $this->securityFor('1-202');
        $put = $this->putRequest(['state' => ['v' => 1, 'e' => 0, 's' => ['arrival' => 1764599000000]]]);
        $put->query->set('player_id', '1-101');

        foreach ([
            $manager->getState($this->getRequest('1-101'), $security),
            $manager->getFacts($this->getRequest('1-101'), $security),
            $manager->putState($put, $security),
        ] as $response) {
            $this->assertSame(Response::HTTP_CONFLICT, $response->getStatusCode());
            $this->assertFalse($this->body($response)['success']);
            $this->assertArrayHasKey('player_mismatch', $this->body($response)['errors']);
        }
    }

    private function getRequest(string $playerId): Request
    {
        return Request::create("/api/player/objective-state?player_id=$playerId");
    }

    private function manager(Connection $connection): ObjectiveStateManager
    {
        return new ObjectiveStateManager($this->entityManager($connection));
    }

    /**
     * A connection whose transactional() runs the callback against itself, returning
     * the given row for the locked read and recording every executeStatement.
     */
    private function transactionalConnection(array $storedRow, array &$statements): Connection
    {
        $connection = $this->createMock(Connection::class);
        $connection->method('transactional')->willReturnCallback(fn (Closure $work) => $work($connection));
        $connection->method('fetchAssociative')
            ->willReturnCallback(function (string $sql) use ($storedRow) {
                $this->assertStringContainsString('FOR UPDATE', $sql);
                return $storedRow;
            });
        $connection->method('executeStatement')
            ->willReturnCallback(function (string $sql, array $params) use (&$statements) {
                $statements[] = ['sql' => $sql, 'params' => $params];
                return 1;
            });

        return $connection;
    }

    private function putRequest(array $body): Request
    {
        return Request::create('/api/player/objective-state', 'PUT', [], [], [], [], json_encode($body));
    }

    private function body(Response $response): array
    {
        return json_decode($response->getContent(), true);
    }

    private function securityFor(string $playerId): Security
    {
        $player = $this->createStub(Player::class);
        $player->method('getId')->willReturn($playerId);

        $security = $this->createStub(Security::class);
        $security->method('getUser')->willReturn($player);

        return $security;
    }
}
