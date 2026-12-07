<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $resume->name() }}</title>
    <meta name="description" content="I sit with operations teams, find the bottlenecks, and build the software that takes the busywork off their plate.">
    <link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/css/app.css">
    <script defer src="/js/alpine.min.js"></script>
</head>
<body class="bg-canvas font-sans text-ink antialiased">
    @include('sections.nav')
    <main>
        @include('sections.hero')
        @include('sections.inspector')
        @include('sections.systems')
        @include('sections.how')
    </main>
    @include('sections.footer')
</body>
</html>
