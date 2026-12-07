<nav data-section="nav" class="top-0 z-10 border-b border-slate-200 bg-canvas sm:sticky">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <a href="#hero" class="text-sm font-semibold tracking-tight">{{ $resume->name() }}</a>
        <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600">
            <a href="#inspector" class="hover:text-ink">Workflows</a>
            <a href="#systems" class="hover:text-ink">Systems</a>
            <a href="#how" class="hover:text-ink">How I work</a>
            <a href="mailto:{{ $resume->email() }}" class="font-mono text-xs text-ink hover:underline">{{ $resume->email() }}</a>
        </div>
    </div>
</nav>
