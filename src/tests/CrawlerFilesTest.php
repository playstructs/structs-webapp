<?php

use App\Constant\FeatureFlags;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/** robots.txt and sitemap.xml name the host they were requested from, always over https. */
class CrawlerFilesTest extends KernelTestCase
{
    private function get(string $url): Response
    {
        return self::bootKernel(['environment' => 'test'])->handle(Request::create($url));
    }

    public static function hostProvider(): array
    {
        return [
            'beta' => ['beta.playstructs.com'],
            'another guild' => ['guild.example.test'],
        ];
    }

    /** @dataProvider hostProvider */
    public function testRobotsAllowsEverythingAndNamesTheHostsSitemap(string $host): void
    {
        // Plain http is what the app sees behind a proxy it doesn't trust.
        $response = $this->get("http://$host/robots.txt");

        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('text/plain; charset=UTF-8', $response->headers->get('Content-Type'));
        $this->assertSame(
            "User-agent: *\nAllow: /\n\nSitemap: https://$host/sitemap.xml\n",
            $response->getContent()
        );
    }

    /** @dataProvider hostProvider */
    public function testSitemapListsTheHostsPublicPages(string $host): void
    {
        $response = $this->get("http://$host/sitemap.xml");

        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('application/xml; charset=UTF-8', $response->headers->get('Content-Type'));

        $sitemap = simplexml_load_string($response->getContent());
        $this->assertNotFalse($sitemap);
        $this->assertSame(['' => 'http://www.sitemaps.org/schemas/sitemap/0.9'], $sitemap->getNamespaces());

        // /sector-blitz is a 404 while its feature is off, so it is only listed while on.
        $expected = ["https://$host/"];
        if (FeatureFlags::SECTOR_BLITZ) {
            $expected[] = "https://$host/sector-blitz";
        }
        $locations = [];
        foreach ($sitemap->url as $url) {
            $locations[] = (string) $url->loc;
        }
        $this->assertSame($expected, $locations);
    }
}
