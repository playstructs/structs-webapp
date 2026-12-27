<?php

namespace App\Oidc\Entity;

use League\OAuth2\Server\Entities\ClientEntityInterface;
use League\OAuth2\Server\Entities\Traits\ClientTrait;
use League\OAuth2\Server\Entities\Traits\EntityTrait;

class ClientEntity implements ClientEntityInterface
{
    use ClientTrait;
    use EntityTrait;

    /**
     * @var string[]
     */
    private array $grantTypes = [];

    /**
     * @var string[]
     */
    private array $scopes = [];

    /**
     * @param string[] $guildIds
     * @param string[] $redirectUris
     * @param string[] $grantTypes
     * @param string[] $scopes
     */
    public function __construct(
        string $identifier,
        private readonly array $guildIds,
        string $name,
        array $redirectUris,
        array $grantTypes,
        array $scopes,
        bool $isConfidential
    ) {
        $this->setIdentifier($identifier);
        $this->name = $name;
        $this->redirectUri = $redirectUris;
        $this->grantTypes = $grantTypes;
        $this->scopes = $scopes;
        $this->isConfidential = $isConfidential;
    }

    /**
     * The only guilds whose players this client may authenticate.
     *
     * Usually one. Several when guilds share a Matrix server, in which case the
     * operator has listed them. One webapp can serve several Matrix deployments
     * through a single issuer, so this is what keeps one deployment's identity
     * provider from minting tokens for players of a guild it does not host.
     *
     * @return string[]
     */
    public function getGuildIds(): array
    {
        return $this->guildIds;
    }

    public function servesGuild(string $guildId): bool
    {
        return in_array($guildId, $this->guildIds, true);
    }

    /**
     * Consulted by League\OAuth2\Server\Grant\AbstractGrant. Returning false
     * for refresh_token is what keeps this provider from ever minting one.
     */
    public function supportsGrantType(string $grantType): bool
    {
        return in_array($grantType, $this->grantTypes, true);
    }

    /**
     * @return string[]
     */
    public function getAllowedScopes(): array
    {
        return $this->scopes;
    }
}
