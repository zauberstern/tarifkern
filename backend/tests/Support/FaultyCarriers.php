<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Application\Chaos\ChaosSwitchboard;
use Symfony\Component\HttpClient\DecoratorTrait;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * Makes simulated carriers misbehave for every caller, the way a real
 * outage would: the gateway asks with no chaos of its own and simply gets
 * a slow, dirty or failing answer.
 */
final class FaultyCarriers implements HttpClientInterface
{
    use DecoratorTrait;

    /** @var array<string, string> carrier code → mode */
    public array $faults = [];

    /**
     * @param array<string, mixed> $options
     */
    public function request(string $method, string $url, array $options = []): ResponseInterface
    {
        $carrier = preg_match('#/sim/([a-z]+)/#', $url, $match) ? $match[1] : '';
        if (isset($this->faults[$carrier])) {
            $options['headers'] = [ChaosSwitchboard::HEADER => $this->faults[$carrier]] + (\is_array($options['headers'] ?? null) ? $options['headers'] : []);
        }

        return $this->client->request($method, $url, $options);
    }
}
