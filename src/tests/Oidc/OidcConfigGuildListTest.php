<?php declare(strict_types=1);

namespace App\Tests\Oidc;

use App\Oidc\OidcConfig;
use PHPUnit\Framework\TestCase;

/**
 * OIDC_MAS_GUILD_IDS decides who may sign in, so a mistake in it has to fail
 * closed and be visible to the operator.
 */
class OidcConfigGuildListTest extends TestCase
{
    /**
     * @dataProvider listProvider
     *
     * @param string[] $expected
     */
    public function testParsesTheList(string $value, array $expected): void
    {
        self::assertSame($expected, $this->config($value)->getMasGuildIds());
    }

    public function listProvider(): array
    {
        return [
            'unset'                    => ['', []],
            'one guild'                => ['0-14', ['0-14']],
            'several'                  => ['0-5,0-14', ['0-5', '0-14']],
            'spaces, blanks, repeats'  => [' 0-5 , 0-14,,0-5, ', ['0-5', '0-14']],
            'wildcard is not a guild'  => ['*', []],
            'other object types'       => ['1-42,0-14', ['0-14']],
            'wrong separator'          => ['0-5;0-14', []],
        ];
    }

    public function testAMalformedEntryIsReported(): void
    {
        $errors = implode("\n", $this->config('0-5,guild-14')->findConfigurationErrors());

        self::assertStringContainsString("OIDC_MAS_GUILD_IDS contains 'guild-14'", $errors);
        self::assertStringNotContainsString("'0-5'", $errors);
    }

    private function config(string $masGuildIds): OidcConfig
    {
        return new OidcConfig(
            true,
            'https://guild.test',
            'matrix-auth-service',
            'secret',
            'https://auth.guild.test/upstream/callback/01',
            '/nonexistent/private.key',
            '/nonexistent/public.key',
            'test-key',
            'a-thirty-two-byte-test-encryption',
            '/nonexistent',
            $masGuildIds
        );
    }
}
