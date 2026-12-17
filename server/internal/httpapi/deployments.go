package httpapi

import (
	"net/http"
	"time"

	"weblens/server/internal/cluster"

	"github.com/gin-gonic/gin"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/yaml"
)

func registerDeploymentsResourceRoutes(r *gin.Engine, reg *cluster.Registry) {
	// Deployments（无集群级权限时用 context 默认 namespace 或返回空）
	r.GET("/api/clusters/:id/deployments", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("deployments", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.AppsV1().Deployments(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.AppsV1().Deployments(def).List(c.Request.Context(), metav1.ListOptions{})
				}
			}
			if err != nil {
				if isForbiddenClusterScope(err) {
					c.JSON(http.StatusOK, gin.H{"items": []interface{}{}, "serverTimeMs": time.Now().UnixMilli()})
					return
				}
				writeClusterError(c, err)
				return
			}
		}
		setListCache(cacheKey, list.Items)
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	// Deployments Watch
	r.GET("/api/clusters/:id/deployments/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.AppsV1().Deployments(ns).Watch(c.Request.Context(), metav1.ListOptions{
			Watch:               true,
			AllowWatchBookmarks: true,
		})
		if err != nil {
			if isForbiddenClusterScope(err) {
				writeAPIError(c, http.StatusForbidden, gin.H{"error": err.Error()})
				return
			}
			writeClusterError(c, err)
			return
		}
		watchAndStream(c, id, ns, w)
	})

	// Get Deployment YAML
	r.GET("/api/clusters/:id/deployments/:namespace/:name/yaml", func(c *gin.Context) {
		id, ns, name := c.Param("id"), c.Param("namespace"), c.Param("name")
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		dep, err := client.AppsV1().Deployments(ns).Get(c.Request.Context(), name, metav1.GetOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		dep.ManagedFields = nil
		raw, err := yaml.Marshal(dep)
		if err != nil {
			writeClusterError(c, err)
			return
		}
		c.Data(http.StatusOK, "text/yaml; charset=utf-8", raw)
	})

	registerDeploymentDescribeRoute(r, reg)

	// Apply Deployment（YAML 更新）
	r.PUT("/api/clusters/:id/deployments/:namespace/:name", func(c *gin.Context) {
		id, ns, name := c.Param("id"), c.Param("namespace"), c.Param("name")
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		body, err := c.GetRawData()
		if err != nil {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		var dep appsv1.Deployment
		if err := yaml.Unmarshal(body, &dep); err != nil {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "invalid YAML: " + err.Error()})
			return
		}
		existing, err := client.AppsV1().Deployments(ns).Get(c.Request.Context(), name, metav1.GetOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		dep.Namespace = ns
		dep.Name = name
		dep.ResourceVersion = existing.ResourceVersion
		updated, err := client.AppsV1().Deployments(ns).Update(c.Request.Context(), &dep, metav1.UpdateOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		invalidateDeploymentListCache(id, ns)
		c.JSON(http.StatusOK, updated)
	})

	type deploymentScaleRequest struct {
		Replicas int32 `json:"replicas"`
	}

	// Scale Deployment（副本数）
	r.PATCH("/api/clusters/:id/deployments/:namespace/:name/scale", func(c *gin.Context) {
		id, ns, name := c.Param("id"), c.Param("namespace"), c.Param("name")
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		var req deploymentScaleRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if req.Replicas < 0 {
			writeAPIError(c, http.StatusBadRequest, gin.H{"error": "replicas must be >= 0"})
			return
		}
		ctx := c.Request.Context()
		scale, err := client.AppsV1().Deployments(ns).GetScale(ctx, name, metav1.GetOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		scale.Spec.Replicas = req.Replicas
		_, err = client.AppsV1().Deployments(ns).UpdateScale(ctx, name, scale, metav1.UpdateOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		dep, err := client.AppsV1().Deployments(ns).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		invalidateDeploymentListCache(id, ns)
		c.JSON(http.StatusOK, dep)
	})

	// Restart Deployment（rollout：更新 PodTemplate annotation）
	r.POST("/api/clusters/:id/deployments/:namespace/:name/restart", func(c *gin.Context) {
		id, ns, name := c.Param("id"), c.Param("namespace"), c.Param("name")
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		ctx := c.Request.Context()
		dep, err := client.AppsV1().Deployments(ns).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		if dep.Spec.Template.Annotations == nil {
			dep.Spec.Template.Annotations = make(map[string]string)
		}
		dep.Spec.Template.Annotations["kubectl.kubernetes.io/restartedAt"] = time.Now().Format(time.RFC3339)
		updated, err := client.AppsV1().Deployments(ns).Update(ctx, dep, metav1.UpdateOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		invalidateDeploymentListCache(id, ns)
		c.JSON(http.StatusOK, updated)
	})

	// Delete Deployment
	r.DELETE("/api/clusters/:id/deployments/:namespace/:name", func(c *gin.Context) {
		id, ns, name := c.Param("id"), c.Param("namespace"), c.Param("name")
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		err := client.AppsV1().Deployments(ns).Delete(c.Request.Context(), name, metav1.DeleteOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		invalidateDeploymentListCache(id, ns)
		c.Status(http.StatusNoContent)
	})

}
