<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Application\Chaos\ChaosSwitchboard;
use App\Infrastructure\Valkey\ValkeyConnection;
use App\Presentation\Http\VisitorChaos;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Needs Valkey. Every changing API call is limited per client address; reads
 * are not. Each test uses addresses from the documentation ranges no one
 * else uses, so earlier runs leave nothing behind that counts. The kernel
 * runs as on the server: behind a TLS edge (TRUSTED_PROXIES, played from
 * TEST-NET-1), where the forwarded client is the one counted and the
 * forwarded scheme decides cookie security, and with only 127.0.0.1 exempt
 * (the dev stack exempts everyone).
 */
#[Group('integration')]
final class RateLimitTest extends KernelTestCase
{
    private const string EDGE = '192.0.2.10';
    private const array SERVER_LIKE = ['TRUSTED_PROXIES' => self::EDGE, 'RATE_LIMIT_EXEMPT' => '127.0.0.1'];

    /** @var array<string, array{mixed, mixed}> */
    private array $saved = [];
    /** @var list<string> */
    private array $visitors = [];

    protected function setUp(): void
    {
        foreach (self::SERVER_LIKE as $name => $value) {
            $this->saved[$name] = [$_ENV[$name] ?? null, $_SERVER[$name] ?? null];
            $_ENV[$name] = $_SERVER[$name] = $value;
        }
        self::bootKernel();
    }

    protected function tearDown(): void
    {
        $valkey = self::getContainer()->get(ValkeyConnection::class);
        self::assertInstanceOf(ValkeyConnection::class, $valkey);
        foreach ($this->visitors as $visitor) {
            $valkey->client()->del('chaos:visitor:'.$visitor);
        }
        parent::tearDown();
        foreach ($this->saved as $name => [$env, $server]) {
            if (null === $env) {
                unset($_ENV[$name]);
            } else {
                $_ENV[$name] = $env;
            }
            if (null === $server) {
                unset($_SERVER[$name]);
            } else {
                $_SERVER[$name] = $server;
            }
        }
        // Request keeps trusted proxies in static state; leave none behind for other tests.
        Request::setTrustedProxies([], Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_PROTO);
    }

