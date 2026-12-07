<section id="systems" class="border-b border-slate-200">
    <div class="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p class="font-mono text-xs text-slate-500">Systems</p>
        <h2 class="mt-2 text-3xl font-semibold tracking-tight">Four systems I built</h2>
        <p class="mt-3 max-w-3xl text-slate-600">What each one replaced, what I built, and what changed. The numbers are the ones on my resume.</p>

        <div class="mt-10 grid gap-6 md:grid-cols-2">
            @foreach ($systems as $system)
                <article data-system="{{ $system['id'] }}" class="rounded-lg border border-slate-200 bg-white p-6">
                    <p class="font-mono text-xs text-slate-500">{{ $system['for'] }}</p>
                    <h3 class="mt-1 text-lg font-semibold">{{ $system['name'] }}</h3>
                    <dl class="mt-4 space-y-4 text-sm">
                        @if ($system['before'])
                            <div>
                                <dt class="font-mono text-xs text-slate-500">Before</dt>
                                <dd class="mt-1 text-slate-700">{{ $system['before'] }}</dd>
                            </div>
                        @endif
                        <div>
                            <dt class="font-mono text-xs text-slate-500">What I built</dt>
                            <dd class="mt-1">
                                <ul class="space-y-1 text-slate-700">
                                    @foreach ($system['built'] as $line)
                                        <li>{{ $line }}</li>
                                    @endforeach
                                </ul>
                            </dd>
                        </div>
                        <div class="border-t border-slate-100 pt-4">
                            <dt class="font-mono text-xs text-slate-500">Result</dt>
                            <dd class="mt-1">
                                <ul class="space-y-1 font-medium">
                                    @foreach ($system['result'] as $line)
                                        <li>{{ $line }}</li>
                                    @endforeach
                                </ul>
                            </dd>
                        </div>
                    </dl>
                </article>
            @endforeach
        </div>
    </div>
</section>
