package priorauth

import (
	"context"

	"go.laravel.com/model"

	"app/fields"
	"app/models"
)

// Trace is what a run did, beat by beat, built from its ledger rows. The
// run command prints one JSON line for each row, and the site's data
// panel reads those lines. The row's message is for the logs, and is left
// out.
func Trace(ctx context.Context, afterID int64) ([]string, error) {
	rows, err := model.Query[models.LedgerEntry]().Where("id", ">", afterID).OrderBy("id").Get(ctx)
	if err != nil {
		return nil, err
	}
	lines := make([]string, len(rows))
	for i, row := range rows {
		lines[i] = `{"step":` + string(fields.Quote(row.Step)) + `,"data":` + row.Data + `}`
	}

	return lines, nil
}
