<?php

namespace App\Manager;

use App\Constant\ApiParameters;
use App\Constant\PaginationLimits;
use App\Trait\ApiSqlQueryTrait;
use App\Util\ConstraintViolationUtil;
use Doctrine\DBAL\Exception;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Validator\Validator\ValidatorInterface;

class WorkManager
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
     * @param string $player_id
     * @return Response
     * @throws Exception
     */
    public function getAllWorkByPlayerId(string $player_id): Response
    {
        // Queued and closed raids have no challenge to hash yet.
        $query = "
            SELECT vw.object_id, vw.player_id, vw.target_id, vw.category,
                   vw.location_type, vw.location_id, vw.planet_id,
                   vw.proof_version, encode(vw.challenge, 'hex') AS challenge,
                   vw.block_start::text AS block_start, vw.work_range::text AS work_range,
                   vw.score_limit::text AS score_limit, vw.first_legal_height::text AS first_legal_height,
                   vw.deadline::text AS deadline, vw.step, vw.status, vw.submission_blocker
            FROM view.work_v024 vw
            WHERE vw.player_id = :player_id
              AND vw.challenge IS NOT NULL
            ORDER BY vw.block_start ASC, vw.object_id ASC;
        ";

        $requestParams = [ApiParameters::PLAYER_ID => $player_id];
        $requiredFields = [ApiParameters::PLAYER_ID];

        return $this->queryAllStamped(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields,
            'work'
        );
    }

    /**
     * Daily extraction and refinement for each of the player's surviving rigs.
     * A lapsed streak reads as zero progress, as a finished run does, so
     * progress_reset reports whether the last solved day went without a payout.
     * So does a rig that replaced another, which takes over its solved day but
     * none of its progress, so both progress_reset and run_complete are only
     * reported for the rig that did the work. A rig that stood before that day
     * ended is taken for the one, by when it was recorded or, since a replayed
     * history records it late, by the block of anything reported about it.
     *
     * @throws Exception
     */
    public function getProductionByPlayerId(string $player_id): Response
    {
        $query = "
            SELECT p.struct_id, p.player_id, p.planet_id,
                   CASE WHEN p.kind = 1 THEN 'MINE' ELSE 'REFINE' END AS category,
                   p.required, p.progress, p.solved_today, p.next_step, p.online,
                   p.activation_blocker, p.submission_blocker, p.deadline::text AS deadline, p.work::text AS work,
                   s.struct_id IS NOT NULL AND p.has_solved AND p.day > p.solved_day + 1
                   AND (
                       st.created_at < to_timestamp(((p.solved_day + 1) * p.deadline / (p.day + 1))::double precision)
                       OR EXISTS (
                           SELECT
                           FROM structs.planet_activity a
                           WHERE a.planet_id = st.location_id
                             AND a.detail->>'struct_id' = st.id
                             AND a.block_height < (
                                 SELECT l.block_height
                                 FROM structs.ledger l
                                 WHERE l.time >= to_timestamp(((p.solved_day + 1) * p.deadline / (p.day + 1))::double precision)
                                   AND l.block_height > 0
                                 ORDER BY l.time ASC
                                 LIMIT 1
                             )
                       )
                   )
                   AND NOT EXISTS (
                       SELECT
                       FROM structs.asset_owner o
                       JOIN structs.ledger l ON l.address = o.address
                       WHERE o.owner_type = 'player'
                         AND o.owner_id = p.player_id
                         AND l.action = CASE WHEN p.kind = 1 THEN 'mined' ELSE 'refined' END::structs.ledger_action
                         AND l.direction = 'credit'
                         AND l.time >= to_timestamp((p.solved_day * p.deadline / (p.day + 1))::double precision)
                         AND l.time < to_timestamp(((p.solved_day + 1) * p.deadline / (p.day + 1))::double precision)
                   ) AS progress_reset,
                   p.solved_today AND p.progress = 0 AND s.struct_id IS NOT NULL AS run_complete
            FROM view.production p
            JOIN structs.struct st ON st.id = p.struct_id
            LEFT JOIN structs.production_slot s
                   ON s.player_id = p.player_id
                  AND s.kind = p.kind
                  AND s.struct_id = p.struct_id
            WHERE p.player_id = :player_id
              AND p.struct_id IS NOT NULL
              AND p.activation_blocker <> 'destroyed'
            ORDER BY p.kind ASC, p.struct_id ASC;
        ";

        $requestParams = [ApiParameters::PLAYER_ID => $player_id];
        $requiredFields = [ApiParameters::PLAYER_ID];

        return $this->queryAllStamped(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields,
            'work'
        );
    }

    /**
     * @throws Exception
     */
    public function getWorkByGuildId(string $guild_id, int $page): Response
    {
        $limit = PaginationLimits::DEFAULT;
        $page = max(1, $page);
        $offset = ($page - 1) * $limit;

        $query = "
            SELECT vw.object_id, vw.player_id, vw.target_id, vw.category,
                   vw.block_start::text AS block_start, vw.difficulty_target::text AS difficulty_target
            FROM view.work vw
            INNER JOIN structs.player p ON p.id = vw.player_id
            WHERE p.guild_id = :guild_id
            LIMIT $limit
            OFFSET $offset;
        ";

        $requestParams = [
            ApiParameters::GUILD_ID => $guild_id,
            ApiParameters::PAGE => (string) $page,
        ];
        $requiredFields = [ApiParameters::GUILD_ID, ApiParameters::PAGE];

        return $this->queryAllStamped(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields,
            'work'
        );
    }

    /**
     * @throws Exception
     */
    public function getAllWorkPaged(int $page): Response
    {
        $limit = PaginationLimits::DEFAULT;
        $page = max(1, $page);
        $offset = ($page - 1) * $limit;

        $query = "
            SELECT object_id, player_id, target_id, category,
                   block_start::text AS block_start, difficulty_target::text AS difficulty_target
            FROM view.work
            LIMIT $limit
            OFFSET $offset;
        ";

        $requestParams = [ApiParameters::PAGE => (string) $page];
        $requiredFields = [ApiParameters::PAGE];

        return $this->queryAllStamped(
            $this->entityManager,
            $this->apiRequestParsingManager,
            $query,
            $requestParams,
            $requiredFields,
            'work'
        );
    }

    /**
     * @throws Exception
     */
    public function countWork(): Response
    {
        return $this->queryOneStamped(
            $this->entityManager,
            $this->apiRequestParsingManager,
            'SELECT count(*) AS count FROM view.work',
            [],
            [],
            'work'
        );
    }
}
