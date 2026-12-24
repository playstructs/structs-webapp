<?php

use App\Asset\ContentVersionStrategy;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;

/** A stylesheet's URL changes with its content, so no browser pairs a new build with an old one. */
class StylesheetVersionTest extends KernelTestCase
{
    public function testTheVersionFollowsTheFilesContent(): void
    {
        $dir = sys_get_temp_dir() . '/stylesheet-version-' . bin2hex(random_bytes(4));
        mkdir($dir);
        $url = fn (): string => (new ContentVersionStrategy($dir))->applyVersion('main.css');

        try {
            $this->assertSame('main.css', $url());

            file_put_contents("$dir/main.css", 'a{}');
            $first = $url();
            $this->assertMatchesRegularExpression('/^main\.css\?v=[0-9a-f]{8}$/', $first);
            $this->assertSame($first, $url());

            file_put_contents("$dir/main.css", 'b{}');
            $this->assertNotSame($first, $url());
        } finally {
            unlink("$dir/main.css");
            rmdir($dir);
        }
    }

    public function testThePageLinksEveryStylesheetByVersion(): void
    {
        $kernel = self::bootKernel(['environment' => 'test']);
        $html = $kernel->handle(Request::create('http://beta.playstructs.com/'))->getContent();

        foreach (['normalize', 'structicons', 'sui/sui', 'main'] as $name) {
            $version = substr(md5_file($kernel->getProjectDir() . "/public/css/$name.css"), 0, 8);
            $this->assertStringContainsString("href=\"/css/$name.css?v=$version\"", $html);
        }
    }
}
