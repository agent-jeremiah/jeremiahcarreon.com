<section id="hero" class="border-b border-slate-200">
    <div class="mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24">
        <p class="font-mono text-xs text-slate-500">
            {{ $resume->label() }}
            <span class="text-slate-300">·</span> Southern California
            <span class="text-slate-300">·</span> {{ $resume->availability() }}
        </p>
        <h1 class="mt-5 max-w-4xl text-4xl font-semibold tracking-tight sm:text-5xl">
            I sit with your operations team, find the bottlenecks, and build software that takes the busywork off their plate.
        </h1>
        <p class="mt-6 max-w-3xl text-lg text-slate-600">
            12 years taking B2B, ERP, and AI-enabled systems from concept to production, solo.
            I work with owners and their operations staff every day, and I own what I ship, on call.
        </p>
        <div class="mt-8 flex flex-wrap items-center gap-3">
            <a href="#inspector" class="rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800">Step through a workflow</a>
            <a href="mailto:{{ $resume->email() }}" class="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium hover:border-slate-400">Email me</a>
            @foreach ($resume->profiles() as $network => $url)
                <a href="{{ $url }}" class="px-2 text-sm text-slate-600 underline-offset-4 hover:text-ink hover:underline">{{ $network }}</a>
            @endforeach
        </div>

        <ul class="mt-12 grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 md:grid-cols-3">
            <li data-proof class="bg-white p-5">
                <p class="font-mono text-xs text-slate-500">Zero-downtime migration</p>
                <p class="mt-2 text-sm text-slate-700">
                    I moved a 20-year-old Classic ASP and SQL Server system to Laravel and PostgreSQL.
                    It serves <strong class="text-ink">1,500+ dealers and vendors</strong>, and the move had zero downtime.
                </p>
            </li>
            <li data-proof class="bg-white p-5">
                <p class="font-mono text-xs text-slate-500">AI in production</p>
                <p class="mt-2 text-sm text-slate-700">
                    I built a 12-tool MCP server that lets staff and AI agents work inside the ERP.
                    Beside it, an eBay support agent drafts buyer replies. <strong class="text-ink">83% are sent unedited</strong>, saving 40+ hours a week.
                </p>
            </li>
            <li data-proof class="bg-white p-5">
                <p class="font-mono text-xs text-slate-500">Tested on every commit</p>
                <p class="mt-2 text-sm text-slate-700">
                    <strong class="text-ink">4,800+ automated tests</strong> with over 90% coverage, run on every commit with GitHub Actions.
                </p>
            </li>
        </ul>
    </div>
</section>
