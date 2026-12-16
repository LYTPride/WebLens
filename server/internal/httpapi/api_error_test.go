package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/runtime/schema"
)

func TestErrorEnvelope(t *testing.T) {
	for _, tt := range []struct {
		code   string
		status int
		err    error
	}{
		{"RESOURCE_VERSION_CONFLICT", 409, nil},
		{"WEBLENS_ROLE_FORBIDDEN", 403, nil},
		{"REQUEST_TIMEOUT", 500, context.DeadlineExceeded},
		{"RESOURCE_NOT_FOUND", 500, apierrors.NewNotFound(schema.GroupResource{Resource: "pods"}, "pod")},
	} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/clusters/c/pods/default/p", nil)
		if tt.err != nil {
			writeClusterError(c, tt.err)
		} else {
			payload := gin.H{"error": "original"}
			if tt.status == 403 {
				payload["code"] = tt.code
			}
			writeAPIError(c, tt.status, payload)
		}
		var body map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if w.Code != tt.status || body["code"] != tt.code || body["message"] == "" || body["message"] != body["error"] || body["requestId"] == "" || body["requestId"] != w.Header().Get("X-Request-ID") {
			t.Errorf("%d %+v", w.Code, body)
		}
	}
}
