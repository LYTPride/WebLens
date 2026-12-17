package httpapi

import (
	"context"
	"database/sql"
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

		// 终端大小：为避免 shell 认为列宽过小导致长命令/历史行频繁回到行首覆盖，
		// 这里提供一个固定的、略大的 TerminalSizeQueue，至少让容器侧认为有足够宽度。
		sizeQueue := &fixedSizeQueue{
			size: remotecommand.TerminalSize{
				Width:  200,
				Height: 40,
			},
		}

		writer := &wsWriter{conn: conn, mu: &sync.Mutex{}}
		go func() {
			defer pipeR.Close()
			_ = exec.StreamWithContext(streamCtx, remotecommand.StreamOptions{
				Stdin:             pipeR,
				Stdout:            writer,
				Stderr:            writer,
				Tty:               true,
				TerminalSizeQueue: sizeQueue,
			})
		}()

		for {
			_, data, err := conn.ReadMessage()
			if err != nil {
				break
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

// fixedSizeQueue implements remotecommand.TerminalSizeQueue with a single fixed size.
// 这里只需要在会话开始时给容器一个相对宽裕的终端尺寸，后续不再动态调整。
type fixedSizeQueue struct {
	size remotecommand.TerminalSize
	sent bool
}

func (q *fixedSizeQueue) Next() *remotecommand.TerminalSize {
	if q.sent {
		return nil
	}
	q.sent = true
	return &q.size
}
