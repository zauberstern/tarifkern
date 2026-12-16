<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Presentation\Http\ProblemResponder;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\EventDispatcher\EventDispatcherInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\EventListener\ErrorListener;
use Symfony\Component\HttpKernel\KernelEvents;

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

    /** Answering stops the event, so Symfony's logger must have seen the error first. */
    public function testAnUnexpectedErrorIsLoggedBeforeItIsAnswered(): void
    {
        $dispatcher = self::bootKernel()->getContainer()->get('event_dispatcher');
        self::assertInstanceOf(EventDispatcherInterface::class, $dispatcher);

        $order = [];
        foreach ($dispatcher->getListeners(KernelEvents::EXCEPTION) as $listener) {
            if (\is_array($listener) && \is_object($listener[0]) && \is_string($listener[1])) {
                $order[] = $listener[0]::class.'::'.$listener[1];
            }
        }

        $logs = array_search(ErrorListener::class.'::logKernelException', $order, true);
        $answers = array_search(ProblemResponder::class.'::onException', $order, true);
        self::assertIsInt($logs);
        self::assertIsInt($answers);
        self::assertLessThan($answers, $logs);
    }
}
