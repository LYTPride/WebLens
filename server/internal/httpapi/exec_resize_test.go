package httpapi

import (
	"context"
	"testing"

	"k8s.io/client-go/tools/remotecommand"
)

func TestTerminalSizes(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	q := terminalSizes{ctx: ctx, updates: make(chan remotecommand.TerminalSize, 1)}
	q.update([]byte{0, 80, 0, 24})
	q.update([]byte{1, 44, 0, 42})
	q.update([]byte{1, 0})
	q.update([]byte{0, 0, 0, 24})
	q.update([]byte{0, 80, 0, 0})
	if got := q.Next(); got == nil || got.Width != 300 || got.Height != 42 {
		t.Fatalf("unexpected terminal size: %v", got)
	}
	cancel()
	if q.Next() != nil {
		t.Fatal("expected cancelled queue to stop")
	}
}
