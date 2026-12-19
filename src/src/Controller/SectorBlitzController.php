<?php

namespace App\Controller;

use App\Manager\SectorBlitzPublicManager;
use App\Util\InfluenceParameters as P;
use App\Util\PlanetActivityQuery;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;
use UnexpectedValueException;

/**
 * The public Sector Blitz leaderboard: a page anyone can open, without an account, and the
 * cached read-only API behind it. Only fixed parameters are accepted (contest, sector and page).
 * Without a contest, the latest one is shown; /sector-blitz/contest/{contest} links to one contest.
 */
class SectorBlitzController extends AbstractController
{
    private const string PLANET_ID = '2-[1-9][0-9]{0,18}';
    private const string CONTEST_ID = '[1-9][0-9]{0,17}';
    private const string SECTOR = '44|127|999';

    // Symfony supplies null for absent arguments. PHP defaults would also make URL segments optional.
    #[Route('/sector-blitz', name: 'app_sector_blitz', methods: ['GET'])]
    #[Route('/sector-blitz/{sector}', name: 'app_sector_blitz_sector', requirements: ['sector' => self::SECTOR], methods: ['GET'])]
    #[Route('/sector-blitz/contest/{contest}', name: 'app_sector_blitz_contest', requirements: ['contest' => self::CONTEST_ID], methods: ['GET'])]
    #[Route('/sector-blitz/contest/{contest}/{sector}', name: 'app_sector_blitz_contest_sector',
        requirements: ['contest' => self::CONTEST_ID, 'sector' => self::SECTOR], methods: ['GET'])]
    public function index(?string $sector, ?string $contest): Response
    {
        // No database work here: the page shell always renders, and the cached API says whether
        // the contest exists (an unknown or unstarted one shows as no contest).
        SectorBlitzPublicManager::assertEnabled();

        return $this->render('sector_blitz/index.html.twig', ['sector' => $sector, 'contest' => $contest]);
    }

    #[Route('/api/public/sector-blitz', name: 'api_public_sector_blitz', methods: ['GET'])]
    public function summary(Request $request, SectorBlitzPublicManager $manager): Response
    {
        $query = $request->query->all();
        P::only($query, ['contest', 'sector']);

        return $manager->summary($this->sector($query), $this->contest($query));
    }

    #[Route('/api/public/sector-blitz/guilds', name: 'api_public_sector_blitz_guilds', methods: ['GET'])]
    public function guilds(Request $request, SectorBlitzPublicManager $manager): Response
    {
        $query = $request->query->all();
        P::only($query, ['contest', 'sector', 'page']);

        return $manager->guilds($this->sector($query), $this->pageNumber($query), $this->contest($query));
    }

    #[Route('/api/public/sector-blitz/players', name: 'api_public_sector_blitz_players', methods: ['GET'])]
    public function players(Request $request, SectorBlitzPublicManager $manager): Response
    {
        $query = $request->query->all();
        P::only($query, ['contest', 'sector', 'page']);

        return $manager->players($this->sector($query), $this->pageNumber($query), $this->contest($query));
    }

    #[Route('/api/public/sector-blitz/battles', name: 'api_public_sector_blitz_battles', methods: ['GET'])]
    public function battles(Request $request, SectorBlitzPublicManager $manager): Response
    {
        $query = $request->query->all();
        P::only($query, ['page']);

        return $manager->battles($this->pageNumber($query));
    }

    #[Route('/api/public/sector-blitz/spectate/{planet_id}', name: 'api_public_sector_blitz_spectate',
        requirements: ['planet_id' => self::PLANET_ID], methods: ['GET'])]
    public function spectate(string $planet_id, Request $request, SectorBlitzPublicManager $manager): Response
    {
        $query = $request->query->all();
        P::only($query, ['min_height']);
        $minHeight = array_key_exists('min_height', $query) ? P::integer($query['min_height'], 'min_height', 1) : null;

        return $manager->spectate($planet_id, $minHeight);
    }

    #[Route('/api/public/sector-blitz/struct-types', name: 'api_public_sector_blitz_struct_types', methods: ['GET'])]
    public function structTypes(Request $request, SectorBlitzPublicManager $manager): Response
    {
        P::only($request->query->all(), []);

        return $manager->structTypes();
    }

    #[Route('/api/public/sector-blitz/spectate/{planet_id}/event/{seq}', name: 'api_public_sector_blitz_spectate_event',
        requirements: ['planet_id' => self::PLANET_ID, 'seq' => '0|[1-9][0-9]{0,9}'], methods: ['GET'])]
    public function spectateEvent(string $planet_id, string $seq, Request $request, SectorBlitzPublicManager $manager): Response
    {
        $query = $request->query->all();
        try {
            $key = PlanetActivityQuery::parse($planet_id, $seq, $query);
        } catch (UnexpectedValueException $error) {
            throw new BadRequestHttpException($error->getMessage());
        }

        return $manager->planetActivityEvent($key['planet_id'], $key['seq'], $key['time']);
    }

    private function sector(array $query): ?int
    {
        if (!array_key_exists('sector', $query)) {
            return null;
        }
        $sector = P::integer($query['sector'], 'sector', 1, 999);
        if (!in_array($sector, SectorBlitzPublicManager::SECTORS, true)) {
            throw new BadRequestHttpException('sector must be 44, 127, or 999');
        }

        return $sector;
    }

    private function contest(array $query): ?int
    {
        return array_key_exists('contest', $query) ? P::integer($query['contest'], 'contest', 1, PHP_INT_MAX) : null;
    }

    private function pageNumber(array $query): int
    {
        return P::integer($query['page'] ?? '1', 'page', 1, SectorBlitzPublicManager::MAX_PAGE);
    }
}
