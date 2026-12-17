package httpapi

import (
	"context"
	"errors"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"log"
	"net"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

var errorCodes = map[int]string{
	http.StatusBadRequest:         "INVALID_REQUEST",
	http.StatusUnauthorized:       "UNAUTHENTICATED",
	http.StatusForbidden:          "KUBERNETES_FORBIDDEN",
	http.StatusNotFound:           "RESOURCE_NOT_FOUND",
	http.StatusConflict:           "RESOURCE_VERSION_CONFLICT",
	http.StatusRequestTimeout:     "REQUEST_TIMEOUT",
	http.StatusGatewayTimeout:     "REQUEST_TIMEOUT",
	http.StatusBadGateway:         "CLUSTER_UNAVAILABLE",
	http.StatusServiceUnavailable: "SERVICE_UNAVAILABLE",
}

// 保留旧客户端读取的 error 和业务 code，日志只记录路由模板。
func writeAPIError(c *gin.Context, status int, body gin.H) {
	id := uuid.NewString()
	if _, ok := body["code"]; !ok {
		code := errorCodes[status]
		if code == "" {
			code = "INTERNAL_ERROR"
		}
		if body["error"] == "cluster not found" {
			code = "CLUSTER_NOT_FOUND"
		}
		body["code"] = code
	}
	body["message"] = body["error"]
	body["requestId"] = id
	c.Header("X-Request-ID", id)
	risk := requestRule(c).risk
	if risk == "" {
		risk = "normal"
	}
	log.Printf("requestId=%s method=%s route=%s status=%d code=%v risk=%s", id, c.Request.Method, c.FullPath(), status, body["code"], risk)
	c.JSON(status, body)
}

// 保留旧处理器的 500 状态，按实际错误提供更精确的业务码。
func writeClusterError(c *gin.Context, err error) {
	body := gin.H{"error": err.Error()}
	var network net.Error
	switch {
	case apierrors.IsForbidden(err):
		body["code"] = "KUBERNETES_FORBIDDEN"
	case apierrors.IsNotFound(err):
		body["code"] = "RESOURCE_NOT_FOUND"
	case apierrors.IsConflict(err):
		body["code"] = "RESOURCE_VERSION_CONFLICT"
	case errors.Is(err, context.DeadlineExceeded), apierrors.IsTimeout(err), apierrors.IsServerTimeout(err):
		body["code"] = "REQUEST_TIMEOUT"
	case errors.As(err, &network):
		if network.Timeout() {
			body["code"] = "REQUEST_TIMEOUT"
		} else {
			body["code"] = "CLUSTER_UNAVAILABLE"
		}
	case apierrors.IsServiceUnavailable(err):
		body["code"] = "CLUSTER_UNAVAILABLE"
	}
	writeAPIError(c, http.StatusInternalServerError, body)
}
