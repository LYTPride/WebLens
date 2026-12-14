package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestLogSnapshotLimit(t *testing.T) {
	for _, size := range []int{0, maxLogSnapshotBytes, maxLogSnapshotBytes + 10} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		stream := strings.NewReader(strings.Repeat("x", size))
		writeLogSnapshot(c, stream)
		if size <= maxLogSnapshotBytes {
			if w.Code != http.StatusOK || w.Body.Len() != size {
				t.Errorf("unexpected response at %d bytes", size)
			}
		} else if w.Code != http.StatusRequestEntityTooLarge || stream.Len() != 9 {
			t.Fatal("oversized preview must stop after reading limit + 1")
		}
	}
}
