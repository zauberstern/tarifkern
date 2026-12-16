<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Catalogue\PlzFactsProvider;
use App\Application\Chaos\ChaosSwitchboard;
use App\Application\Chaos\ChaoticSearchSlots;
use App\Application\QuoteSearch\QuoteEventLog;
use App\Application\QuoteSearch\RunQuoteSearch;
use App\Application\QuoteSearch\RunQuoteSearchHandler;
use App\Application\QuoteSearch\SearchEvents;
use App\Application\QuoteSearch\SearchLock;
use App\Application\QuoteSearch\StartedSearch;
use App\Application\QuoteSearch\StartQuoteSearch;
use App\Application\Shared\CommandBus;
use App\Domain\Pricing\RiskProfile;
use App\Domain\Shared\Cents;
use App\Domain\Shared\Plz;
use App\Infrastructure\Valkey\ValkeyConnection;
use App\Presentation\Http\VisitorChaos;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Needs the Compose stack including the `carriers` service, with APP_CHAOS=1.
 * One visitor's fault switches must never reach another visitor's search,
 * the shared carrier reply cache, the search log or the circuit breaker.
 */
#[Group('integration')]
final class ChaosPerVisitorTest extends KernelTestCase
{
    private ValkeyConnection $valkey;
    /** @var list<string> */
    private array $visitors = [];

    protected function setUp(): void
    {
        $this->valkey = $this->service(ValkeyConnection::class);
        $this->forgetBreaker('nordlicht');
    }

    protected function tearDown(): void
    {
        foreach ($this->visitors as $visitor) {
            $this->valkey->client()->del('chaos:visitor:'.$visitor);
        }
        $this->forgetBreaker('nordlicht');
        parent::tearDown();
    }

    public function testOneVisitorsFlakyCarrierStillQuotesForAnotherVisitor(): void
    {
        $tinkerer = $this->visitorWith(['nordlicht' => 'flaky']);
        $risk = self::freshRisk();

        $stranger = $this->search($risk, null);
        self::assertSame([], $this->degraded($stranger));
        self::assertCount(3, $this->quotesOf($stranger, 'nordlicht'));

        $own = $this->search(self::freshRisk(), $tinkerer);
        self::assertSame([['carrier' => 'nordlicht', 'reason' => 'unavailable']], $this->degraded($own));
        self::assertSame([], $this->quotesOf($own, 'nordlicht'));
    }

    public function testChaoticSearchesNeitherReadNorWriteTheSharedCache(): void
    {
        $risk = self::freshRisk();
        $clean = $this->search($risk, null);
        self::assertSame([], $this->degraded($clean));
        $cleanEvents = $this->log()->read($clean->searchId);

        $tinkerer = $this->visitorWith(['nordlicht' => 'flaky']);
        $chaotic = $this->search($risk, $tinkerer);

        self::assertNotSame($clean->searchId, $chaotic->searchId, 'the chaotic search joined the shared search');
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $chaotic->searchId);
        self::assertSame([['carrier' => 'nordlicht', 'reason' => 'unavailable']], $this->degraded($chaotic), 'nordlicht was served from the shared reply cache');

