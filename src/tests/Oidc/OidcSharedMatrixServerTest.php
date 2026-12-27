<?php declare(strict_types=1);

namespace App\Tests\Oidc;

use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Several guilds on one Matrix server: a single client, bound to one guild and
 * widened by OIDC_MAS_GUILD_IDS. Listed guilds get in; everyone else meets the
 * same boundary OidcGuildScopingTest describes.
 */
class OidcSharedMatrixServerTest extends OidcProviderTestCase
{
    private const string HOSTED_GUILD_ID = '0-14';

    private const string HOSTED_PLAYER_ID = '1-140';

    private const string UNLISTED_GUILD_ID = '0-9';

    private const string UNLISTED_PLAYER_ID = '1-90';

    protected function setUp(): void
    {
        parent::setUp();

        $this->shareDefaultClientWith(self::HOSTED_GUILD_ID);
        $this->approvePlayer(self::HOSTED_PLAYER_ID, self::HOSTED_GUILD_ID, 'TechnoPilot');
        $this->approvePlayer(self::UNLISTED_PLAYER_ID, self::UNLISTED_GUILD_ID, 'Outsider');
    }

    public function testAListedGuildsPlayerCompletesTheWholeFlow(): void
    {
        $tokens = $this->tokensFor(self::HOSTED_PLAYER_ID, self::HOSTED_GUILD_ID);
        $claims = $this->decodeJwtClaims($tokens['id_token']);

        self::assertSame(self::HOSTED_PLAYER_ID, $claims['sub']);
        self::assertSame(self::HOSTED_GUILD_ID, $claims['guild_id'], 'The claim is the player\'s guild, not the client\'s');

        $userinfo = $this->userinfo($tokens['access_token']);

        self::assertSame(Response::HTTP_OK, $userinfo->getStatusCode());
        self::assertSame(self::HOSTED_GUILD_ID, $this->jsonBody($userinfo->getContent())['guild_id']);
    }

    public function testTheClientsOwnGuildStillSignsInWithoutBeingListed(): void
    {
        $claims = $this->decodeJwtClaims($this->tokensFor(self::PLAYER_ID, self::GUILD_ID)['id_token']);

        self::assertSame(self::PLAYER_ID, $claims['sub']);
        self::assertSame(self::GUILD_ID, $claims['guild_id']);
    }

    public function testAnUnlistedGuildIsStillRefused(): void
    {
        $this->assertAccessDenied($this->authorizeAs(self::UNLISTED_PLAYER_ID, self::UNLISTED_GUILD_ID));
    }

    public function testASessionForOneHostedGuildDoesNotAdmitAMemberOfAnother(): void
    {
        $this->assertAccessDenied($this->authorizeAs(self::HOSTED_PLAYER_ID, self::GUILD_ID));
    }

    public function testASessionWithNoGuildIsRefused(): void
    {
        $this->assertAccessDenied($this->authorizeAs(self::HOSTED_PLAYER_ID, null));
    }

    public function testTheListDoesNotWidenAnyOtherClient(): void
    {
        $redirectUri = 'https://auth.other-guild.test.structs.game/upstream/callback/01';
        $this->registerClient(self::OTHER_CLIENT_ID, self::OTHER_GUILD_ID, $redirectUri);

        $this->assertAccessDenied($this->authorizeAs(self::HOSTED_PLAYER_ID, self::HOSTED_GUILD_ID, [
            'client_id'    => self::OTHER_CLIENT_ID,
            'redirect_uri' => $redirectUri,
        ]));
    }

    public function testATokenSurvivesAMoveBetweenHostedGuildsButNotAMoveAway(): void
    {
        $accessToken = $this->tokensFor(self::HOSTED_PLAYER_ID, self::HOSTED_GUILD_ID)['access_token'];

        $this->approvePlayer(self::HOSTED_PLAYER_ID, self::GUILD_ID, 'TechnoPilot');
        self::assertSame(Response::HTTP_OK, $this->userinfo($accessToken)->getStatusCode());

        $this->approvePlayer(self::HOSTED_PLAYER_ID, self::UNLISTED_GUILD_ID, 'TechnoPilot');
        self::assertSame(Response::HTTP_UNAUTHORIZED, $this->userinfo($accessToken)->getStatusCode());
    }

    /**
     * @param array<string, string> $overrides
     */
    private function authorizeAs(string $playerId, ?string $guildId, array $overrides = []): Response
    {
        return $this->controller->authorize(
            $this->authorizeRequest($this->authorizeParameters($overrides), $playerId, $guildId)
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function tokensFor(string $playerId, string $guildId): array
    {
        $code = $this->codeFromRedirect((string) $this->authorizeAs($playerId, $guildId)->headers->get('Location'));

        return $this->jsonBody($this->controller->token($this->tokenRequest($code))->getContent());
    }

    private function userinfo(string $accessToken): Response
    {
        $request = Request::create('/oauth/userinfo', 'GET');
        $request->headers->set('Authorization', 'Bearer ' . $accessToken);

        return $this->controller->userinfo($request);
    }

    private function assertAccessDenied(Response $response): void
    {
        $location = (string) $response->headers->get('Location');

        self::assertSame(Response::HTTP_FOUND, $response->getStatusCode());
        self::assertStringContainsString('error=access_denied', $location);
        self::assertStringNotContainsString('code=', $location);
    }
}
