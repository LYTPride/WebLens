package httpapi

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/watch"
)

func TestWatchRespondsBeforeFirstEvent(t *testing.T) {
	for name, stream := range map[string]func(*gin.Context, string, string, watch.Interface){
		"resources": watchAndStream,
		"pods":      watchPodsStream,
	} {
		t.Run(name, func(t *testing.T) {
			w := watch.NewRaceFreeFake()
			router := gin.New()
			router.GET("/watch", func(c *gin.Context) { stream(c, "local", "demo", w) })
			server := httptest.NewServer(router)
			defer server.Close()

			client := server.Client()
			client.Timeout = 2 * time.Second
			resp, err := client.Get(server.URL + "/watch")
			if err != nil {
				t.Fatalf("idle watch did not respond: %v", err)
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("watch status: %s", resp.Status)
			}

			reader := bufio.NewReader(resp.Body)
			if line, err := reader.ReadString('\n'); err != nil || line != "\n" {
				t.Fatalf("watch opening line: %q, error: %v", line, err)
			}
			w.Add(&corev1.Pod{})
			var event struct{ Type watch.EventType }
			if err := json.NewDecoder(reader).Decode(&event); err != nil || event.Type != watch.Added {
				t.Fatalf("first event: %q, error: %v", event.Type, err)
			}
		})
	}
}
