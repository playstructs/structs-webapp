<?php

namespace App\Manager;

use App\Constant\ApiParameters;
use App\Constant\PaginationLimits;
use App\Trait\ApiSqlQueryTrait;
use App\Util\ConstraintViolationUtil;
use Doctrine\DBAL\Exception;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Validator\Validator\ValidatorInterface;

class PlanetManager
{
    use ApiSqlQueryTrait;

    public EntityManagerInterface $entityManager;

    public ValidatorInterface $validator;

    public ConstraintViolationUtil $constraintViolationUtil;

    public ApiRequestParsingManager $apiRequestParsingManager;

    public function __construct(
        EntityManagerInterface $entityManager,
        ValidatorInterface $validator
    ) {
        $this->entityManager = $entityManager;
        $this->validator = $validator;
        $this->constraintViolationUtil = new ConstraintViolationUtil();
        $this->apiRequestParsingManager = new ApiRequestParsingManager(
            $this->validator,
            $this->constraintViolationUtil
        );
    }

    /**
     * @param string $planet_id
     * @return Response
     * @throws Exception
     */
    public function getPlanet(string $planet_id): Response
    {
        $query = '
            SELECT 
              p.id,
              p.sector,
              p.owner,
              p.map,
              p.space_slots,
              p.air_slots,
              p.land_slots,
              p.water_slots,
              p.name,
              COALESCE((
                SELECT g.val 
                FROM grid g
                WHERE g.object_id=p.id
                AND g.attribute_type=\'ore\'
              ), 0) as undiscovered_ore
            FROM planet p
            WHERE p.id = :planet_id
            LIMIT 1;
        ';

        $requestParams = [ApiParameters::PLANET_ID => $planet_id];
        $requiredFields = [ApiParameters::PLANET_ID];

        return $this->queryOne(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields
        );
    }

    /**
     * @param int $blockStartRaid the block the raid opened at, 0 while there is none
     * @param int $firstLegalHeight the first block the chain can accept a raid proof at
     * @param int $currentBlock
     * @return int percentage of the wait still to go
     */
    public function calcPlanetaryShieldHealth(
        int $blockStartRaid,
        int $firstLegalHeight,
        int $currentBlock
    ): int {
        if ($blockStartRaid === 0) {
            return 100;
        }

        $wait = max($firstLegalHeight - $blockStartRaid, 1);
        $remaining = min(max($firstLegalHeight - $currentBlock, 0), $wait);

        return (int) ceil($remaining * 100 / $wait);
    }

    /**
     * @param string $planet_id
     * @return Response
     * @throws Exception
     */
    public function getPlanetaryShieldHealth(string $planet_id): Response
    {
        $query = '
            SELECT
              COALESCE(pa_bsr.val, 0) AS block_start_raid,
              COALESCE(t.first_legal_height, 0) AS first_legal_height,
              cb.height AS current_block
            FROM planet p
            LEFT JOIN planet_attribute pa_ps
              ON pa_ps.object_id = p.id
              AND pa_ps.attribute_type = \'planetaryShield\'
            LEFT JOIN planet_attribute pa_bsr
              ON pa_bsr.object_id = p.id
              AND pa_bsr.attribute_type = \'blockStartRaid\'
            CROSS JOIN current_block cb
            LEFT JOIN LATERAL structs.timed_target(
              NULLIF(pa_bsr.val, 0)::bigint,
              cb.height::bigint,
              structs.raid_range(COALESCE(pa_ps.val, 0))
            ) t ON true
            WHERE 
              p.id = :planet_id
        ';

        $requestParams = [ApiParameters::PLANET_ID => $planet_id];
        $requiredFields = [ApiParameters::PLANET_ID];

        /** @var JsonResponse $response */
        $response = $this->queryOne(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields
        );

        $responseContent = json_decode($response->getContent(), true);

        if ($responseContent['success'] === false || empty($responseContent['data'])) {
            return $response;
        }

        $responseContent['data'] = [
            'health' => $this->calcPlanetaryShieldHealth(
                $responseContent['data']['block_start_raid'],
                $responseContent['data']['first_legal_height'],
                $responseContent['data']['current_block']
            )
        ];
        $response->setData($responseContent);

        return $response;
    }

