package models

import "time"

// Letter is the letter to the plan. The job drafts it, and it stays a
// draft until a prescriber signs it. Only a signed letter can be sent.
type Letter struct {
	ID                   int64     `json:"id"`
	PriorAuthorizationID int64     `json:"prior_authorization_id"`
	AddressedTo          string    `json:"addressed_to"`
	Subject              string    `json:"subject"`
	Text                 string    `json:"text"`
	SendBy               string    `json:"send_by"`
	State                string    `json:"state"`
	SignedBy             *int64    `json:"signed_by"`
	CreatedAt            time.Time `json:"created_at"`
	UpdatedAt            time.Time `json:"updated_at"`
}

// IsSigned says whether a prescriber has signed the letter.
func (l *Letter) IsSigned() bool {
	return l.State == "signed" && l.SignedBy != nil
}
