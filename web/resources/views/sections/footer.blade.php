<footer data-section="footer">
    <div class="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p class="font-mono text-xs text-slate-500">Next steps</p>
        <h2 class="mt-2 max-w-3xl text-3xl font-semibold tracking-tight">Hiring for a founding engineer, senior full-stack, or AI systems architect role?</h2>
        <p class="mt-3 max-w-3xl text-slate-600">
            I'm open to remote or SoCal hybrid roles. Or write to me if your team has a bottleneck that needs a 0-to-1 build.
        </p>
        <div class="mt-6 flex flex-wrap items-center gap-3">
            <a href="mailto:{{ $resume->email() }}" class="rounded-md bg-ink px-4 py-2.5 font-mono text-sm text-white hover:bg-slate-800">{{ $resume->email() }}</a>
            @foreach ($resume->profiles() as $network => $url)
                <a href="{{ $url }}" class="px-2 text-sm text-slate-600 underline-offset-4 hover:text-ink hover:underline">{{ $network }}</a>
            @endforeach
        </div>

        <div class="mt-16 border-t border-slate-200 pt-6 text-sm text-slate-500">
            <p class="font-medium text-slate-700">How this site is built</p>
            <p class="mt-1 max-w-3xl">
                An AI coding agent writes most of the code. I set the direction and approve every change.
                I review the tests in detail, because they define what correct means.
                For the rest, a second AI session reads each diff and gives me a summary before I approve.
            </p>
        </div>
    </div>
</footer>
