package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestLogSnapshotLimit(t *testing.T) {
	const limit = maxLogSnapshotBytes
	for _, tc := range []struct {
		name  string
		input string
		want  string
	}{
		{"empty", "", ""},
		{"exact", strings.Repeat("x", limit), strings.Repeat("x", limit)},
		{"older lines", "old\n" + strings.Repeat("y", limit-4) + "new\n", strings.Repeat("y", limit-4) + "new\n"},
		{"multiple windows", strings.Repeat("x", 2*limit) + "last", strings.Repeat("x", limit-4) + "last"},
		{"exact wrap", strings.Repeat("x", limit) + strings.Repeat("z", limit), strings.Repeat("z", limit)},
		{"split rune", "中" + strings.Repeat("z", limit-2), strings.Repeat("z", limit-2)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			writeLogSnapshot(c, strings.NewReader(tc.input))
			if w.Code != http.StatusOK || w.Body.String() != tc.want {
				t.Fatalf("status=%d, bytes=%d, want 200 and latest %d bytes", w.Code, w.Body.Len(), len(tc.want))
			}
			if (w.Header().Get("X-Log-Truncated") == "true") != (len(tc.input) > limit) {
				t.Fatal("incorrect truncation signal")
			}
		})
	}
}
