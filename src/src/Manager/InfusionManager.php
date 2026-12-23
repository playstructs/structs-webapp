<?php

namespace App\Manager;

use App\Constant\ApiParameters;
use App\Dto\ApiResponseContentDto;
use App\Trait\ApiSqlQueryTrait;
use App\Util\ChainProtocol;
use App\Util\ConsistentRead;
use App\Util\ConstraintViolationUtil;
use App\Util\ResponseMetaUtil;
use Doctrine\DBAL\Exception;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Validator\Validator\ValidatorInterface;

class InfusionManager
{
    use ApiSqlQueryTrait;

    public EntityManagerInterface $entityManager;

    public ValidatorInterface $validator;

    public ConstraintViolationUtil $constraintViolationUtil;

    public ApiRequestParsingManager $apiRequestParsingManager;

    public function __construct(
        EntityManagerInterface $entityManager,
        ValidatorInterface $validator,
        private ?ReactorVaultManager $vaultPositions = null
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
    public function getInfusionByPlayerId(string $player_id): Response
    {
        $requestParams = [ApiParameters::PLAYER_ID => $player_id];
        $requiredFields = [ApiParameters::PLAYER_ID];

        $responseContent = new ApiResponseContentDto();
        $parsedRequest = $this->apiRequestParsingManager->parse($requestParams, $requiredFields);
        $responseContent->errors = $parsedRequest->errors;

        if (count($responseContent->errors) > 0) {
            return new JsonResponse($responseContent, Response::HTTP_BAD_REQUEST);
        }

        $params = $this->getQueryParams($requiredFields, $parsedRequest);
        $db = $this->entityManager->getConnection();

        ConsistentRead::run($db, function () use ($db, $params, $responseContent): void {
            $responseContent->meta = ResponseMetaUtil::snapshotMeta($db, 'inventory');

            $row = $db->fetchOne('SELECT structs.api_player_reactor(:player_id)::text', $params);
            $responseContent->data = is_string($row)
                ? json_decode($row, true, 512, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING)
                : null;
            $responseContent->success = true;
        });

        if (($responseContent->meta['protocol'] ?? null) === ChainProtocol::CURRENT) {
            if (is_array($responseContent->data)) {
                $this->vaultPositions?->apply($responseContent->data, $responseContent->meta, $db);
            }

            $positionsMeta = $responseContent->data['positions_meta'] ?? [];

            if (in_array(
                $positionsMeta['reason'] ?? null,
                ['vault_unindexed', 'vault_evidence_unavailable'],
                true
            )) {
                // Without the vault address's own position, the indexed rows
                // cannot give the reactor's total applied power.
                $positionsMeta['power_ready'] = false;
                $responseContent->data['positions_meta'] = $positionsMeta;

                foreach (['power_p', 'owner_power_p', 'power', 'owner_power'] as $field) {
                    $responseContent->data[$field] = null;
                }
            }

            $responseContent->meta['transaction_ready'] = ($responseContent->meta['transaction_ready'] ?? false)
                && ($positionsMeta['complete'] ?? false)
                && ($positionsMeta['power_ready'] ?? false);
        }

        return new JsonResponse($responseContent);
    }
}
