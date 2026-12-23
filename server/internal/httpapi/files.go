package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"weblens/server/internal/cluster"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/scheme"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/remotecommand"

	"github.com/gin-gonic/gin"
)

type fileEntry struct {
	Name string `json:"name"`
	Type string `json:"type"` // "file" | "dir"
	Size int64  `json:"size"` // -1 表示未知；dir 通常为 -1
	// Mtime 为可选的修改时间（Unix 秒），由 stat -c %Y 取得；nil 表示未知
	Mtime       *int64  `json:"mtime,omitempty"`
	Group       string  `json:"group,omitempty"`
	GID         *uint32 `json:"gid,omitempty"`
	Permissions string  `json:"permissions,omitempty"`
}

type listFilesResponse struct {
	Path  string      `json:"path"`
	Items []fileEntry `json:"items"`
}

// 使用 shell 展开保留文件名中的空白。每项仅调用一次 stat，不读取 FIFO 等特殊文件。
const listFilesScript = `
export LC_ALL=C
cd "$1" || exit 2
[ -r . ] || { printf 'Permission denied\n' >&2; exit 2; }
for n in .[!.]* ..?* *; do
    [ -e "./$n" ] || [ -L "./$n" ] || continue
    meta=$(stat -c '%s %Y %A %g %G' "./$n" 2>/dev/null) || meta='-1 '
    kind=file
    size=${meta%% *}
    if [ -d "./$n" ] && [ ! -L "./$n" ]; then
        kind=dir
        size=-1
    fi
    printf '%s\t%s\t%s\t%s\n\000' "$n" "$kind" "$size" "${meta#* }"
done`

