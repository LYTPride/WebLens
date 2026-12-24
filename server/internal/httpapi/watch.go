package httpapi

import (
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/watch"
)

// watchAndStream 是通用的 Kubernetes Watch 封装：将 watch.Interface 输出为按行 JSON 事件流
func watchAndStream(c *gin.Context, id, ns string, w watch.Interface) {
	streamWatch(c, id, ns, w, nil)
}

// Watch 建立后立即发送空行，让等待首个响应体分块的代理也能转发响应。
// 前端按行读取时跳过空行，无需等待首个资源事件即可确认连接。
func startWatchStream(w gin.ResponseWriter) error {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if w.Header().Get("Cache-Control") == "" {
		w.Header().Set("Cache-Control", "no-cache")
	}
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	if _, err := w.WriteString("\n"); err != nil {
		return err
	}
	w.Flush()
	return nil
}

func streamWatch(c *gin.Context, id, ns string, w watch.Interface, project func(runtime.Object) any) {
	defer w.Stop()

	if err := startWatchStream(c.Writer); err != nil {
		return
	}

	enc := json.NewEncoder(c.Writer)

	for {
		select {
		case <-c.Request.Context().Done():
			return
		case ev, ok := <-w.ResultChan():
			if !ok {
				return
			}
			var object any = ev.Object
			if project != nil {
				if ev.Type == watch.Error {
					return
				}
				object = project(ev.Object)
				if object == nil {
					continue
				}
			}
			out := struct {
				Type         watch.EventType `json:"type"`
				Object       interface{}     `json:"object"`
				ServerTimeMs int64           `json:"serverTimeMs"`
			}{
				Type:         ev.Type,
				Object:       object,
				ServerTimeMs: time.Now().UnixMilli(),
			}
			if err := enc.Encode(&out); err != nil {
				log.Printf("watch encode error cluster=%s namespace=%s: %v", id, ns, err)
				return
			}
			c.Writer.Flush()
		}
	}
}
