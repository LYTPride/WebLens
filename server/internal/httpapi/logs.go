package httpapi

import (
	"bufio"
	"io"
	"mime"
	"net/http"
	"strconv"
	"time"
	"unicode/utf8"

	"weblens/server/internal/cluster"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	"github.com/gin-gonic/gin"
)

// registerLogRoutes adds pod log endpoints.
func registerLogRoutes(r *gin.Engine, reg *cluster.Registry) {
	// Pod logs (supports follow)
	r.GET("/api/clusters/:id/pods/:namespace/:pod/logs", func(c *gin.Context) {
		id := c.Param("id")
		ns := c.Param("namespace")
		pod := c.Param("pod")
		container := c.Query("container")
		follow, _ := strconv.ParseBool(c.DefaultQuery("follow", "false"))
		previous, _ := strconv.ParseBool(c.DefaultQuery("previous", "false"))
		timestamps, _ := strconv.ParseBool(c.DefaultQuery("timestamps", "false"))
		tailLinesStr := c.Query("tailLines")
		sinceTimeStr := c.Query("sinceTime")

		var tailLines *int64
		if tailLinesStr != "" {
			if v, err := strconv.ParseInt(tailLinesStr, 10, 64); err == nil {
				tailLines = &v
			}
		}

		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}

		opts := &corev1.PodLogOptions{
			Container:  container,
			Follow:     follow,
			TailLines:  tailLines,
			Previous:   previous,
			Timestamps: timestamps,
		}

		if sinceTimeStr != "" {
			if parsed, err := time.Parse(time.RFC3339, sinceTimeStr); err == nil {
				opts.SinceTime = &metav1.Time{Time: parsed}
			}
		}

		req := client.CoreV1().Pods(ns).GetLogs(pod, opts)

		stream, err := req.Stream(c.Request.Context())
		if err != nil {
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		defer stream.Close()

		c.Header("Cache-Control", "no-store")
		if !follow {
			if c.Query("download") == "true" {
				c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": pod + "-" + container + "-all-logs.txt"}))
				c.Header("Content-Type", "text/plain; charset=utf-8")
				if _, err := io.Copy(c.Writer, stream); err != nil {
					c.Error(err)
				}
				return
			}
			writeLogSnapshot(c, stream)
			return
		}

		w := c.Writer
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Transfer-Encoding", "chunked")
		w.WriteHeader(http.StatusOK)

		flusher, ok := w.(http.Flusher)
		if !ok {
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": "streaming not supported"})
			return
		}

		reader := bufio.NewReader(stream)
		for {
			line, err := reader.ReadSlice('\n')
			if len(line) > 0 {
				if _, writeErr := w.Write(line); writeErr != nil {
					return
				}
				flusher.Flush()
			}
			if err != nil && err != bufio.ErrBufferFull {
				// EOF or context cancelled
				return
			}
		}
	})
}

const maxLogSnapshotBytes = 4 << 20

func writeLogSnapshot(c *gin.Context, stream io.Reader) {
	data, err := io.ReadAll(io.LimitReader(stream, maxLogSnapshotBytes))
	if err != nil {
		writeAPIError(c, http.StatusBadGateway, gin.H{"error": "读取日志失败"})
		return
	}
	// 上翻需要与实时日志重叠的末尾。超过上限时循环覆盖最旧的字节。
	offset := 0
	truncated := false
	if len(data) == maxLogSnapshotBytes {
		for {
			n, err := stream.Read(data[offset:])
			if n > 0 {
				truncated = true
				offset = (offset + n) % len(data)
			}
			if err == io.EOF {
				break
			}
			if err != nil {
				writeAPIError(c, http.StatusBadGateway, gin.H{"error": "读取日志失败"})
				return
			}
		}
	}

	if truncated {
		c.Header("X-Log-Truncated", "true")
	}
	// 环形缓冲区从 offset 起按时间顺序输出，跳过截断处不完整的 UTF-8 字符。
	first, second := data[offset:], data[:offset]
	if truncated {
		for len(first) > 0 && !utf8.RuneStart(first[0]) {
			first = first[1:]
		}
		if len(first) == 0 {
			for len(second) > 0 && !utf8.RuneStart(second[0]) {
				second = second[1:]
			}
		}
	}
	c.Data(http.StatusOK, "text/plain; charset=utf-8", first)
	if len(second) > 0 {
		_, _ = c.Writer.Write(second)
	}
}