func registerFileRoutes(r *gin.Engine, reg *cluster.Registry) {
	// List directory
	r.GET("/api/clusters/:id/pods/:namespace/:pod/files", func(c *gin.Context) {
		id, ns, podName := c.Param("id"), c.Param("namespace"), c.Param("pod")
		container := c.Query("container")
		p := c.DefaultQuery("path", "/")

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

		stdout, stderr, err := execInPodCapture(
			c.Request.Context(),
			restCfg,
			client,
			ns,
			podName,
			container,
			[]string{"/bin/sh", "-c", listFilesScript, "list", p},
			5*time.Second,
		)
		if err != nil {
			msg := strings.TrimSpace(stderr)
			if strings.Contains(msg, "No such file or directory") || strings.Contains(msg, "can't cd to") {
				writeAPIError(c, http.StatusNotFound, gin.H{"error": "路径不存在，请检查"})
				return
			}
			if msg == "" {
				msg = err.Error()
			}
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": msg})
			return
		}
		items := parseFileEntries(stdout)
		c.JSON(http.StatusOK, &listFilesResponse{Path: p, Items: items})
	})

	// Mkdir
	r.POST("/api/clusters/:id/pods/:namespace/:pod/files/mkdir", func(c *gin.Context) {
		id, ns, podName := c.Param("id"), c.Param("namespace"), c.Param("pod")
		container := c.Query("container")
		var body struct {
			Path string `json:"path"`
		}
		if err := c.ShouldBindJSON(&body); err != nil || strings.TrimSpace(body.Path) == "" {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "请提供 path"})
			return
		}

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

		p := strings.ReplaceAll(body.Path, `'`, `'\''`)
		_, stderr, err := execInPodCapture(
			c.Request.Context(),
			restCfg,
			client,
			ns,
			podName,
			container,
			[]string{"/bin/sh", "-c", fmt.Sprintf(`mkdir -p '%s'`, p)},
			10*time.Second,
		)
		if err != nil {
			msg := strings.TrimSpace(stderr)
			if msg == "" {
				msg = err.Error()
			}
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": msg})
			return
		}
		c.Status(http.StatusOK)
	})

	// Rename
	r.POST("/api/clusters/:id/pods/:namespace/:pod/files/rename", func(c *gin.Context) {
		id, ns, podName := c.Param("id"), c.Param("namespace"), c.Param("pod")
		container := c.Query("container")
		var body struct {
			From string `json:"from"`
			To   string `json:"to"`
		}
		if err := c.ShouldBindJSON(&body); err != nil || strings.TrimSpace(body.From) == "" || strings.TrimSpace(body.To) == "" {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "请提供 from/to"})
			return
		}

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

		from := strings.ReplaceAll(body.From, `'`, `'\''`)
		to := strings.ReplaceAll(body.To, `'`, `'\''`)
		_, stderr, err := execInPodCapture(
			c.Request.Context(),
			restCfg,
			client,
			ns,
			podName,
			container,
			[]string{"/bin/sh", "-c", fmt.Sprintf(`mv '%s' '%s'`, from, to)},
			10*time.Second,
		)
		if err != nil {
			msg := strings.TrimSpace(stderr)
			if msg == "" {
				msg = err.Error()
			}
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": msg})
			return
		}
		c.Status(http.StatusOK)
	})

	// Delete
	r.POST("/api/clusters/:id/pods/:namespace/:pod/files/delete", func(c *gin.Context) {
		id, ns, podName := c.Param("id"), c.Param("namespace"), c.Param("pod")
		container := c.Query("container")
		var body struct {
			Paths []string `json:"paths"`
		}
		if err := c.ShouldBindJSON(&body); err != nil || len(body.Paths) == 0 {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "请提供 paths"})
			return
		}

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

		var quoted []string
		for _, p := range body.Paths {
			if strings.TrimSpace(p) == "" {
				continue
			}
			quoted = append(quoted, fmt.Sprintf("'%s'", strings.ReplaceAll(p, `'`, `'\''`)))
		}
		if len(quoted) == 0 {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "paths 为空"})
			return
		}

		_, stderr, err := execInPodCapture(
			c.Request.Context(),
			restCfg,
			client,
			ns,
			podName,
			container,
			[]string{"/bin/sh", "-c", "rm -rf -- " + strings.Join(quoted, " ")},
			30*time.Second,
		)
		if err != nil {
			msg := strings.TrimSpace(stderr)
			if msg == "" {
				msg = err.Error()
			}
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": msg})
			return
		}
		c.Status(http.StatusOK)
	})

	// Download (as tar)
	r.GET("/api/clusters/:id/pods/:namespace/:pod/files/download", func(c *gin.Context) {
		id, ns, podName := c.Param("id"), c.Param("namespace"), c.Param("pod")
		container := c.Query("container")
		paths := c.QueryArray("path")
		if len(paths) == 0 {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "请提供 path"})
			return
		}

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

		// tar -cf - 支持多次 -C，因此我们把每个绝对路径拆成（dir, base）
		// 第一版：要求容器内有 tar；否则返回明确错误。
		var parts []string
		parts = append(parts, "tar", "-cf", "-")
		for _, p := range paths {
			if strings.TrimSpace(p) == "" {
				continue
			}
			clean := path.Clean(p)
			if !strings.HasPrefix(clean, "/") {
				clean = "/" + clean
			}
			dir := path.Dir(clean)
			base := path.Base(clean)
			parts = append(parts, "-C", dir, "./"+base)
		}
		if len(parts) <= 3 {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "path 为空"})
			return
		}

		c.Writer.Header().Set("Content-Type", "application/x-tar")
		c.Writer.Header().Set("Content-Disposition", `attachment; filename="weblens-files.tar"`)
		// 浏览器请求带完成标记的流，区分成功和 tar 在响应中途失败。
		verified := c.Query("completion") == "v1"
		if verified {
			c.Header("X-CloudScope-Completion", "v1")
		}

		stderr, err := execInPodStreamStdout(
			c.Request.Context(),
			restCfg,
			client,
			ns,
			podName,
			container,
			parts,
			c.Writer,
			2*time.Minute,
		)
		if err != nil {
			if !c.Writer.Written() {
				c.Writer.Header().Del("Content-Disposition")
				c.Writer.Header().Del("Content-Type")
				msg := strings.TrimSpace(stderr)
				if msg == "" {
					msg = err.Error()
				}
				writeAPIError(c, http.StatusInternalServerError, gin.H{"error": msg})
			}
			return
		}
		if verified {
			_, _ = c.Writer.Write([]byte("CloudScope-Tar-Complete"))
		}
	})

	// Upload (multipart): form fields: path, file
	r.POST("/api/clusters/:id/pods/:namespace/:pod/files/upload", func(c *gin.Context) {
		id, ns, podName := c.Param("id"), c.Param("namespace"), c.Param("pod")
		container := c.Query("container")
		dstPath := c.PostForm("path")
		if strings.TrimSpace(dstPath) == "" {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "请提供 path"})
			return
		}

		fh, err := c.FormFile("file")
		if err != nil {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "请提供 file"})
			return
		}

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

		file, err := fh.Open()
		if err != nil {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		defer file.Close()

		p := strings.ReplaceAll(dstPath, `'`, `'\''`)
		// 通过 cat 重定向写入文件；第一版不做权限/原子替换。
		cmd := []string{"/bin/sh", "-c", fmt.Sprintf(`cat > '%s'`, p)}
		stderr, err := execInPodStreamStdin(
			c.Request.Context(),
			restCfg,
			client,
			ns,
			podName,
			container,
			cmd,
			file,
			2*time.Minute,
		)
		if err != nil {
			msg := strings.TrimSpace(stderr)
			if msg == "" {
				msg = err.Error()
			}
			writeAPIError(c, http.StatusInternalServerError, gin.H{"error": msg})
			return
		}
		c.Status(http.StatusOK)
	})
}

