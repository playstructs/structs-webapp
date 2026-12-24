<?php

namespace App\Manager;

use App\Constant\ApiParameters;
use App\Dto\ApiResponseContentDto;
use App\Entity\Player;
use App\Util\ObjectiveStateMerger;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The logged-in player's Performance Review state, and the first-occurrence
 * history the client uses to complete objectives it did not see happen live.
 * The player is always the session's. A request that names a different one is refused:
 * the page and the session have come apart, and mixing two reviews cannot be undone.
 */
class ObjectiveStateManager
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager
    ) {
    }

    /**
     * @throws Exception
     */
    public function getState(Request $request, Security $security): Response
    {
        if ($refusal = $this->refuseOtherPlayer($request, $security)) {
            return $refusal;
        }

        $row = $this->entityManager->getConnection()->fetchAssociative(
            'SELECT state, revision FROM player_objective_state WHERE player_id = :player_id',
            ['player_id' => $this->playerId($security)]
        );

        $state = $row === false
            ? ObjectiveStateMerger::emptyDocument()
            : $this->decodeStored($row['state'], $this->nowMs());

        return $this->stateResponse($state, $row === false ? 0 : (int) $row['revision']);
    }

    /**
     * Merges the posted document into the stored one and returns the result.
     * Malformed fields are dropped rather than rejected, so a device with a bad
     * clock or an old bug still syncs everything else.
     *
     * @throws \Throwable
     */
    public function putState(Request $request, Security $security): Response
    {
        if ($refusal = $this->refuseOtherPlayer($request, $security)) {
            return $refusal;
        }

        $content = json_decode($request->getContent(), true);
        $posted = is_array($content) ? ($content['state'] ?? null) : null;

        if (!is_array($posted) || ($posted !== [] && array_is_list($posted))) {
            return $this->errorResponse(['state_required' => 'state must be an object'], Response::HTTP_BAD_REQUEST);
        }

        $nowMs = $this->nowMs();
        $incoming = ObjectiveStateMerger::sanitize($posted, $nowMs);

        if (strlen(ObjectiveStateMerger::encode($incoming)) > ObjectiveStateMerger::MAX_BYTES) {
            return $this->errorResponse(['state_too_large' => 'state is too large'], Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
        }

        $playerId = $this->playerId($security);

        [$merged, $revision] = $this->entityManager->getConnection()->transactional(
            function (Connection $db) use ($playerId, $incoming, $nowMs): array {
                $db->executeStatement(
                    'INSERT INTO player_objective_state (player_id) VALUES (:player_id) ON CONFLICT (player_id) DO NOTHING',
                    ['player_id' => $playerId]
                );
                $row = $db->fetchAssociative(
                    'SELECT state, revision FROM player_objective_state WHERE player_id = :player_id FOR UPDATE',
                    ['player_id' => $playerId]
                );

                $stored = $this->decodeStored($row['state'], $nowMs);
                $revision = (int) $row['revision'];
                $merged = ObjectiveStateMerger::merge($stored, $incoming);
                $encoded = ObjectiveStateMerger::encode($merged);

                // Two halves under the limit can merge to one over it; keep what is stored.
                if (strlen($encoded) > ObjectiveStateMerger::MAX_BYTES) {
                    return [$stored, $revision];
                }

                if ($encoded !== ObjectiveStateMerger::encode($stored)) {
                    $db->executeStatement(
                        'UPDATE player_objective_state
                            SET state = CAST(:state AS jsonb), revision = revision + 1, updated_at = NOW()
                          WHERE player_id = :player_id',
                        ['state' => $encoded, 'player_id' => $playerId]
                    );
                    $revision++;
                }

                return [$merged, $revision];
            }
        );

        return $this->stateResponse($merged, $revision);
    }

    /** Bit of a struct's status attribute set once its construction completes (STRUCT_STATUS_FLAGS.BUILT). */
    private const STRUCT_STATUS_BUILT = 2;

    /**
     * First time the player mined, refined, seized ore in a raid, and infused a
     * Guild Reactor (epoch ms, or null), plus the first time they began a struct of
     * each type that went on to finish building. Player addresses come from
     * asset_owner, which includes vaults.
     *
     * The chain creates a struct when its build starts, so only structs whose
     * status has the BUILT bit count; the bit stays set after destruction, so a
     * struct built and later lost still counts.
     *
     * Reactor infusions are staking delegations, so their ledger counterparty is a
     * validator (structsvaloper…); Field Generator infusions name the struct (5-…).
     *
     * @throws Exception
     */
    public function getFacts(Request $request, Security $security): Response
    {
        if ($refusal = $this->refuseOtherPlayer($request, $security)) {
            return $refusal;
        }

        $db = $this->entityManager->getConnection();
        $playerId = $this->playerId($security);

        $facts = $db->fetchAssociative(
            "WITH addr AS (
                 SELECT address FROM asset_owner WHERE owner_type = 'player' AND owner_id = :player_id
             )
             SELECT
               (SELECT (EXTRACT(EPOCH FROM MIN(l.time)) * 1000)::bigint
                  FROM ledger l JOIN addr ON addr.address = l.address
                 WHERE l.action = 'mined' AND l.direction = 'credit') AS mined,
               (SELECT (EXTRACT(EPOCH FROM MIN(l.time)) * 1000)::bigint
                  FROM ledger l JOIN addr ON addr.address = l.address
                 WHERE l.action = 'refined' AND l.direction = 'credit' AND l.denom = 'ualpha') AS refined,
               (SELECT (EXTRACT(EPOCH FROM MIN(l.time)) * 1000)::bigint
                  FROM ledger l JOIN addr ON addr.address = l.address
                 WHERE l.action = 'seized' AND l.direction = 'credit') AS seized,
               (SELECT (EXTRACT(EPOCH FROM MIN(l.time)) * 1000)::bigint
                  FROM ledger l JOIN addr ON addr.address = l.address
                 WHERE l.action = 'infused' AND l.direction = 'debit' AND l.denom = 'ualpha'
                   AND l.counterparty LIKE 'structsvaloper%') AS reactor_infused",
            ['player_id' => $playerId]
        );

        $structRows = $db->fetchAllAssociative(
            "SELECT st.type AS struct_type, (EXTRACT(EPOCH FROM MIN(s.created_at)) * 1000)::bigint AS first_at
               FROM struct s
               JOIN struct_type st ON st.id = s.type
               JOIN struct_attribute status ON status.object_id = s.id AND status.attribute_type = 'status'
              WHERE s.owner = :player_id
                AND (status.val::bigint & :built) <> 0
              GROUP BY st.type",
            ['player_id' => $playerId, 'built' => self::STRUCT_STATUS_BUILT]
        );

        $structTypes = new \stdClass();
        foreach ($structRows as $structRow) {
            $structTypes->{$structRow['struct_type']} = (int) $structRow['first_at'];
        }

        $responseContent = new ApiResponseContentDto();
        $responseContent->success = true;
        $responseContent->data = [
            'mined' => $this->nullableInt($facts['mined'] ?? null),
            'refined' => $this->nullableInt($facts['refined'] ?? null),
            'seized' => $this->nullableInt($facts['seized'] ?? null),
            'reactor_infused' => $this->nullableInt($facts['reactor_infused'] ?? null),
            'struct_types' => $structTypes,
        ];

        return new JsonResponse($responseContent, Response::HTTP_OK);
    }

    /** Pages loaded before the URLs named the player send no player_id and are still answered. */
    private function refuseOtherPlayer(Request $request, Security $security): ?JsonResponse
    {
        $named = $request->query->get(ApiParameters::PLAYER_ID);

        return $named === null || $named === $this->playerId($security)
            ? null
            : $this->errorResponse(['player_mismatch' => 'Signed in as another player'], Response::HTTP_CONFLICT);
    }

    private function decodeStored(mixed $stored, int $nowMs): array
    {
        $decoded = is_string($stored) ? json_decode($stored, true) : $stored;

        return ObjectiveStateMerger::sanitize($decoded, $nowMs);
    }

    private function stateResponse(array $state, int $revision): JsonResponse
    {
        $responseContent = new ApiResponseContentDto();
        $responseContent->success = true;
        $responseContent->data = [
            'state' => ObjectiveStateMerger::toCanonical($state),
            'revision' => $revision,
        ];

        return new JsonResponse($responseContent, Response::HTTP_OK);
    }

    private function errorResponse(array $errors, int $status): JsonResponse
    {
        $responseContent = new ApiResponseContentDto();
        $responseContent->errors = $errors;

        return new JsonResponse($responseContent, $status);
    }

    private function playerId(Security $security): string
    {
        /** @var Player $player */
        $player = $security->getUser();

        return $player->getId();
    }

    private function nullableInt(mixed $value): ?int
    {
        return $value === null ? null : (int) $value;
    }

    private function nowMs(): int
    {
        return (int) floor(microtime(true) * 1000);
    }
}
