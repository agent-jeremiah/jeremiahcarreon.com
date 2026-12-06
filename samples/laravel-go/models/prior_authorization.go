package models

import (
	"context"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"
)

// PriorAuthorization is one prior authorization for one patient. Its
// status moves from started to drafted, signed, and sent. It can also be
// stuck, failed, or waiting for a person in needs_review.
type PriorAuthorization struct {
	ID             int64     `json:"id"`
	IdempotencyKey string    `json:"idempotency_key"`
	Member         string    `json:"member"`
	StartedBy      int64     `json:"started_by"`
	Status         string    `json:"status"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// trouble: sent-twice

// StartOnce starts one prior authorization for this key, or finds the one
// the key already started. The key column is unique, and FirstOrCreate
// leans on that. So two presses with the same key, even at the same
// moment, get one row. started says which press came first.
func StartOnce(ctx context.Context, key, member string, user *User) (pa PriorAuthorization, started bool, err error) {
	return model.FirstOrCreate[PriorAuthorization](ctx,
		db.Values{"idempotency_key": key},
		db.Values{"member": member, "started_by": user.ID, "status": "started"},
	)
}

// end trouble

// SetStatus moves the prior authorization to a new status.
func (pa *PriorAuthorization) SetStatus(ctx context.Context, status string) error {
	return model.Update(ctx, pa, db.Values{"status": status})
}