func parseFileEntries(out string) []fileEntry {
	// NUL 不会出现在文件名中。旧的逐行输出仍可解析。
	framed := strings.Contains(out, "\x00")
	separator := "\n"
	if framed {
		separator = "\n\x00"
	}
	lines := strings.Split(out, separator)
	items := make([]fileEntry, 0, len(lines))
	for _, line := range lines {
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\t")
		if framed && len(parts) > 4 {
			i := len(parts) - 3
			parts = append([]string{strings.Join(parts[:i], "\t")}, parts[i:]...)
		}
		if len(parts) < 3 {
			// 兼容性调试：如果 stdout 不包含真实 TAB，前端会表现为“空目录”。
			trunc := line
			if len(trunc) > 200 {
				trunc = trunc[:200] + "..."
			}
			log.Printf("[files] parseFileEntries skip: invalid field count=%d line=%q", len(parts), trunc)
			continue
		}
		if len(parts) != 3 && len(parts) != 4 {
			trunc := line
			if len(trunc) > 200 {
				trunc = trunc[:200] + "..."
			}
			log.Printf("[files] parseFileEntries warn: field count=%d line=%q (only first 4 fields will be used)", len(parts), trunc)
		}

		name := parts[0]
		typ := parts[1]
		sizeStr := parts[2]

		if typ != "dir" && typ != "file" {
			trunc := line
			if len(trunc) > 200 {
				trunc = trunc[:200] + "..."
			}
			log.Printf("[files] parseFileEntries skip: invalid type=%q line=%q", typ, trunc)
			continue
		}

		var size int64 = -1
		if v, err := parseInt64(sizeStr); err == nil {
			size = v
		} else {
			// size 解析失败通常不影响列出能力，只是大小未知
			trunc := line
			if len(trunc) > 200 {
				trunc = trunc[:200] + "..."
			}
			log.Printf("[files] parseFileEntries warn: parse size failed line=%q", trunc)
		}

		entry := fileEntry{Name: name, Type: typ, Size: size}
		if len(parts) >= 4 {
			// 旧记录只含 mtime。组名放在末尾，保留其内部的空格。
			meta := strings.SplitN(strings.TrimSpace(parts[3]), " ", 4)
			if sec, err := strconv.ParseInt(meta[0], 10, 64); err == nil {
				entry.Mtime = &sec
			}
			if len(meta) >= 2 && len(meta[1]) == 10 {
				entry.Permissions = meta[1][1:] // %A 首位是文件类型
			}
			if len(meta) >= 3 {
				if id, err := strconv.ParseUint(meta[2], 10, 32); err == nil {
					gid := uint32(id)
					entry.GID = &gid
				}
			}
			if len(meta) == 4 && meta[3] != "UNKNOWN" && meta[3] != "?" {
				entry.Group = meta[3]
			}
		}
		items = append(items, entry)
	}
	return items
}

