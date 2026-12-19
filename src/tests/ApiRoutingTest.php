<?php

use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Routing\Exception\MethodNotAllowedException;
use Symfony\Component\Routing\Exception\ResourceNotFoundException;

class ApiRoutingTest extends KernelTestCase
{
    private function router()
    {
        self::bootKernel(['environment' => 'test']);
        $router = static::getContainer()->get('router');
        $router->getContext()->setMethod('GET');

        return $router;
    }

    /** /api/ledger/stats must win over /api/ledger/transaction/{tx_id}-style patterns. */
    public function testLedgerStatsRouteIsNotCapturedAsTxId(): void
    {
        $match = $this->router()->match('/api/ledger/stats');

        $this->assertSame('api_ledger_stats', $match['_route']);
        $this->assertArrayNotHasKey('tx_id', $match);
    }

    /**
     * Literal segments declared alongside {id} patterns only win because they are
     * declared first, so this pins the resolution rather than the declaration order.
     *
     * @dataProvider literalRouteProvider
     */
    public function testLiteralRoutesResolve(string $path, string $expected): void
    {
        $this->assertSame($expected, $this->router()->match($path)['_route']);
    }

    public static function literalRouteProvider(): array
    {
        return [
            ['/api/influence/contests', 'api_influence_contests'],
            ['/api/influence/contests/page/2', 'api_influence_contests_page'],
            ['/api/influence/contests/1', 'api_influence_contest'],
            ['/api/influence/contests/1/standings', 'api_influence_standings'],
            ['/api/influence/contests/1/guilds', 'api_influence_guilds'],
            ['/api/influence/contests/1/guilds/page/2', 'api_influence_guilds_page'],
            ['/api/influence/contests/1/guilds/0-1', 'api_influence_guild'],
            ['/api/influence/contests/1/players', 'api_influence_players'],
            ['/api/influence/contests/1/players/page/2', 'api_influence_players_page'],
            ['/api/influence/contests/1/players/1-1', 'api_influence_player'],
            ['/api/influence/contests/1/planets', 'api_influence_planets'],
            ['/api/influence/contests/1/planets/2-1', 'api_influence_planet'],
            ['/api/influence/contests/1/history', 'api_influence_history'],
            ['/api/influence/contests/1/guilds/0-1/history', 'api_influence_guild_history'],
            ['/api/influence/contests/1/players/1-1/history', 'api_influence_player_history'],
            ['/api/leaderboard/player', 'api_leaderboard'],
            ['/api/player/count', 'api_count_players'],
            ['/api/player/1-101', 'api_get_player'],
            ['/api/ledger/player/1-101/transfer-source', 'api_transfer_source'],
            ['/api/struct/5-101/generator', 'api_get_generator_snapshot'],
            ['/api/ledger/123', 'api_get_transaction'],
            ['/api/struct/count', 'api_count_structs'],
            ['/api/planet/count', 'api_count_planets'],
            ['/api/stat/load/aggregate/range', 'api_stat_aggregate_range'],
            ['/api/player/power/at-risk', 'api_player_power_at_risk'],
            ['/api/player/1-101/power', 'api_get_player_power'],
            ['/api/planet-activity/player/1-61/page/1', 'api_planet_activity_by_player'],
            ['/api/planet-activity/player/1-61/stats', 'api_planet_activity_player_stats'],
            ['/api/planet-activity/planet/2-1/page/1', 'api_planet_activity_by_planet'],
            ['/api/player/1-101/mini-game/arcade', 'api_get_player_mini_game_progress'],
            ['/api/onboarding/catalog/tutorial-4', 'api_onboarding_catalog'],
            ['/api/onboarding/funnel/tutorial-4/signup', 'api_onboarding_funnel'],
            ['/api/onboarding/tutorial/outcome/tutorial-4', 'api_onboarding_tutorial_outcome'],
            ['/api/onboarding/tutorial/players/tutorial-4', 'api_onboarding_tutorial_players'],
            ['/api/onboarding/tutorial/players/tutorial-4/steps', 'api_onboarding_tutorial_player_steps'],
            ['/api/onboarding/tutorial/runs/tutorial-4', 'api_onboarding_tutorial_runs'],
            ['/api/onboarding/tutorial/runs/tutorial-4/comparison', 'api_onboarding_tutorial_run_comparison'],
            ['/api/onboarding/player/1-101', 'api_onboarding_player'],
            ['/api/player/objective-state', 'api_get_player_objective_state'],
            ['/api/player/objective-facts', 'api_get_player_objective_facts'],
            ['/api/player/1-101', 'api_get_player'],
        ];
    }