    public function testThe31stSearchWithinAMinuteFromOneAddressIsRefusedAsAProblemWithRetryAfter(): void
    {
        $client = self::freshAddress();
        for ($i = 1; $i <= 30; ++$i) {
            self::assertSame(422, $this->invalidSearch($client)->getStatusCode(), "search {$i} was refused");
        }

        $refused = $this->invalidSearch($client);

        self::assertSame(429, $refused->getStatusCode());
        self::assertSame('application/problem+json', $refused->headers->get('Content-Type'));
        $problem = json_decode((string) $refused->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertIsArray($problem);
        self::assertSame('RATE_LIMITED', $problem['errorCode']);
        self::assertSame(429, $problem['status']);
        $retryAfter = (int) $refused->headers->get('Retry-After');
        self::assertGreaterThan(0, $retryAfter);
        self::assertLessThanOrEqual(61, $retryAfter, 'at most one window, rounded up to whole seconds');

        self::assertSame(422, $this->invalidSearch(self::freshAddress())->getStatusCode(), 'another address paid for this one');
    }

    public function testBindingsHaveATighterLimitOfTheirOwn(): void
    {
        $client = self::freshAddress();
        for ($i = 1; $i <= 10; ++$i) {
            self::assertNotSame(429, $this->send('POST', '/api/v1/bindings', $client)->getStatusCode(), "bind {$i} was refused");
        }

        self::assertSame(429, $this->send('POST', '/api/v1/bindings', $client)->getStatusCode());
        self::assertSame(429, $this->send('DELETE', '/api/v1/wallet/person', $client)->getStatusCode(), 'erasing shares the bind budget');
        self::assertSame(422, $this->invalidSearch($client)->getStatusCode(), 'searches have their own budget');
    }

    public function testChaosSwitchesShareTheSearchBudget(): void
    {
        $client = self::freshAddress();
        for ($i = 1; $i <= 30; ++$i) {
            $this->invalidSearch($client);
        }

        self::assertSame(429, $this->send('PUT', '/api/v1/chaos/nordlicht', $client, '{"mode":"slow"}')->getStatusCode());
    }

    public function testSearchesWithFaultSwitchesOnHaveATighterLimitOfTheirOwn(): void
    {
        $client = self::freshAddress();
        $tinkerer = $this->visitorWith(['nordlicht' => 'slow']);
        for ($i = 1; $i <= 6; ++$i) {
            self::assertSame(422, $this->invalidSearch($client, visitor: $tinkerer)->getStatusCode(), "chaotic search {$i} was refused");
        }

        $refused = $this->invalidSearch($client, visitor: $tinkerer);

        self::assertSame(429, $refused->getStatusCode());
        $problem = json_decode((string) $refused->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertIsArray($problem);
        self::assertSame('RATE_LIMITED', $problem['errorCode']);
        self::assertGreaterThan(0, (int) $refused->headers->get('Retry-After'));
        self::assertSame(422, $this->invalidSearch($client)->getStatusCode(), 'searches without switches keep their own budget');
    }

    public function testReadsAreNotLimited(): void
    {
        $client = self::freshAddress();
        for ($i = 1; $i <= 40; ++$i) {
            self::assertSame(200, $this->send('GET', '/api/v1/health/live', $client)->getStatusCode());
        }
    }

    public function testExemptAddressesAreNotLimited(): void
    {
        // Exempt here by RATE_LIMIT_EXEMPT, as the dev stack and local runs exempt their clients.
        for ($i = 1; $i <= 35; ++$i) {
            self::assertSame(422, $this->invalidSearch('127.0.0.1')->getStatusCode());
        }
    }

    public function testBehindTheEdgeEachForwardedClientHasItsOwnBudget(): void
    {
        $first = self::freshAddress();
        for ($i = 1; $i <= 30; ++$i) {
            self::assertSame(422, $this->invalidSearch(self::EDGE, $first)->getStatusCode());
        }

        self::assertSame(429, $this->invalidSearch(self::EDGE, $first)->getStatusCode());
        self::assertSame(422, $this->invalidSearch(self::EDGE, self::freshAddress())->getStatusCode(), 'the edge was limited, not the client');
    }

    public function testAForgedForwardedForFromOutsideTheEdgeIsIgnored(): void
    {
        $client = self::freshAddress();
        for ($i = 1; $i <= 30; ++$i) {
            $this->invalidSearch($client, self::freshAddress());
        }

        self::assertSame(429, $this->invalidSearch($client, self::freshAddress())->getStatusCode());
    }

    public function testTheVisitorCookieIsSecureWhenTheEdgeForwardsHttps(): void
    {
        $viaEdge = $this->send('GET', '/api/v1/chaos', self::EDGE, forwardedFor: self::freshAddress(), forwardedProto: 'https');
        self::assertSame(200, $viaEdge->getStatusCode());
        self::assertTrue(self::visitorCookie($viaEdge)->isSecure());

        $forged = $this->send('GET', '/api/v1/chaos', self::freshAddress(), forwardedProto: 'https');
        self::assertFalse(self::visitorCookie($forged)->isSecure(), 'a client outside the edge cannot claim HTTPS');
    }

    private function invalidSearch(string $remote, ?string $forwardedFor = null, ?string $visitor = null): Response
    {
        return $this->send('POST', '/api/v1/quotes/searches', $remote, '{"line":"hausrat","plz":"abc"}', $forwardedFor, visitor: $visitor);
    }

    /**
     * A chaos visitor with these switches on, set directly (a PUT would spend the search budget).
     *
     * @param array<string, string> $modes
     */
    private function visitorWith(array $modes): string
    {
        $visitor = bin2hex(random_bytes(16));
        $this->visitors[] = $visitor;
        $switchboard = self::getContainer()->get(ChaosSwitchboard::class);
        self::assertInstanceOf(ChaosSwitchboard::class, $switchboard);
        foreach ($modes as $carrier => $mode) {
            $switchboard->set($visitor, $carrier, $mode);
        }

        return $visitor;
    }

    private function send(string $method, string $uri, string $remote, string $body = '{}', ?string $forwardedFor = null, ?string $forwardedProto = null, ?string $visitor = null): Response
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'REMOTE_ADDR' => $remote];
        if (null !== $forwardedFor) {
            $server['HTTP_X_FORWARDED_FOR'] = $forwardedFor;
        }
        if (null !== $forwardedProto) {
            $server['HTTP_X_FORWARDED_PROTO'] = $forwardedProto;
        }
        $cookies = null === $visitor ? [] : [VisitorChaos::COOKIE => $visitor];
        $response = self::$kernel?->handle(Request::create('http://localhost'.$uri, $method, cookies: $cookies, server: $server, content: $body));
        self::assertInstanceOf(Response::class, $response);

        return $response;
    }

    /**
     * An address from 2001:db8::/32 (documentation only) that no earlier run used.
     */
    private static function freshAddress(): string
    {
        return '2001:db8:'.implode(':', str_split(bin2hex(random_bytes(12)), 4));
    }

    private static function visitorCookie(Response $response): Cookie
    {
        foreach ($response->headers->getCookies() as $cookie) {
            if (VisitorChaos::COOKIE === $cookie->getName()) {
                return $cookie;
            }
        }
        self::fail('no tk_visitor cookie');
    }
}
