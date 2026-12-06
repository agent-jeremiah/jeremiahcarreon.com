package models

import "time"

// User is someone who uses the sample: staff, a prescriber, or the front
// desk. The role decides what they may do. The sample keeps no email
// address and no password.
type User struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