    /** The objective state literal takes PUT, and its priority keeps {player_id} from capturing it. */
    public function testObjectiveStatePutRoute(): void
    {
        $router = $this->router();
        $router->getContext()->setMethod('PUT');

        $this->assertSame(
            'api_put_player_objective_state',
            $router->match('/api/player/objective-state')['_route']
        );

        $router->getContext()->setMethod('POST');
        $this->expectException(MethodNotAllowedException::class);
        $router->match('/api/player/objective-state');
    }

    /** The PUT literal must resolve, and a GET on it must not fall through to a player read. */
    public function testMiniGameProgressPutRoute(): void
    {
        $router = $this->router();
        $router->getContext()->setMethod('PUT');

        $this->assertSame(
            'api_set_player_mini_game_progress',
            $router->match('/api/player/mini-game/progress')['_route']
        );

        $router->getContext()->setMethod('GET');
        $this->expectException(MethodNotAllowedException::class);
        $router->match('/api/player/mini-game/progress');
    }

    /** Onboarding telemetry is POST only, under the unauthenticated /api/onboarding/ firewall. */
    public function testOnboardingEventsPostRoute(): void
    {
        $router = $this->router();
        $router->getContext()->setMethod('POST');

        $this->assertSame('api_onboarding_events', $router->match('/api/onboarding/events')['_route']);

        $router->getContext()->setMethod('GET');
        $this->expectException(MethodNotAllowedException::class);
        $router->match('/api/onboarding/events');
    }

    public function testSectorBlitzContestLinksRequireAnId(): void
    {
        $router = $this->router();
        $this->assertSame('app_sector_blitz', $router->match('/sector-blitz')['_route']);
        $this->assertSame('app_sector_blitz_sector', $router->match('/sector-blitz/44')['_route']);
        $this->assertSame('42', $router->match('/sector-blitz/contest/42')['contest']);
        $match = $router->match('/sector-blitz/contest/42/127');
        $this->assertSame('42', $match['contest']);
        $this->assertSame('127', $match['sector']);

        $this->expectException(ResourceNotFoundException::class);
        $router->match('/sector-blitz/contest');
    }

    public function testInfluenceIsReadOnlyAndProtected(): void
    {
        $router = $this->router();
        $router->getContext()->setMethod('POST');
        try {
            $router->match('/api/influence/contests/1/history');
            $this->fail('Influence writes must not resolve');
        } catch (MethodNotAllowedException $expected) {
            $this->assertContains('GET', $expected->getAllowedMethods());
        }
        foreach (['/api/influence/contests', '/api/influence/contests/1/players/1-1/history',
            '/api/influence/contests/1/planets', '/api/influence/contests/1/planets/2-1'] as $path) {
            $response = self::$kernel->handle(\Symfony\Component\HttpFoundation\Request::create($path));
            $this->assertSame(401, $response->getStatusCode());
        }
    }

    /** A cross-site image or link must not be able to end a session. */
    public function testLogoutIsPostOnly(): void
    {
        $router = $this->router();
        $router->getContext()->setMethod('POST');

        $this->assertSame('api_logout', $router->match('/api/auth/logout')['_route']);

        $router->getContext()->setMethod('GET');
        $this->expectException(MethodNotAllowedException::class);
        $router->match('/api/auth/logout');
    }
}
