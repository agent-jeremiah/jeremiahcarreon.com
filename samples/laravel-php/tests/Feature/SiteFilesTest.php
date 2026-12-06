<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\File;
use Tests\TestCase;

/**
 * The site's code view reads site.json, the step marks in the flow file,
 * and the trouble marks wherever they are. These tests hold all three to
 * the shape the site expects.
 */
class SiteFilesTest extends TestCase
{
    private const STEPS = ['press', 'request', 'watch', 'alert', 'retry', 'answer', 'pick', 'letter', 'sign', 'send'];

    private const TROUBLES = ['ehr-down', 'sent-twice', 'wrong-person', 'missing-field'];

    private function site(): array
    {
        return json_decode(file_get_contents(base_path('site.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * The marks of one kind in a file, in order. Fails on a mark that opens
     * inside another, a mark that shares a line with code, or one that
     * never ends.
     *
     * @return list<array{id: string, body: string}>
     */
    private function marks(string $path, string $kind): array
    {
        $lines = file(base_path($path), FILE_IGNORE_NEW_LINES);
        $found = [];
        $open = null;
        $body = [];

        foreach ($lines as $number => $line) {
            $where = "{$path} line ".($number + 1);
            $opens = preg_match('#^\s*// (step|trouble): (\S+)$#', $line, $match);
            $ends = preg_match('#^\s*// end (step|trouble)$#', $line, $end);
            if ($opens) {
                $this->assertMatchesRegularExpression('/^[a-z0-9-]+$/', $match[2], "A mark id at {$where} has odd characters.");
                // No mark of either kind opens inside another.
                $this->assertNull($open, "A mark opens inside another at {$where}.");
                $open = [$match[1], $match[2]];
                $body = [];
            } elseif ($ends) {
                $this->assertNotNull($open, "A mark ends that never opened at {$where}.");
                $this->assertSame($open[0], $end[1], "A {$open[0]} mark is closed as a {$end[1]} at {$where}.");
                if ($open[0] === $kind) {
                    $found[] = ['id' => $open[1], 'body' => implode("\n", $body)];
                }
                $open = null;
            } else {
                $this->assertDoesNotMatchRegularExpression('#// (step:|trouble:|end step|end trouble)#', $line, "A mark shares {$where} with code.");
                $body[] = $line;
            }
        }
        $this->assertNull($open, "A mark in {$path} never ends.");

        return $found;
    }

    /** @return list<string> */
    private function appFiles(): array
    {
        return array_map(
            fn ($file) => 'app/'.str_replace('\\', '/', $file->getRelativePathname()),
            File::allFiles(base_path('app')),
        );
    }

    public function test_site_json_names_the_sample_and_its_two_commands(): void
    {
        $site = $this->site();

        $this->assertSame(['job', 'language', 'framework', 'beta', 'flow', 'files', 'runs', 'run', 'test'], array_keys($site));
        // The EHR is slow plays the run with --fail-at=request. The site
        // finds that run's trace under the trouble's name.
        $this->assertSame(['ehr-slow' => 'fail'], $site['runs']);
        $this->assertFileExists(base_path('trace-fail.json'));
        // The job on the site this sample is for, as the blueprints page
        // and the MCP server read it.
        $this->assertSame('prior-authorization', $site['job']);
        $this->assertSame('PHP', $site['language']);
        $this->assertSame('Laravel', $site['framework']);
        $this->assertFalse($site['beta']);
        $this->assertSame('app/PriorAuth/PriorAuthRun.php', $site['flow']);
        $this->assertSame('docker compose run --rm sample php artisan prior-auth:run', $site['run']);
        $this->assertSame('docker compose run --rm sample php artisan test', $site['test']);
    }

    public function test_every_file_site_json_lists_exists_and_has_a_title(): void
    {
        $site = $this->site();

        $this->assertSame($site['flow'], $site['files'][0]['path'], 'The flow file should be shown first.');
        foreach ($site['files'] as $file) {
            $this->assertSame(['path', 'title'], array_keys($file));
            $this->assertFileExists(base_path($file['path']));
            $this->assertNotSame('', trim($file['title']));
        }
    }

    public function test_the_flow_file_marks_each_step_once(): void
    {
        $ids = array_column($this->marks($this->site()['flow'], 'step'), 'id');

        $expected = self::STEPS;
        sort($expected);
        sort($ids);

        $this->assertSame($expected, $ids);
    }

    public function test_the_seven_storyboard_steps_are_marked_in_the_order_they_run(): void
    {
        $ids = array_column($this->marks($this->site()['flow'], 'step'), 'id');
        $storyboard = ['press', 'request', 'answer', 'pick', 'letter', 'sign', 'send'];

        $this->assertSame($storyboard, array_values(array_intersect($ids, $storyboard)));
    }

    public function test_no_step_mark_is_outside_the_flow_file(): void
    {
        foreach ($this->appFiles() as $path) {
            if ($path !== $this->site()['flow']) {
                $this->assertSame([], $this->marks($path, 'step'), "{$path} has a step mark.");
            }
        }
    }

    public function test_each_trouble_is_marked_once_in_a_file_site_json_lists(): void
    {
        $listed = array_column($this->site()['files'], 'path');
        $where = [];
        foreach ($this->appFiles() as $path) {
            foreach ($this->marks($path, 'trouble') as $mark) {
                $where[$mark['id']][] = $path;
                $this->assertNotSame('', trim($mark['body']), "The {$mark['id']} mark holds no code.");
            }
        }

        ksort($where);
        $troubles = self::TROUBLES;
        sort($troubles);
        $this->assertSame($troubles, array_keys($where));
        foreach ($where as $id => $paths) {
            $this->assertCount(1, $paths, "{$id} is marked more than once.");
            $this->assertContains($paths[0], $listed, "{$id} is marked in a file site.json does not list.");
        }
    }

    public function test_every_step_in_every_trace_has_a_mark(): void
    {
        foreach (glob(base_path('trace*.json')) as $trace) {
            foreach (file($trace, FILE_IGNORE_NEW_LINES) as $line) {
                $this->assertContains(json_decode($line, true)['step'], self::STEPS, basename($trace));
            }
        }
    }

    public function test_compose_has_the_command_service_and_a_queue_worker_and_no_network(): void
    {
        $compose = file_get_contents(base_path('compose.yaml'));
        $servicesPart = explode("\nvolumes:", explode("\nservices:\n", $compose)[1])[0];
        preg_match_all('/^  ([a-z-]+):$/m', $servicesPart, $services);

        $this->assertSame(['sample', 'worker'], $services[1]);
        // Every service runs with no network at all.
        $this->assertSame(2, substr_count($compose, 'network_mode: none'));
        $this->assertMatchesRegularExpression('/^  worker:\n(    .*\n)*?    command: .*php artisan queue:work/m', $compose);
        // The command service only runs when it is named, so
        // "docker compose up" starts the worker alone.
        $this->assertMatchesRegularExpression('/^  sample:\n(    .*\n)*?    profiles: \["cli"\]/m', $compose);
    }

    public function test_the_sample_data_holds_no_number_but_the_member_id(): void
    {
        foreach (['data/ehr.json', 'data/recorded-pick.json', 'data/letter.txt'] as $file) {
            $text = str_replace('SAMPLE-0001', '', file_get_contents(base_path($file)));
            $this->assertDoesNotMatchRegularExpression('/\d/', $text, "{$file} holds a number.");
        }
    }

    public function test_the_recorded_model_reply_says_what_it_is(): void
    {
        $reply = json_decode(file_get_contents(base_path('data/recorded-pick.json')), true);

        $this->assertStringContainsString('recorded model reply', $reply['note']);
        $this->assertStringContainsString('No model is called', $reply['note']);
    }
}
