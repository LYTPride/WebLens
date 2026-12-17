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

func streamWatch(c *gin.Context, id, ns string, w watch.Interface, project func(runtime.Object) any) {
	defer w.Stop()

	c.Writer.Header().Set("Content-Type", "application/json; charset=utf-8")
	if c.Writer.Header().Get("Cache-Control") == "" {
		c.Writer.Header().Set("Cache-Control", "no-cache")
	}
	// 关闭常见反向代理对响应体的缓冲，避免 watch 事件被攒批延迟（运维体感「一分钟才更新」）
	c.Writer.Header().Set("X-Accel-Buffering", "no")
	c.Writer.WriteHeader(http.StatusOK)

	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		log.Printf("watch cluster=%s namespace=%s: response writer does not support flush", id, ns)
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
			flusher.Flush()
		}
	}
}
