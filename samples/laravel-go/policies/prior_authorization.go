// Package policies says who may do what. The platform enforces this, not
// a prompt.
package policies

import (
	"context"

	"go.laravel.com/auth"

	"app/models"
)

// trouble: wrong-person

// StartPriorAuthorization lets staff and prescribers start one. A guest,
// with no user at all, is refused with its own message.
func StartPriorAuthorization() auth.GuestAbility[models.User] {
	return func(_ context.Context, user *models.User) error {
		switch {
		case user == nil:
			return auth.Deny("A guest may not start a prior authorization.")
		case user.Role == "staff" || user.Role == "prescriber":
			return nil
		default:
			return auth.Deny("Only staff may start a prior authorization.")
		}
	}
}

// SignLetter lets only a prescriber sign the letter.
func SignLetter(*models.PriorAuthorization) auth.GuestAbility[models.User] {
	return func(_ context.Context, user *models.User) error {
		switch {
		case user == nil:
			return auth.Deny("A guest may not sign the letter.")
		case user.Role == "prescriber":
			return nil
		default:
			return auth.Deny("Only a prescriber may sign the letter.")
		}
	}
}

// end trouble