    /**
     * @param string $planet_id
     * @return Response
     * @throws Exception
     */
    public function getPlanetaryShieldInfo(string $planet_id): Response
    {
        $query = '
            SELECT
              p.id AS planet_id,
              pa_ps.val AS planetary_shield,
              pa_bsr.val AS block_start_raid
            FROM planet p
            LEFT JOIN planet_attribute pa_ps
              ON pa_ps.object_id = p.id
              AND pa_ps.attribute_type = \'planetaryShield\'
            LEFT JOIN planet_attribute pa_bsr
              ON pa_ps.object_id= pa_bsr.object_id
              AND pa_bsr.attribute_type = \'blockStartRaid\'
            WHERE p.id = :planet_id
        ';

        $requestParams = [ApiParameters::PLANET_ID => $planet_id];
        $requiredFields = [ApiParameters::PLANET_ID];

        return $this->queryOne(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields
        );
    }

    /**
     * @param string $planet_id
     * @return Response
     * @throws Exception
     */
    public function getActivePlanetRaidByPlanetId(string $planet_id): Response
    {
        $query = '
            SELECT
              pr.planet_id,
              pr.fleet_id,
              pr.status,
              pr.updated_at,
              f.owner AS fleet_owner
            FROM planet_raid pr
            INNER JOIN fleet f
              ON pr.fleet_id = f.id
            WHERE pr.planet_id = :planet_id
            AND pr.status IN (\'initiated\', \'ongoing\', \'shieldsVulnerable\')
            ORDER BY pr.updated_at DESC
            LIMIT 1;
        ';

        $requestParams = [ApiParameters::PLANET_ID => $planet_id];
        $requiredFields = [ApiParameters::PLANET_ID];

        return $this->queryOne(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields
        );
    }

    /**
     * @param string $fleet_id
     * @return Response
     * @throws Exception
     */
    public function getActivePlanetRaidByFleetId(string $fleet_id): Response
    {
        $query = '
            SELECT
              pr.planet_id,
              pr.fleet_id,
              pr.status,
              pr.updated_at,
              p.owner AS planet_owner
            FROM planet_raid pr
            INNER JOIN planet p
              ON pr.planet_id = p.id
            WHERE pr.fleet_id = :fleet_id
            AND pr.status IN (\'initiated\', \'ongoing\', \'shieldsVulnerable\')
            ORDER BY pr.updated_at DESC
            LIMIT 1;
        ';

        $requestParams = [ApiParameters::FLEET_ID => $fleet_id];
        $requiredFields = [ApiParameters::FLEET_ID];

        return $this->queryOne(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields
        );
    }

    /**
     * @throws Exception
     */
    public function planetRaidAll(int $page, ?string $limit): Response
    {
        return $this->planetRaidPage($page, $limit, null);
    }

    /**
     * @throws Exception
     */
    public function planetRaidByStatus(string $status, int $page, ?string $limit): Response
    {
        return $this->planetRaidPage($page, $limit, $status);
    }

    /**
     * @throws Exception
     */
    public function countPlanets(): Response
    {
        return $this->queryOne(
            $this->entityManager,
            $this->apiRequestParsingManager,
            'SELECT count(*) AS count FROM planet',
            [],
            []
        );
    }

    /**
     * @throws Exception
     */
    private function planetRaidPage(int $page, ?string $limit, ?string $status): Response
    {
        $pageLimit = PaginationLimits::clamp($limit);
        $page = max(1, $page);
        $offset = ($page - 1) * $pageLimit;

        $statusFilter = '';
        $params = [ApiParameters::PAGE => (string) $page];
        $required = [ApiParameters::PAGE];
        if ($status !== null) {
            $statusFilter = 'WHERE pr.status = :status';
            $params[ApiParameters::STATUS] = $status;
            $required[] = ApiParameters::STATUS;
        }

        $sql = "SELECT
              pr.planet_id,
              pr.fleet_id,
              pr.status,
              pr.updated_at,
              COALESCE(pr.seized_ore, 0) AS seized_ore
            FROM planet_raid pr
            {$statusFilter}
            ORDER BY pr.updated_at DESC NULLS LAST, pr.planet_id
            LIMIT {$pageLimit} OFFSET {$offset}";

        return $this->queryAllStamped(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $sql,
            $params,
            $required
        );
    }
}
