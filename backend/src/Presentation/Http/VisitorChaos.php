<?php

declare(strict_types=1);

namespace App\Presentation\Http;

use App\Application\Chaos\ChaosProfile;
use App\Application\Chaos\ChaosSwitchboard;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Who set which fault switches. A visitor is an opaque random id in a cookie
 * the chaos drawer hands out; it says nothing about the person.
 */
final readonly class VisitorChaos
{
    public const string COOKIE = 'tk_visitor';

    public function __construct(
        private ChaosSwitchboard $switchboard,
        #[Autowire(env: 'bool:APP_CHAOS')] private bool $enabled,
    ) {
    }

    /**
     * @return string|null the caller's visitor id, if chaos is offered and the cookie holds a well-formed one
     */
    public function visitorOf(Request $request): ?string
    {
        $id = $request->cookies->getString(self::COOKIE);

        return $this->enabled && 1 === preg_match('/^[0-9a-f]{32}$/D', $id) ? $id : null;
    }

    /**
     * The switches that travel with this request's search or bind.
     */
    public function profileOf(Request $request): ChaosProfile
    {
        $visitor = $this->visitorOf($request);

        return null === $visitor ? ChaosProfile::none() : ChaosProfile::of($this->switchboard->modesFor($visitor));
    }

    /**
     * Gives a caller without a visitor id a new one (128 random bits).
     *
     * @return string the visitor id to act for
     */
    public function enrol(Request $request, Response $response): string
    {
        $visitor = $this->visitorOf($request);
        if (null !== $visitor) {
            return $visitor;
        }
        $visitor = bin2hex(random_bytes(16));
        // Script on the page never sees it, and other sites cannot send it.
        $response->headers->setCookie(Cookie::create(
            self::COOKIE,
            $visitor,
            path: '/api',
            secure: $request->isSecure(),
            httpOnly: true,
            sameSite: Cookie::SAMESITE_STRICT,
        ));

        return $visitor;
    }
}
