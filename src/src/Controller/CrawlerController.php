<?php

namespace App\Controller;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * robots.txt and sitemap.xml. Routes rather than static files: both need absolute URLs, and each
 * guild serves its own host.
 */
class CrawlerController extends AbstractController
{
    #[Route('/robots.txt', name: 'app_robots', methods: ['GET'])]
    public function robots(): Response
    {
        return $this->render('crawler/robots.txt.twig', [],
            new Response(headers: ['Content-Type' => 'text/plain; charset=UTF-8']));
    }

    #[Route('/sitemap.xml', name: 'app_sitemap', methods: ['GET'])]
    public function sitemap(): Response
    {
        return $this->render('crawler/sitemap.xml.twig', [],
            new Response(headers: ['Content-Type' => 'application/xml; charset=UTF-8']));
    }
}
