<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * PHP adds an X-Powered-By header with its version when expose_php is on.
 * The page has no reason to say what runs it, so the header is dropped
 * before the response goes out.
 */
class HidePoweredBy
{
    public function handle(Request $request, Closure $next): Response
    {
        header_remove('X-Powered-By');

        $response = $next($request);
        $response->headers->remove('X-Powered-By');

        return $response;
    }
}
