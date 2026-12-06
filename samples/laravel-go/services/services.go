// Package services holds the sample's fakes, one of each for the whole
// app, so the command and the tests see what each fake recorded.
package services

import (
	"context"

	laravel "go.laravel.com"
	"go.laravel.com/config"

	"app/fakes"
)

// Services are the sample's shared parts.
type Services struct {
	EHR     *fakes.EHR
	Senders fakes.Senders
	Mail    *fakes.Sender
	Fax     *fakes.Sender
	Email   *fakes.Sender
	Outbox  *fakes.Outbox
}

// New builds the services once, when the app starts.
func New(env *config.Env, app *laravel.App) Services {
	mail := &fakes.Sender{Name: "mail"}
	fax := &fakes.Sender{Name: "fax"}
	email := &fakes.Sender{Name: "email"}

	return Services{
		EHR:     &fakes.EHR{},
		Senders: fakes.Senders{mail, fax, email},
		Mail:    mail,
		Fax:     fax,
		Email:   email,
		Outbox:  &fakes.Outbox{},
	}
}

// From returns the services of the app that ctx belongs to.
func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}
