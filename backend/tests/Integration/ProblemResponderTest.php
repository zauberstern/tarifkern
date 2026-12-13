<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;

#[Group('integration')]
final class ProblemResponderTest extends KernelTestCase
{
    public function testARefusedRequestLeavesAsAProblemDocumentWithAStableCode(): void
    {
        $response = self::bootKernel()->handle(
            Request::create('/api/v1/quotes/searches', 'POST', server: ['CONTENT_TYPE' => 'application/json'], content: '{"line":"hausrat","plz":"abc"}'),
        );

        self::assertSame(422, $response->getStatusCode());
        self::assertSame('application/problem+json', $response->headers->get('Content-Type'));
        self::assertStringContainsString('"errorCode":"INVALID_RISK_PROFILE"', (string) $response->getContent());
    }

    public function testAnUnknownRouteIsAProblemDocumentToo(): void
    {
        $response = self::bootKernel()->handle(Request::create('/api/v1/nothing-here'));

        self::assertSame(404, $response->getStatusCode());
        self::assertStringContainsString('"errorCode":"HTTP_404"', (string) $response->getContent());
    }
}
