@php
    $kindStyles = [
        'code' => 'border-slate-200 bg-slate-100 text-slate-700',
        'model' => 'border-sky-200 bg-sky-50 text-sky-800',
        'person' => 'border-amber-200 bg-amber-50 text-amber-800',
    ];
@endphp
<section id="inspector" class="border-b border-slate-200 bg-slate-50" x-data="{ w: 0, s: 0 }">
    <div class="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <p class="font-mono text-xs text-slate-500">Workflows</p>
        <h2 class="mt-2 text-3xl font-semibold tracking-tight">Pick a workflow. Step through how it runs.</h2>

        <p data-illustration-notice class="mt-4 max-w-3xl rounded-md border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700">
            <strong class="font-semibold text-ink">This is an illustration.</strong>
            It is not a record from a real system. Every name, message, and record in it is invented.
            The steps show how I build this kind of workflow. The line under each title is what my resume says the real one did.
        </p>

        <div class="mt-8 grid grid-cols-2 gap-2 lg:grid-cols-4">
            @foreach ($workflows as $i => $workflow)
                <button type="button"
                    @click="w = {{ $i }}; s = 0"
                    :aria-pressed="w === {{ $i }}"
                    :class="w === {{ $i }} ? 'border-ink bg-ink text-white' : 'border-slate-200 bg-white text-ink hover:border-slate-400'"
                    class="rounded-md border px-4 py-3 text-left">
                    <span class="block font-mono text-xs opacity-70">{{ $workflow['tab'] }}</span>
                    <span class="mt-0.5 block text-sm font-medium">{{ $workflow['title'] }}</span>
                </button>
            @endforeach
        </div>

        @foreach ($workflows as $i => $workflow)
            <div data-workflow="{{ $workflow['id'] }}" x-show="w === {{ $i }}" @if ($i > 0) x-cloak @endif
                class="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div class="border-b border-slate-200 px-5 py-4">
                    <h3 class="text-lg font-semibold">{{ $workflow['title'] }}</h3>
                    <p data-resume-line class="mt-1 text-sm text-slate-600">
                        <span class="font-mono text-xs text-slate-500">From my resume:</span>
                        {{ $workflow['resume'] }}
                    </p>
                </div>

                <ol class="divide-y divide-slate-100">
                    @foreach ($workflow['steps'] as $j => $step)
                        <li data-step="{{ $step['code'] }}">
                            <button type="button" @click="s = {{ $j }}" :aria-expanded="s === {{ $j }}"
                                :class="s === {{ $j }} ? 'bg-slate-50' : 'hover:bg-slate-50'"
                                class="flex w-full items-start gap-4 px-5 py-4 text-left">
                                <span :class="s >= {{ $j }} ? 'border-ink bg-ink text-white' : 'border-slate-300 text-slate-500'"
                                    class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border font-mono text-xs">{{ $j + 1 }}</span>
                                <span class="min-w-0 flex-1">
                                    <span class="block font-mono text-xs text-slate-500">{{ $step['code'] }}</span>
                                    <span class="mt-0.5 block text-sm font-medium">{{ $step['title'] }}</span>
                                </span>
                                <span data-step-kind class="shrink-0 rounded border px-2 py-0.5 font-mono text-xs {{ $kindStyles[$step['kind']] }}">{{ \App\Inspector::KINDS[$step['kind']] }}</span>
                            </button>
                            <div x-show="s === {{ $j }}" @if ($j > 0) x-cloak @endif class="grid gap-4 px-5 pb-5 lg:grid-cols-2 lg:pl-15">
                                <div class="space-y-3 text-sm">
                                    <p><span class="block font-mono text-xs text-slate-500">What happens</span>{{ $step['what'] }}</p>
                                    <p><span class="block font-mono text-xs text-slate-500">How I build it</span>{{ $step['how'] }}</p>
                                </div>
                                <div>
                                    <p class="font-mono text-xs text-slate-500">Payload, invented</p>
                                    <pre data-step-payload class="mt-1 overflow-x-auto rounded-md bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">{{ \App\Inspector::print($step['payload']) }}</pre>
                                </div>
                            </div>
                        </li>
                    @endforeach
                </ol>

                <div class="flex items-center justify-between border-t border-slate-200 px-5 py-3">
                    <button type="button" @click="s = Math.max(0, s - 1)" :disabled="s === 0"
                        class="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-400 disabled:opacity-40">Previous step</button>
                    <button type="button" @click="s = Math.min({{ count($workflow['steps']) - 1 }}, s + 1)" :disabled="s === {{ count($workflow['steps']) - 1 }}"
                        class="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:bg-slate-800 disabled:opacity-40">Next step</button>
                </div>
            </div>
        @endforeach
    </div>
</section>
