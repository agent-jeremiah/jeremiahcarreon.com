<?php

namespace App\Policies;

use App\Models\PriorAuthorization;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Who may do what. The platform enforces this, not a prompt. A guest gets
 * no say at all: Laravel refuses a guest before either method runs,
 * because neither takes a null user.
 */
class PriorAuthorizationPolicy
{
    // trouble: wrong-person
    /** Start a prior authorization: staff and prescribers may. */
    public function create(User $user): Response
    {
        return in_array($user->role, ['staff', 'prescriber'], true)
            ? Response::allow()
            : Response::deny('Only staff may start a prior authorization.');
    }

    /** Sign its letter: only a prescriber may. */
    public function sign(User $user, PriorAuthorization $priorAuthorization): Response
    {
        return $user->role === 'prescriber'
            ? Response::allow()
            : Response::deny('Only a prescriber may sign the letter.');
    }
    // end trouble
}
