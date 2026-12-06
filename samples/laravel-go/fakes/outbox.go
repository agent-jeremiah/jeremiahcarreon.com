package fakes

import "sync"

// OutboxMessage is one alert message the outbox holds.
type OutboxMessage struct {
	Channel string
	Text    string
}

// Outbox is where the alert channels write in this sample. Nothing in it
// is sent.
type Outbox struct {
	mu       sync.Mutex
	messages []OutboxMessage
}

// Add puts one message in the outbox.
func (o *Outbox) Add(channel, text string) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.messages = append(o.messages, OutboxMessage{channel, text})
}

// Messages returns what the outbox holds, in order.
func (o *Outbox) Messages() []OutboxMessage {
	o.mu.Lock()
	defer o.mu.Unlock()

	return append([]OutboxMessage(nil), o.messages...)
}
