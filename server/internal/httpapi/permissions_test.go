package httpapi

import (
	"errors"
	"log"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"weblens/server/internal/auth"

	"github.com/gin-gonic/gin"
)

func permissionTestContext(method, path string) *gin.Context {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(method, path, nil)
	return c
}

func TestRequiredCapabilityForRequest(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		name   string
		method string
		path   string
		want   auth.Capability
	}{
		{name: "list", method: http.MethodGet, path: "/api/clusters/c1/pods/default", want: auth.CapabilityResourceRead},
		{name: "logs", method: http.MethodGet, path: "/api/clusters/c1/pods/default/p1/logs", want: auth.CapabilityPodLogs},
		{name: "exec", method: http.MethodGet, path: "/api/clusters/c1/pods/default/p1/exec", want: auth.CapabilityPodExec},
		{name: "file read", method: http.MethodGet, path: "/api/clusters/c1/pods/default/p1/files", want: auth.CapabilityFileRead},
		{name: "file write", method: http.MethodPost, path: "/api/clusters/c1/pods/default/p1/files/upload", want: auth.CapabilityFileWrite},
		{name: "delete", method: http.MethodDelete, path: "/api/clusters/c1/pods/default/p1", want: auth.CapabilityResourceWrite},
		{name: "force delete", method: http.MethodDelete, path: "/api/clusters/c1/pods/files-ns/files-pod/force-delete", want: auth.CapabilityResourceWrite},
		{name: "scale deployment", method: http.MethodPatch, path: "/api/clusters/c1/deployments/files-ns/files-app/scale", want: auth.CapabilityResourceWrite},
		{name: "configmap export", method: http.MethodPost, path: "/api/clusters/c1/configmaps/export", want: auth.CapabilityResourceRead},
		{name: "non cluster", method: http.MethodGet, path: "/api/auth/me", want: ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := requiredCapabilityForRequest(permissionTestContext(tt.method, tt.path))
			if got != tt.want {
				t.Fatalf("required capability = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestAuditActionClassifiesSensitiveOperations(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		method string
		path   string
		want   string
	}{
		{method: http.MethodGet, path: "/api/clusters/c1/pods/default/p1/exec", want: "pod.exec"},
		{method: http.MethodDelete, path: "/api/clusters/c1/pods/default/p1", want: "resource.delete"},
		{method: http.MethodPost, path: "/api/clusters/c1/deployments/default/d1/restart", want: "resource.restart"},
		{method: http.MethodPost, path: "/api/clusters/c1/deployments/default/d1/scale", want: "resource.scale"},
		{method: http.MethodPut, path: "/api/auth/admin/users/2/grants", want: "access.manage"},
		{method: http.MethodPost, path: "/api/auth/change-password", want: "account.password.change"},
	}
	for _, tt := range tests {
		got := auditActionForRequest(permissionTestContext(tt.method, tt.path))
		if got != tt.want {
			t.Errorf("%s %s action = %q, want %q", tt.method, tt.path, got, tt.want)
		}
	}
}

func TestAuditOperationLogRequiredForResourceWrites(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c := permissionTestContext(http.MethodDelete, "/api/clusters/c1/pods/default/p1/force-delete")
	if _, err := auditOperationLogForRequest(c, auditActionForRequest(c)); !errors.Is(err, errAuditReasonRequired) {
		t.Fatalf("missing operation log error = %v, want %v", err, errAuditReasonRequired)
	}

	c.Request.Header.Set(auditReasonHeader, "%E4%BF%AE%E5%A4%8D%E7%BA%BF%E4%B8%8A%E5%BC%82%E5%B8%B8")
	got, err := auditOperationLogForRequest(c, auditActionForRequest(c))
	if err != nil || got != "修复线上异常" {
		t.Fatalf("operation log = %q, err = %v", got, err)
	}

	c.Request.Header.Set(auditReasonHeader, strings.Repeat("a", maxAuditOperationLogLen+1))
	if _, err := auditOperationLogForRequest(c, auditActionForRequest(c)); !errors.Is(err, errAuditReasonTooLong) {
		t.Fatalf("long operation log error = %v, want %v", err, errAuditReasonTooLong)
	}

	c.Request.Header.Set(auditReasonHeader, "%ZZ")
	if _, err := auditOperationLogForRequest(c, auditActionForRequest(c)); !errors.Is(err, errAuditReasonInvalid) {
		t.Fatalf("invalid operation log error = %v, want %v", err, errAuditReasonInvalid)
	}

	read := permissionTestContext(http.MethodGet, "/api/clusters/c1/pods/default")
	if got, err := auditOperationLogForRequest(read, auditActionForRequest(read)); err != nil || got != "" {
		t.Fatalf("read operation log = %q, err = %v", got, err)
	}
}

func TestClusterScopeFromPath(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c := permissionTestContext(http.MethodGet, "/api/clusters/c1/pods/default/p1")
	clusterID, namespace, kind, batch := clusterScopeFromPath(c)
	if clusterID != "c1" || namespace != "default" || kind != "pods" || batch {
		t.Fatalf("scope = %q/%q kind=%q batch=%v", clusterID, namespace, kind, batch)
	}

	for _, path := range []string{
		"/api/clusters/c1/pods/restricted/p1/force-delete?namespace=allowed",
		"/api/clusters/c1/deployments/restricted/d1/scale?namespace=allowed",
	} {
		_, namespace, _, _ := clusterScopeFromPath(permissionTestContext(http.MethodGet, path))
		if namespace != "restricted" {
			t.Errorf("%s resolved to namespace %q, want restricted", path, namespace)
		}
	}

	c = permissionTestContext(http.MethodPost, "/api/clusters/c1/configmaps/batch-delete")
	clusterID, namespace, kind, batch = clusterScopeFromPath(c)
	if clusterID != "c1" || namespace != "" || kind != "configmaps" || !batch {
		t.Fatalf("batch scope = %q/%q kind=%q batch=%v", clusterID, namespace, kind, batch)
	}
}

func TestFileAccessByScopeRole(t *testing.T) {
	for _, tt := range []struct{ method, suffix string }{
		{"GET", ""}, {"GET", "/download"}, {"POST", "/upload"}, {"POST", "/mkdir"}, {"POST", "/rename"}, {"POST", "/delete"},
	} {
		c := permissionTestContext(tt.method, "/api/clusters/c1/pods/prod/p1/files"+tt.suffix)
		capability := requiredCapabilityForRequest(c)
		if auth.RoleAllows(auth.AccessRoleViewer, capability) || !auth.RoleAllows(auth.AccessRoleOperator, capability) {
			t.Errorf("unexpected file access for %s %s", tt.method, tt.suffix)
		}
	}
	if !auth.RoleAllows(auth.AccessRoleViewer, auth.CapabilityPodLogs) {
		t.Fatal("viewer lost logs")
	}
}

func TestAuditFailureIsVisibleAndRedacted(t *testing.T) {
	store, err := auth.Open(filepath.Join(t.TempDir(), "audit.db"))
	if err != nil {
		t.Fatal(err)
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	c := permissionTestContext(http.MethodDelete, "/api/clusters/c1/pods/prod/private-name")
	c.Request.Header.Set(auditReasonHeader, "private-reason")
	c.Header("X-Request-ID", "test-id")
	c.Status(http.StatusNoContent)
	var out strings.Builder
	original := log.Writer()
	log.SetOutput(&out)
	defer log.SetOutput(original)
	recordRequestAudit(store, c, auth.User{ID: 7, Username: "private-user"}, "resource.delete", "private-detail")
	if c.Writer.Status() != http.StatusNoContent {
		t.Fatal("audit failure changed business result")
	}
	for _, want := range []string{"audit_write_failed", "request_id=test-id", "action=resource.delete", "result=success", "failures_total="} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("missing %q in %q", want, out.String())
		}
	}
	if strings.Contains(out.String(), "private-") {
		t.Fatal("audit alert exposed sensitive data")
	}
}

func TestResourceOperationMatrix(t *testing.T) {
	for _, tt := range []struct {
		method, path string
		capability   auth.Capability
		action       string
		reason       bool
	}{
		{"GET", "pods", auth.CapabilityResourceRead, "", false},
		{"GET", "pods/ns/p/logs", auth.CapabilityPodLogs, "", false},
		{"GET", "pods/ns/p/exec", auth.CapabilityPodExec, "pod.exec", false},
		{"GET", "pods/ns/p/files/list", auth.CapabilityFileRead, "", false},
		{"POST", "pods/ns/p/files/upload", auth.CapabilityFileWrite, "file.write", false},
		{"GET", "secrets/ns/s/keys", auth.CapabilityResourceWrite, "", false},
		{"POST", "configmaps/export", auth.CapabilityResourceRead, "", false},
		{"POST", "pods/batch-delete", auth.CapabilityResourceWrite, "resource.delete", true},
		{"PUT", "deployments/ns/d", auth.CapabilityResourceWrite, "resource.write", true},
		{"PATCH", "deployments/ns/d/scale", auth.CapabilityResourceWrite, "resource.scale", true},
		{"POST", "deployments/ns/d/restart", auth.CapabilityResourceWrite, "resource.restart", true},
		{"DELETE", "secrets/ns/s", auth.CapabilityResourceWrite, "resource.delete", true},
	} {
		c := permissionTestContext(tt.method, "/api/clusters/c1/"+tt.path)
		action := auditActionForRequest(c)
		if requiredCapabilityForRequest(c) != tt.capability || action != tt.action || auditActionRequiresOperationLog(action) != tt.reason {
			t.Errorf("%s %s: capability=%s action=%s reason=%v", tt.method, tt.path, requiredCapabilityForRequest(c), action, auditActionRequiresOperationLog(action))
		}
	}
}
