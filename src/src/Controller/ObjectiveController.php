<?php

namespace App\Controller;

use App\Dto\ApiResponseContentDto;
use App\Entity\Player;
use App\Manager\ObjectiveStateManager;
use App\Util\FixedWindowRateLimiter;
use Doctrine\DBAL\Exception;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Cache\CacheItemPoolInterface;
use Psr\Cache\InvalidArgumentException;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Performance Review state sync. Every route is for the logged-in player only, whom the
 * client also names in the URL (?player_id=) so a cache keyed by URL, such as a host's
 * proxy, cannot answer one player with another's review.
 *
 * The routes carry a priority so GET /api/player/{player_id} can never capture
 * "objective-state" or "objective-facts" as a player id.
 */
class ObjectiveController extends AbstractController
{
    /** Writes per player per minute. The client coalesces bursts, so a real session sends a few. */
    private const int WRITE_LIMIT_PER_MINUTE = 30;

    /**
     * @throws Exception
     */
    #[Route('/api/player/objective-state', name: 'api_get_player_objective_state', methods: ['GET'], priority: 10)]
    public function getState(Request $request, EntityManagerInterface $entityManager, Security $security): Response
    {
        return (new ObjectiveStateManager($entityManager))->getState($request, $security);
    }

    /**
     * @throws \Throwable
     * @throws InvalidArgumentException
     */
    #[Route('/api/player/objective-state', name: 'api_put_player_objective_state', methods: ['PUT'], priority: 10)]
    public function putState(
        Request $request,
        EntityManagerInterface $entityManager,
        Security $security,
        CacheItemPoolInterface $cache
    ): Response {
        /** @var Player $player */
        $player = $security->getUser();
        $limiter = new FixedWindowRateLimiter($cache, 'objective_state', self::WRITE_LIMIT_PER_MINUTE, 60);

        if (!$limiter->consume($player->getId())) {
            $responseContent = new ApiResponseContentDto();
            $responseContent->errors = ['rate_limited' => 'Too many requests'];
            return new JsonResponse($responseContent, Response::HTTP_TOO_MANY_REQUESTS);
        }

        return (new ObjectiveStateManager($entityManager))->putState($request, $security);
    }

    /**
     * @throws Exception
     */
    #[Route('/api/player/objective-facts', name: 'api_get_player_objective_facts', methods: ['GET'], priority: 10)]
    public function getFacts(Request $request, EntityManagerInterface $entityManager, Security $security): Response
    {
        return (new ObjectiveStateManager($entityManager))->getFacts($request, $security);
    }
}