func parseInt64(s string) (int64, error) {
	var neg bool
	if strings.HasPrefix(s, "-") {
		neg = true
		s = strings.TrimPrefix(s, "-")
	}
	var n int64
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if ch < '0' || ch > '9' {
			return 0, fmt.Errorf("invalid int")
		}
		n = n*10 + int64(ch-'0')
	}
	if neg {
		n = -n
	}
	return n, nil
}

func execInPodCapture(
	ctx context.Context,
	restCfg *rest.Config,
	client kubernetes.Interface,
	ns, podName, container string,
	command []string,
	timeout time.Duration,
) (stdout string, stderr string, err error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	req := client.CoreV1().RESTClient().Post().
		Resource("pods").Namespace(ns).Name(podName).SubResource("exec")
	opts := &corev1.PodExecOptions{
		Container: container,
		Command:   command,
		Stdin:     false,
		Stdout:    true,
		Stderr:    true,
		TTY:       false,
	}
	req.VersionedParams(opts, scheme.ParameterCodec)

	exec, err := remotecommand.NewSPDYExecutor(restCfg, "POST", req.URL())
	if err != nil {
		return "", "", err
	}

	var outBuf, errBuf bytes.Buffer
	err = exec.StreamWithContext(ctx, remotecommand.StreamOptions{
		Stdout: &outBuf,
		Stderr: &errBuf,
		Tty:    false,
	})
	return outBuf.String(), errBuf.String(), err
}

func execInPodStreamStdout(
	ctx context.Context,
	restCfg *rest.Config,
	client kubernetes.Interface,
	ns, podName, container string,
	command []string,
	stdout io.Writer,
	timeout time.Duration,
) (stderr string, err error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	req := client.CoreV1().RESTClient().Post().
		Resource("pods").Namespace(ns).Name(podName).SubResource("exec")
	opts := &corev1.PodExecOptions{
		Container: container,
		Command:   command,
		Stdin:     false,
		Stdout:    true,
		Stderr:    true,
		TTY:       false,
	}
	req.VersionedParams(opts, scheme.ParameterCodec)

	exec, err := remotecommand.NewSPDYExecutor(restCfg, "POST", req.URL())
	if err != nil {
		return "", err
	}

	var errBuf bytes.Buffer
	err = exec.StreamWithContext(ctx, remotecommand.StreamOptions{
		Stdout: stdout,
		Stderr: &errBuf,
		Tty:    false,
	})
	return errBuf.String(), err
}

func execInPodStreamStdin(
	ctx context.Context,
	restCfg *rest.Config,
	client kubernetes.Interface,
	ns, podName, container string,
	command []string,
	stdin io.Reader,
	timeout time.Duration,
) (stderr string, err error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	req := client.CoreV1().RESTClient().Post().
		Resource("pods").Namespace(ns).Name(podName).SubResource("exec")
	opts := &corev1.PodExecOptions{
		Container: container,
		Command:   command,
		Stdin:     true,
		Stdout:    false,
		Stderr:    true,
		TTY:       false,
	}
	req.VersionedParams(opts, scheme.ParameterCodec)

	exec, err := remotecommand.NewSPDYExecutor(restCfg, "POST", req.URL())
	if err != nil {
		return "", err
	}

	var errBuf bytes.Buffer
	err = exec.StreamWithContext(ctx, remotecommand.StreamOptions{
		Stdin:  stdin,
		Stderr: &errBuf,
		Tty:    false,
	})
	return errBuf.String(), err
}
