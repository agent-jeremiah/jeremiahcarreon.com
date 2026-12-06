package priorauth

import (
	"encoding/json"

	"app/data"
)

// RecordedModelReply returns the fields the letter needs, in order. In a
// live system a model would make this pick. Here it is a recorded model
// reply, read from data/recorded-pick.json. No model is called and no API
// key is used.
func RecordedModelReply() ([]string, error) {
	var reply struct {
		Reply struct {
			Fields []string `json:"fields"`
		} `json:"reply"`
	}
	if err := json.Unmarshal(data.RecordedPick, &reply); err != nil {
		return nil, err
	}

	return reply.Reply.Fields, nil
}
