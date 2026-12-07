<?php

namespace Tests\Feature;

use PHPUnit\Framework\TestCase;

/**
 * Asks a real PHP server for the page, the way `php artisan serve` runs it.
 * Laravel's own test client never sees headers that PHP adds on its way out,
 * such as X-Powered-By, so these checks need the real thing.
 */
class ServedPageTest extends TestCase
{
    /** @var resource|null */
    private static $server = null;

    private static int $port = 0;

    public static function setUpBeforeClass(): void
    {
        $web = dirname(__DIR__, 2);

        // Ask the system for a free port, then let it go for the server.
        $probe = stream_socket_server('tcp://127.0.0.1:0');
        self::$port = (int) substr(strrchr(stream_socket_get_name($probe, false), ':'), 1);
        fclose($probe);

        $router = $web.'/vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php';
        self::$server = proc_open(
            [PHP_BINARY, '-S', '127.0.0.1:'.self::$port, $router],
            [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
            $pipes,
            $web.'/public',
        );

        $deadline = microtime(true) + 10;
        while (microtime(true) < $deadline) {
            $socket = @fsockopen('127.0.0.1', self::$port, $errno, $errstr, 0.2);
            if ($socket) {
                fclose($socket);

                return;
            }
            usleep(50_000);
        }
        self::fail('The PHP server did not start.');
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$server) {
            proc_terminate(self::$server);
            proc_close(self::$server);
        }
    }

    /** @return array{status: string, headers: array<string, list<string>>} */
    private function fetch(string $path): array
    {
        $context = stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 10]]);
        file_get_contents('http://127.0.0.1:'.self::$port.$path, false, $context);
        $lines = http_get_last_response_headers();

        $headers = [];
        foreach (array_slice($lines, 1) as $line) {
            [$name, $value] = array_map('trim', explode(':', $line, 2));
            $headers[strtolower($name)][] = $value;
        }

        return ['status' => $lines[0], 'headers' => $headers];
    }

    public function test_the_served_page_does_not_say_what_runs_it(): void
    {
        $response = $this->fetch('/');

        // Proves the server answered with the page, so the checks below read real headers.
        $this->assertStringContainsString(' 200 ', $response['status']);
        $this->assertStringStartsWith('text/html', $response['headers']['content-type'][0] ?? '');

        $this->assertArrayNotHasKey('x-powered-by', $response['headers']);
    }

    public function test_the_served_page_sets_no_cookie(): void
    {
        $response = $this->fetch('/');

        $this->assertStringContainsString(' 200 ', $response['status']);
        $this->assertArrayNotHasKey('set-cookie', $response['headers']);
    }
}
