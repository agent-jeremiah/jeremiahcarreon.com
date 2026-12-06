<?php

namespace App\PriorAuth;

use App\Models\LedgerEntry;
use App\Models\PriorAuthorization;
use App\Models\User;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\Notification as Alert;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Notification;
use InvalidArgumentException;

/**
 * Who hears an alert, and the ledger row that says so. The people come
 * from a role or from the job itself, never from a name or an address in
 * config. The ways come from alerts.by, through each alert's via().
 */
final class Alerts
{
    /** What each channel is, in plain words. */
    private const WAYS = ['mail' => 'email', 'vonage' => 'text', 'slack' => 'chat'];

    /**
     * Send one alert about this job to the people $to names, and add its
     * row to the ledger. $to is alerts.to unless the caller names another
     * setting. $then says what happens next, in one short sentence.
     */
    public static function send(PriorAuthorization $auth, Alert $alert, string $then, ?string $to = null): LedgerEntry
    {
        $to ??= config('prior-auth.alerts.to');
        $people = self::people($auth, $to);
        Notification::send($people, $alert);

        $ways = $alert->via(new AnonymousNotifiable);
        $who = self::who($to);
        // Only the in-charge role can be empty. The starter is always a user.
        $message = $people->isEmpty()
            ? 'Nobody holds the '.config('prior-auth.in_charge_role')." role, so nobody was told. {$then}"
            : ucfirst(self::spoken($to)).' '.($to === 'both' ? 'were' : 'was').' told by '.self::join(array_map(fn (string $way) => self::WAYS[$way], $ways)).". {$then}";

        return $auth->log('alert', [
            'to' => $who,
            'channels' => $people->isEmpty() ? 'none' : implode(', ', $ways),
            'message' => $alert->message(),
        ], $message);
    }

    /**
     * The people $to names: 'starter' is the user who started the job,
     * 'in-charge' is every user with the in_charge_role, and 'both' is
     * both, each person once.
     *
     * @return Collection<int, User>
     */
    public static function people(PriorAuthorization $auth, string $to): Collection
    {
        if (! in_array($to, ['starter', 'in-charge', 'both'], true)) {
            throw new InvalidArgumentException('An alert goes to the starter, the in-charge role, or both.');
        }

        $starter = $to === 'in-charge' ? collect() : User::query()->whereKey($auth->started_by)->get();
        $inCharge = $to === 'starter' ? collect() : User::query()->where('role', config('prior-auth.in_charge_role'))->orderBy('id')->get();

        return $starter->concat($inCharge)->unique('id')->values();
    }

    /** Who, for the ledger's data: a role or "starter", never a name. */
    private static function who(string $to): string
    {
        $role = config('prior-auth.in_charge_role');

        return match ($to) {
            'starter' => 'starter',
            'in-charge' => $role,
            'both' => "starter, {$role}",
        };
    }

    /** Who, for the ledger's message. */
    private static function spoken(string $to): string
    {
        $role = config('prior-auth.in_charge_role');

        return match ($to) {
            'starter' => 'the person who started it',
            'in-charge' => "the {$role}",
            'both' => "the person who started it and the {$role}",
        };
    }

    /** @param list<string> $words */
    private static function join(array $words): string
    {
        $last = array_pop($words);

        return match (count($words)) {
            0 => $last,
            1 => "{$words[0]} and {$last}",
            default => implode(', ', $words).", and {$last}",
        };
    }
}