        $again = $this->search($risk, null);
        self::assertSame($clean->searchId, $again->searchId);
        self::assertTrue($again->complete, 'the clean result is no longer reusable');
        self::assertSame($cleanEvents, $this->log()->read($again->searchId));
    }

    public function testChaoticFailuresDoNotOpenTheSharedBreaker(): void
    {
        $tinkerer = $this->visitorWith(['nordlicht' => 'flaky']);
        for ($search = 0; $search < 4; ++$search) {
            $chaotic = $this->search(self::freshRisk(), $tinkerer);
            self::assertSame([['carrier' => 'nordlicht', 'reason' => 'unavailable']], $this->degraded($chaotic));
        }

        $clean = $this->search(self::freshRisk(), null);

        self::assertSame([], $this->degraded($clean), 'the breaker opened for everyone');
        self::assertCount(3, $this->quotesOf($clean, 'nordlicht'));
    }

    public function testSwitchesExpire(): void
    {
        $tinkerer = $this->visitorWith(['nordlicht' => 'slow']);
        $key = 'chaos:visitor:'.$tinkerer;

        $ttl = $this->valkey->client()->ttl($key);
        self::assertGreaterThan(1_790, $ttl);
        self::assertLessThanOrEqual(1_800, $ttl);

        $this->valkey->client()->expire($key, 60);
        $this->switchboard()->set($tinkerer, 'elbkiesel', 'dirty');
        self::assertGreaterThan(1_790, $this->valkey->client()->ttl($key), 'a new switch renews the lifetime of all of them');
        self::assertSame(['elbkiesel' => 'dirty', 'nordlicht' => 'slow'], $this->switchboard()->modesFor($tinkerer));
    }

    public function testChaosEndpointsSetTheVisitorCookie(): void
    {
        $first = $this->http('GET', '/api/v1/chaos');
        self::assertSame(Response::HTTP_OK, $first->getStatusCode());
        $cookie = self::visitorCookie($first);
        self::assertMatchesRegularExpression('/^[0-9a-f]{32}$/', (string) $cookie->getValue());
        self::assertTrue($cookie->isHttpOnly());
        self::assertSame(Cookie::SAMESITE_STRICT, $cookie->getSameSite());
        self::assertSame('/api', $cookie->getPath());
        self::assertFalse($cookie->isSecure(), 'plain HTTP cannot keep a Secure cookie');
        self::assertTrue(self::visitorCookie($this->http('GET', '/api/v1/chaos', https: true))->isSecure());

        $tinkerer = (string) $cookie->getValue();
        $this->visitors[] = $tinkerer;
        $set = $this->http('PUT', '/api/v1/chaos/nordlicht', $tinkerer, ['mode' => 'flaky']);
        self::assertSame(Response::HTTP_OK, $set->getStatusCode());
        self::assertSame(['nordlicht' => 'flaky'], self::active($set));
        self::assertNull(self::findVisitorCookie($set), 'a known visitor keeps their id');

        self::assertSame(['nordlicht' => 'flaky'], self::active($this->http('GET', '/api/v1/chaos', $tinkerer)));
        $stranger = $this->http('GET', '/api/v1/chaos');
        self::assertSame([], self::active($stranger));
        $this->visitors[] = (string) self::visitorCookie($stranger)->getValue();
        self::assertSame([], self::active($this->http('GET', '/api/v1/chaos', str_repeat('g', 32))), 'a malformed id is not looked up');
    }

    public function testASwitchForACarrierThatDoesNotExistIsRefused(): void
    {
        $tinkerer = $this->visitorWith([]);

        $refused = $this->http('PUT', '/api/v1/chaos/atlantis', $tinkerer, ['mode' => 'flaky']);

        self::assertSame(Response::HTTP_UNPROCESSABLE_ENTITY, $refused->getStatusCode());
        self::assertStringContainsString('"errorCode":"UNKNOWN_CARRIER"', (string) $refused->getContent());
        self::assertSame([], $this->switchboard()->modesFor($tinkerer));
        self::assertSame(0, $this->valkey->client()->exists('chaos:visitor:'.$tinkerer), 'nothing was stored for it');
    }

    /**
     * @param array<string, string> $modes
     */
    private function visitorWith(array $modes): string
    {
        $visitor = bin2hex(random_bytes(16));
        $this->visitors[] = $visitor;
        foreach ($modes as $carrier => $mode) {
            $this->switchboard()->set($visitor, $carrier, $mode);
        }

        return $visitor;
    }

    /**
     * Starts a search as the browser of `$visitor` would, then runs its fan-out to the end.
     */
    private function search(RiskProfile $risk, ?string $visitor): StartedSearch
    {
        $request = Request::create('/api/v1/quotes/searches', 'POST', cookies: null === $visitor ? [] : [VisitorChaos::COOKIE => $visitor]);
        $handler = $this->service(RunQuoteSearchHandler::class);
        $bus = new class($handler) implements CommandBus {
            public function __construct(private readonly RunQuoteSearchHandler $handler)
            {
            }

            public function dispatch(object $message): void
            {
                \assert($message instanceof RunQuoteSearch);
                ($this->handler)($message);
            }
        };
        $start = new StartQuoteSearch($this->service(PlzFactsProvider::class), $this->log(), $this->service(SearchLock::class), $bus, $this->service(ChaoticSearchSlots::class));

        $started = $start($risk->toPayload(), $this->service(VisitorChaos::class)->profileOf($request));
        self::assertTrue(SearchEvents::isComplete($this->log()->read($started->searchId)));

        return $started;
    }

    /**
     * @return list<mixed> what the final event reports as degraded
     */
    private function degraded(StartedSearch $search): array
    {
        $events = $this->log()->read($search->searchId);
        $degraded = $events[\count($events) - 1]['data']['degraded'] ?? null;
        self::assertIsArray($degraded);

        return array_values($degraded);
    }

    /**
     * @return list<string> tariff ids
     */
    private function quotesOf(StartedSearch $search, string $carrier): array
    {
        $tariffs = [];
        foreach ($this->log()->read($search->searchId) as $event) {
            if (SearchEvents::QUOTE === $event['type'] && $carrier === ($event['data']['carrierCode'] ?? null)) {
                $tariffId = $event['data']['tariffId'] ?? null;
                self::assertIsString($tariffId);
                $tariffs[] = $tariffId;
            }
        }

        return $tariffs;
    }

    /**
     * @param array<string, string> $body
     */
    private function http(string $method, string $uri, ?string $visitor = null, array $body = [], bool $https = false): Response
    {
        $request = Request::create(
            ($https ? 'https://localhost' : 'http://localhost').$uri,
            $method,
            cookies: null === $visitor ? [] : [VisitorChaos::COOKIE => $visitor],
            server: ['CONTENT_TYPE' => 'application/json'],
            content: [] === $body ? null : json_encode($body, \JSON_THROW_ON_ERROR),
        );
        $response = self::$kernel?->handle($request);
        self::assertInstanceOf(Response::class, $response);

        return $response;
    }

    private static function findVisitorCookie(Response $response): ?Cookie
    {
        foreach ($response->headers->getCookies() as $cookie) {
            if (VisitorChaos::COOKIE === $cookie->getName()) {
                return $cookie;
            }
        }

        return null;
    }

    private static function visitorCookie(Response $response): Cookie
    {
        $cookie = self::findVisitorCookie($response);
        self::assertNotNull($cookie, 'no tk_visitor cookie');

        return $cookie;
    }

    /**
     * @return array<mixed> the switches the response says are on
     */
    private static function active(Response $response): array
    {
        $body = json_decode((string) $response->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertIsArray($body);
        self::assertIsArray($body['active'] ?? null);

        return $body['active'];
    }

    private static function freshRisk(): RiskProfile
    {
        return RiskProfile::hausrat(Plz::of('60311'), 60, Cents::of(random_int(40, 4_000) * 100_000), Cents::of(0), 0, true);
    }

    private function forgetBreaker(string $carrier): void
    {
        $this->valkey->client()->del(["cb:{{$carrier}}:failures", "cb:{{$carrier}}:open", "cb:{{$carrier}}:probe"]);
    }

    private function switchboard(): ChaosSwitchboard
    {
        return $this->service(ChaosSwitchboard::class);
    }

    private function log(): QuoteEventLog
    {
        return $this->service(QuoteEventLog::class);
    }

    /**
     * @template T of object
     *
     * @param class-string<T> $class
     *
     * @return T
     */
    private function service(string $class): object
    {
        $service = self::getContainer()->get($class);
        self::assertInstanceOf($class, $service);

        return $service;
    }
}
