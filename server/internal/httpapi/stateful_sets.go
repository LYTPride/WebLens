package httpapi

import (
	"net/http"
	"time"

	"weblens/server/internal/cluster"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func registerStatefulSetsResourceRoutes(r *gin.Engine, reg *cluster.Registry) {
	// StatefulSets
	r.GET("/api/clusters/:id/statefulsets", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("statefulsets", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.AppsV1().StatefulSets(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.AppsV1().StatefulSets(def).List(c.Request.Context(), metav1.ListOptions{})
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

	// StatefulSets Watch
	r.GET("/api/clusters/:id/statefulsets/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.AppsV1().StatefulSets(ns).Watch(c.Request.Context(), metav1.ListOptions{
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

}
