<?php declare(strict_types=1);

namespace App\Tests\Matrix;

use App\Controller\ChatRoomController;
use App\Manager\ChatRoomManager;
use App\Manager\SignatureValidationManager;
use App\Oidc\OidcConfig;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\Session\Session;
use Symfony\Component\HttpFoundation\Session\Storage\MockArraySessionStorage;

/**
 * Fleet and planet rooms are made for every guild this homeserver hosts, and
 * for no other.
 */
class ChatRoomHostingTest extends TestCase
{
    private int $homeserverCalls = 0;

    /**
     * @dataProvider hostedProvider
     */
    public function testARoomIsMadeForAHostedGuild(?string $localGuildId, string $masGuildIds, string $ownerGuildId): void
    {
        $response = $this->ensure($localGuildId, $masGuildIds, $ownerGuildId);

        self::assertSame(Response::HTTP_CREATED, $response->getStatusCode());
        self::assertSame(
            '#fleet-9-7:matrix.guild.test',
            json_decode($response->getContent(), true)['data']['alias']
        );
    }

    public function hostedProvider(): array
    {
        return [
            'own guild, nothing listed'  => ['0-5', '', '0-5'],
            'own guild, others listed'   => ['0-5', '0-14', '0-5'],
            'listed guild'               => ['0-5', '0-14', '0-14'],
            'listed guild, no own guild' => [null, '0-14', '0-14'],
        ];
    }

    /**
     * @dataProvider otherProvider
     */
    public function testAnyOtherOwnerIsTurnedAway(?string $localGuildId, string $masGuildIds, ?string $ownerGuildId): void
    {
        $response = $this->ensure($localGuildId, $masGuildIds, $ownerGuildId);

        self::assertSame(Response::HTTP_CONFLICT, $response->getStatusCode());
        self::assertArrayHasKey('owner_in_other_guild', json_decode($response->getContent(), true)['errors']);
        self::assertSame(0, $this->homeserverCalls);
    }

    public function otherProvider(): array
    {
        return [
            'nothing listed'              => ['0-5', '', '0-14'],
            'guild not listed'            => ['0-5', '0-14', '0-9'],
            'owner has no guild'          => ['0-5', '0-14', null],
            'neither side has a guild'    => [null, '', null],
        ];
    }

    private function ensure(?string $localGuildId, string $masGuildIds, ?string $ownerGuildId): JsonResponse
    {
        $connection = $this->createStub(Connection::class);
        $connection->method('fetchOne')->willReturn($localGuildId ?? false);
        $connection->method('fetchAssociative')->willReturn([
            'owner'                => '1-42',
            'owner_guild_id'       => $ownerGuildId,
            'owner_guild_endpoint' => null,
        ]);

        $entityManager = $this->createStub(EntityManagerInterface::class);
        $entityManager->method('getConnection')->willReturn($connection);

        $httpClient = new MockHttpClient(function (string $method): MockResponse {
            $this->homeserverCalls++;

            return $method === 'GET'
                ? new MockResponse('{"errcode":"M_NOT_FOUND"}', ['http_code' => 404])
                : new MockResponse('{"room_id":"!room"}');
        });

        $oidcConfig = new OidcConfig(true, '', 'mas', '', '', '', '', '', '', '/nonexistent', $masGuildIds);
        $manager = new ChatRoomManager(
            $entityManager,
            $httpClient,
            'matrix.guild.test',
            'http://synapse.test',
            'bot-token',
            $oidcConfig
        );

        $request = Request::create('/api/chat/room/ensure', 'POST', content: '{"kind":"fleet","id":"9-7"}');
        $request->setSession(new Session(new MockArraySessionStorage()));
        $request->getSession()->set('player_id', '1-42');

        return (new ChatRoomController())->ensure(
            $request,
            $manager,
            new SignatureValidationManager(new MockHttpClient()),
            $entityManager,
            new NullLogger()
        );
    }
}
