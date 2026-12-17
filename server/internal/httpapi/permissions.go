package httpapi

import (
	"context"
	"errors"
	"log"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"time"

	"weblens/server/internal/auth"

	"github.com/gin-gonic/gin"
)

const (
	auditReasonHeader           = "X-WebLens-Audit-Reason"
	maxAuditOperationLogLen     = 500
	auditResourceKindContextKey = "weblensAuditResourceKind"
	auditResourceNameContextKey = "weblensAuditResourceName"
	auditDetailContextKey       = "weblensAuditDetail"
)

var auditWriteFailures atomic.Uint64

var (
	errAuditReasonRequired = errors.New("本次资源操作的原因是强制必填项")
	errAuditReasonTooLong  = errors.New("资源操作原因不能超过 500 个字符")
	errAuditReasonInvalid  = errors.New("资源操作原因格式不合法")
)

type operationRule struct {
	capability auth.Capability
	audit      string
	reason     bool
	risk       string
}

// 资源变更的能力、审计动作和原因要求由同一条规则决定。
var resourceMutations = map[string]operationRule{
	"resource.delete":  {auth.CapabilityResourceWrite, "resource.delete", true, "high"},
	"resource.restart": {auth.CapabilityResourceWrite, "resource.restart", true, "high"},
	"resource.scale":   {auth.CapabilityResourceWrite, "resource.scale", true, "high"},
	"resource.write":   {auth.CapabilityResourceWrite, "resource.write", true, "high"},
}

func requestRule(c *gin.Context) operationRule {
	path, method := c.Request.URL.Path, c.Request.Method
	get := method == http.MethodGet
	if !get {
		switch {
		case path == "/api/auth/change-password" && method == http.MethodPost:
			return operationRule{audit: "account.password.change"}
		case strings.HasPrefix(path, "/api/auth/admin/"):
			return operationRule{audit: "access.manage", risk: "high"}
		case path == "/api/config":
			return operationRule{audit: "platform.config", risk: "high"}
		case strings.HasPrefix(path, "/api/cluster-combos"):
			return operationRule{audit: "scope.config", risk: "high"}
		}
	}
	if !strings.HasPrefix(path, "/api/clusters/") {
		return operationRule{}
	}
	parts := strings.Split(strings.Trim(path, "/"), "/")
	if get && len(parts) == 7 && parts[3] == "secrets" && parts[6] == "keys" {
		return operationRule{capability: auth.CapabilityResourceWrite}
	}
	if len(parts) >= 7 && parts[3] == "pods" {
		switch parts[6] {
		case "exec":
			r := operationRule{capability: auth.CapabilityPodExec, risk: "high"}
			if get {
				r.audit = "pod.exec"
			}
			return r
		case "logs":
			return operationRule{capability: auth.CapabilityPodLogs}
		case "files":
			if get {
				return operationRule{capability: auth.CapabilityFileRead}
			}
			return operationRule{capability: auth.CapabilityFileWrite, audit: "file.write", risk: "high"}
		}
	}
	if get || method == http.MethodPost && strings.HasSuffix(path, "/configmaps/export") {
		return operationRule{capability: auth.CapabilityResourceRead}
	}
	switch method {
	case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		switch {
		case path == "/api/clusters/reload":
			return operationRule{capability: auth.CapabilityResourceWrite, audit: "platform.config", risk: "high"}
		case method == http.MethodDelete || strings.HasSuffix(path, "/batch-delete"):
			return resourceMutations["resource.delete"]
		case strings.HasSuffix(path, "/restart"):
			return resourceMutations["resource.restart"]
		case strings.HasSuffix(path, "/scale"):
			return resourceMutations["resource.scale"]
		default:
			return resourceMutations["resource.write"]
		}
	}
	return operationRule{}
}

func requiredCapabilityForRequest(c *gin.Context) auth.Capability { return requestRule(c).capability }
func auditActionForRequest(c *gin.Context) string                 { return requestRule(c).audit }
func auditActionRequiresOperationLog(action string) bool          { return resourceMutations[action].reason }

