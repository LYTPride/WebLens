package httpapi

import (
	"net/http"
	"time"

	"weblens/server/internal/cluster"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func registerNetworkResourceRoutes(r *gin.Engine, reg *cluster.Registry) {
	// Services
	r.GET("/api/clusters/:id/services", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("services", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.CoreV1().Services(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.CoreV1().Services(def).List(c.Request.Context(), metav1.ListOptions{})
				}
			}
			if err != nil {
				if isForbiddenClusterScope(err) {
					c.JSON(http.StatusOK, gin.H{"items": []corev1.Service{}, "serverTimeMs": time.Now().UnixMilli()})
					return
				}
				writeClusterError(c, err)
				return
			}
		}
		setListCache(cacheKey, list.Items)
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	// Services Watch
	r.GET("/api/clusters/:id/services/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.CoreV1().Services(ns).Watch(c.Request.Context(), metav1.ListOptions{
			Watch:           true,
			ResourceVersion: "0",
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

	// Endpoints（供 Services 页关联展示；不单独做 UI 资源类型）
	r.GET("/api/clusters/:id/endpoints", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("endpoints", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.CoreV1().Endpoints(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.CoreV1().Endpoints(def).List(c.Request.Context(), metav1.ListOptions{})
				}
			}
			if err != nil {
				if isForbiddenClusterScope(err) {
					c.JSON(http.StatusOK, gin.H{"items": []corev1.Endpoints{}, "serverTimeMs": time.Now().UnixMilli()})
					return
				}
				writeClusterError(c, err)
				return
			}
		}
		setListCache(cacheKey, list.Items)
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	r.GET("/api/clusters/:id/endpoints/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.CoreV1().Endpoints(ns).Watch(c.Request.Context(), metav1.ListOptions{
			Watch:           true,
			ResourceVersion: "0",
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

	// Ingresses
	r.GET("/api/clusters/:id/ingresses", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("ingresses", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.NetworkingV1().Ingresses(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.NetworkingV1().Ingresses(def).List(c.Request.Context(), metav1.ListOptions{})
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

	// Ingresses Watch
	r.GET("/api/clusters/:id/ingresses/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.NetworkingV1().Ingresses(ns).Watch(c.Request.Context(), metav1.ListOptions{
			Watch:           true,
			ResourceVersion: "0",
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

}
