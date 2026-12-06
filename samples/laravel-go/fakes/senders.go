package fakes

import (
	"fmt"
	"sync"

	"app/models"
)

// Sender stands in for one way to send a letter: mail, fax, or email. It
// only records the letter. Nothing leaves the machine.
type Sender struct {
	Name string

	mu   sync.Mutex
	sent []models.Letter
}

// Send records the letter.
func (s *Sender) Send(letter models.Letter) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sent = append(s.sent, letter)
}

// Sent returns the letters this fake recorded.
func (s *Sender) Sent() []models.Letter {
	s.mu.Lock()
	defer s.mu.Unlock()

	return append([]models.Letter(nil), s.sent...)
}

// Senders are the ways a letter can go out, found by name.
type Senders []*Sender

// For returns the sender with this name.
func (s Senders) For(name string) (*Sender, error) {
	for _, sender := range s {
		if sender.Name == name {
			return sender, nil
		}
	}

	return nil, fmt.Errorf("there is no way to send a letter by %s", name)
}
