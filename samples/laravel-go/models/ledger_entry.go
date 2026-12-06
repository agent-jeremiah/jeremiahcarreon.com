package models

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/fields"
)

// ErrAppendOnly is the error for any try to change or delete a ledger row.
var ErrAppendOnly = errors.New("the ledger is append only")

// LedgerEntry is one row of the ledger: a step, its values as text, and a
// short plain message. Rows are only ever added. The model refuses to
// change or delete one, and the table refuses too.
type LedgerEntry struct {
	ID                   int64     `json:"id"`
	PriorAuthorizationID *int64    `json:"prior_authorization_id"`
	Step                 string    `json:"step"`
	Message              string    `json:"message"`
	Data                 string    `json:"data"`
	CreatedAt            time.Time `json:"created_at"`
}

// Updating refuses every change to a row.
func (*LedgerEntry) Updating(context.Context, db.Values) error { return ErrAppendOnly }

// Deleting refuses every delete.
func (*LedgerEntry) Deleting(context.Context) error { return ErrAppendOnly }

// Log adds one row to the ledger. pa is nil for a press that was refused,
// because no prior authorization was started.
func Log(ctx context.Context, pa *PriorAuthorization, step string, data fields.List, message string) error {
	encoded, err := json.Marshal(data)
	if err != nil {
		return err
	}
	entry := LedgerEntry{Step: step, Message: message, Data: string(encoded)}
	if pa != nil {
		entry.PriorAuthorizationID = &pa.ID
	}

	return model.Create(ctx, &entry)
}