func clusterScopeFromPath(c *gin.Context) (clusterID string, namespace string, kind string, batchScoped bool) {
	parts := strings.Split(strings.Trim(c.Request.URL.Path, "/"), "/")
	if len(parts) < 3 || parts[0] != "api" || parts[1] != "clusters" {
		return "", "", "", false
	}
	clusterID = parts[2]
	if len(parts) < 4 {
		return clusterID, "", "", false
	}
	kind = parts[3]
	if kind == "namespaces" || kind == "reload" {
		return clusterID, "", kind, false
	}
	if kind == "nodes" {
		return clusterID, "", kind, false
	}
	if kind == "configmaps" && len(parts) == 5 && (parts[4] == "batch-delete" || parts[4] == "export") {
		return clusterID, "", kind, true
	}
	if kind == "secrets" && (len(parts) == 4 || (len(parts) == 5 && parts[4] == "watch")) {
		return clusterID, c.Query("namespace"), kind, false
	}
	// Named resources are authorized against the namespace used by the handler.
	if len(parts) >= 6 {
		return clusterID, parts[4], kind, false
	}
	if ns := c.Query("namespace"); ns != "" {
		return clusterID, ns, kind, false
	}
	if len(parts) >= 5 {
		return clusterID, parts[4], kind, false
	}
	return clusterID, "", kind, false
}

func auditOperationLogForRequest(c *gin.Context, action string) (string, error) {
	if !auditActionRequiresOperationLog(action) {
		return "", nil
	}
	decoded, err := url.QueryUnescape(c.GetHeader(auditReasonHeader))
	if err != nil {
		return "", errAuditReasonInvalid
	}
	log := strings.TrimSpace(decoded)
	if log == "" {
		return "", errAuditReasonRequired
	}
	if len([]rune(log)) > maxAuditOperationLogLen {
		return "", errAuditReasonTooLong
	}
	return log, nil
}

func recordDeniedRequestAudit(store *auth.Store, c *gin.Context, user auth.User, capability auth.Capability, detail string) {
	action := auditActionForRequest(c)
	if action == "" {
		action = "access.denied"
	}
	recordRequestAuditWithResult(store, c, user, action, "denied", http.StatusForbidden, string(capability), detail)
}

func recordRequestAudit(store *auth.Store, c *gin.Context, user auth.User, action, detail string) {
	if detail == "" {
		if value, ok := c.Get(auditDetailContextKey); ok {
			detail, _ = value.(string)
		}
	}
	status := c.Writer.Status()
	result := "success"
	if status == http.StatusForbidden {
		result = "denied"
	} else if status >= http.StatusBadRequest {
		result = "failure"
	}
	recordRequestAuditWithResult(store, c, user, action, result, status, string(requiredCapabilityForRequest(c)), detail)
}

func recordRequestAuditWithResult(
	store *auth.Store,
	c *gin.Context,
	user auth.User,
	action string,
	result string,
	status int,
	capability string,
	detail string,
) {
	clusterID, namespace, kind, _ := clusterScopeFromPath(c)
	resourceName := resourceNameFromPath(c.Request.URL.Path)
	if value, ok := c.Get(auditResourceKindContextKey); ok {
		kind, _ = value.(string)
	}
	if value, ok := c.Get(auditResourceNameContextKey); ok {
		resourceName, _ = value.(string)
	}
	if detail == "" && capability != "" {
		detail = "capability=" + capability
	}
	userID := user.ID
	record := auth.AuditRecord{
		UserID:       &userID,
		Username:     user.Username,
		Action:       action,
		Method:       c.Request.Method,
		Path:         c.Request.URL.Path,
		ClusterID:    clusterID,
		Namespace:    namespace,
		ResourceKind: kind,
		ResourceName: resourceName,
		Result:       result,
		StatusCode:   status,
		Detail:       detail,
	}
	if result != "denied" && auditActionRequiresOperationLog(action) {
		if log, err := auditOperationLogForRequest(c, action); err == nil {
			record.OperationLog = log
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := store.RecordAudit(ctx, record); err != nil {
		// The handler has already run. Never replay the operation or log its payload.
		log.Printf("ERROR audit_write_failed request_id=%s user_id=%d action=%s result=%s status=%d failures_total=%d error_type=%T",
			c.Writer.Header().Get("X-Request-ID"), user.ID, action, result, status, auditWriteFailures.Add(1), err)
	}
}

func resourceNameFromPath(path string) string {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	if len(parts) < 5 || parts[0] != "api" || parts[1] != "clusters" {
		return ""
	}
	if parts[3] == "nodes" {
		if len(parts) >= 5 && parts[4] != "watch" {
			return parts[4]
		}
		return ""
	}
	if len(parts) >= 6 {
		switch parts[4] {
		case "watch", "batch-delete", "export":
			return ""
		default:
			return parts[5]
		}
	}
	return ""
}
