<?php

namespace App\Asset;

use Symfony\Component\Asset\VersionStrategy\VersionStrategyInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Puts a hash of the file in its URL (/css/main.css?v=1a2b3c4d), so a browser never
 * pairs a new build with the stylesheet it saved from the last one.
 */
class ContentVersionStrategy implements VersionStrategyInterface
{
    /** @var array<string, string> */
    private array $versions = [];

    public function __construct(
        #[Autowire('%kernel.project_dir%/public')]
        private readonly string $publicDir
    ) {
    }

    public function getVersion(string $path): string
    {
        return $this->versions[$path] ??= $this->hash($path);
    }

    public function applyVersion(string $path): string
    {
        $version = $this->getVersion($path);

        return $version === '' ? $path : "$path?v=$version";
    }

    private function hash(string $path): string
    {
        $file = $this->publicDir . '/' . ltrim($path, '/');

        return is_file($file) ? substr((string) md5_file($file), 0, 8) : '';
    }
}
