package httpapi

import (
	"context"
	"database/sql"
	"encoding/binary"
	"errors"
	"io"
	"net/http"
	"sync"
	"time"

	"weblens/server/internal/auth"
	"weblens/server/internal/cluster"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/client-go/kubernetes/scheme"
	"k8s.io/client-go/tools/remotecommand"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

var wsUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

// registerExecRoutes adds Pod exec WebSocket endpoint.
func registerExecRoutes(r *gin.Engine, reg *cluster.Registry, store *auth.Store) {
	r.GET("/api/clusters/:id/pods/:namespace/:pod/exec", func(c *gin.Context) {
		id := c.Param("id")
		ns := c.Param("namespace")
		podName := c.Param("pod")
		container := c.Query("container")

		restCfg, ok := reg.RestConfig(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}

		req := client.CoreV1().RESTClient().Post().
			Resource("pods").Namespace(ns).Name(podName).SubResource("exec")
		// Bash 自带用户、主机、工作目录和权限标记的提示符转义；sh 使用容器内的身份信息。
		opts := &corev1.PodExecOptions{
			Container: container,
			Command: []string{
				"/bin/sh", "-c",
				"export TERM=xterm-256color; " +
					"if command -v bash >/dev/null 2>&1; then " +
					"export PS1='\\u@\\h:\\w\\$ '; exec bash -li; " +
					"fi; " +
					"uid=$(id -u 2>/dev/null); user=$(id -un 2>/dev/null) || user=${uid:-unknown}; " +
					"host=$(hostname 2>/dev/null) || host=${HOSTNAME:-unknown}; " +
					"prompt='$'; if [ \"$uid\" = 0 ]; then prompt='#'; fi; " +
					"export PS1=\"$user@$host:\"'$PWD'\"$prompt \"; exec /bin/sh -i",
			},
			Stdin:  true,
			Stdout: true,
			Stderr: true,
			TTY:    true,
		}
		req.VersionedParams(opts, scheme.ParameterCodec)

		exec, err := remotecommand.NewSPDYExecutor(restCfg, "POST", req.URL())
		if err != nil {
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		conn, err := wsUpgrader.Upgrade(c.Writer, c.Request, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		streamCtx, cancelStream := context.WithCancel(c.Request.Context())
		defer cancelStream()
		revocationWatchDone := make(chan struct{})
		defer close(revocationWatchDone)

		_, hasUser := currentUser(c)
		tokenHash := currentSessionTokenHash(c)
		if !hasUser {
			_ = conn.WriteControl(
				websocket.CloseMessage,
				websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "authentication required"),
				time.Now().Add(time.Second),
			)
			return
		}
		go func() {
			ticker := time.NewTicker(5 * time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-revocationWatchDone:
					return
				case <-ticker.C:
					checkCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
					currentUser, _, sessionErr := store.ValidateSession(checkCtx, tokenHash, time.Now())
					shouldClose := errors.Is(sessionErr, sql.ErrNoRows) ||
						errors.Is(sessionErr, auth.ErrInvalidCredentials) ||
						errors.Is(sessionErr, auth.ErrUserDisabled)
					if sessionErr != nil && !shouldClose {
						cancel()
						continue
					}
					if sessionErr == nil {
						allowed, err := store.UserHasCapability(checkCtx, currentUser, id, ns, auth.CapabilityPodExec)
						if err != nil {
							cancel()
							continue
						}
						shouldClose = !allowed
					}
					cancel()
					if !shouldClose {
						continue
					}
					cancelStream()
					_ = conn.WriteControl(
						websocket.CloseMessage,
						websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "Shell session or permission revoked"),
						time.Now().Add(time.Second),
					)
					_ = conn.Close()
					return
				}
			}
		}()

		pipeR, pipeW := io.Pipe()
		defer pipeW.Close()

		// 旧客户端继续使用固定初始尺寸。只有收到确认的新客户端才会发送尺寸帧。
		resize := c.Query("resize") == "v1"
		sizeQueue := &terminalSizes{ctx: streamCtx, updates: make(chan remotecommand.TerminalSize, 1)}
		if resize {
			if err := conn.WriteMessage(websocket.TextMessage, []byte("resize-v1")); err != nil {
				return
			}
		} else {
			sizeQueue.updates <- remotecommand.TerminalSize{Width: 200, Height: 40}
		}

		writer := &wsWriter{conn: conn, mu: &sync.Mutex{}}
		go func() {
			defer pipeR.Close()
			err := exec.StreamWithContext(streamCtx, remotecommand.StreamOptions{
				Stdin:             pipeR,
				Stdout:            writer,
				Stderr:            writer,
				Tty:               true,
				TerminalSizeQueue: sizeQueue,
			})
			if streamCtx.Err() != nil {
				return
			}
			code := websocket.CloseNormalClosure
			if err != nil {
				code = websocket.CloseInternalServerErr
			}
			_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, ""), time.Now().Add(time.Second))
			_ = conn.Close() // shell 退出时同时解除 ReadMessage 的阻塞
		}()

		for {
			kind, data, err := conn.ReadMessage()
			if err != nil {
				break
			}
			if resize && kind == websocket.BinaryMessage {
				sizeQueue.update(data)
				continue
			}
			if _, err := pipeW.Write(data); err != nil {
				break
			}
		}
	})
}

type wsWriter struct {
	conn *websocket.Conn
	mu   *sync.Mutex
}

func (w *wsWriter) Write(p []byte) (n int, err error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	err = w.conn.WriteMessage(websocket.BinaryMessage, p)
	if err != nil {
		return 0, err
	}
	return len(p), nil
}

type terminalSizes struct {
	ctx     context.Context
	updates chan remotecommand.TerminalSize
}

// 单个 WebSocket 读取循环写入，只保留拖动过程中最新的列数和行数。
func (q *terminalSizes) update(data []byte) {
	if len(data) != 4 {
		return
	}
	size := remotecommand.TerminalSize{Width: binary.BigEndian.Uint16(data), Height: binary.BigEndian.Uint16(data[2:])}
	if size.Width == 0 || size.Height == 0 {
		return
	}
	select {
	case <-q.updates:
	default:
	}
	q.updates <- size
}

func (q *terminalSizes) Next() *remotecommand.TerminalSize {
	select {
	case <-q.ctx.Done():
		return nil
	case size := <-q.updates:
		return &size
	}
}
