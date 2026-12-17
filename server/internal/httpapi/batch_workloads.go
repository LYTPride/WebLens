package httpapi

import (
	"net/http"
	"time"

	"weblens/server/internal/cluster"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func registerBatchWorkloadsResourceRoutes(r *gin.Engine, reg *cluster.Registry) {
	// DaemonSets
	r.GET("/api/clusters/:id/daemonsets", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("daemonsets", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.AppsV1().DaemonSets(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.AppsV1().DaemonSets(def).List(c.Request.Context(), metav1.ListOptions{})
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

	// DaemonSets Watch
	r.GET("/api/clusters/:id/daemonsets/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.AppsV1().DaemonSets(ns).Watch(c.Request.Context(), metav1.ListOptions{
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

	// Jobs
	r.GET("/api/clusters/:id/jobs", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("jobs", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.BatchV1().Jobs(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.BatchV1().Jobs(def).List(c.Request.Context(), metav1.ListOptions{})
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

	// Jobs Watch
	r.GET("/api/clusters/:id/jobs/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.BatchV1().Jobs(ns).Watch(c.Request.Context(), metav1.ListOptions{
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

	// CronJobs
	r.GET("/api/clusters/:id/cronjobs", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("cronjobs", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.BatchV1().CronJobs(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.BatchV1().CronJobs(def).List(c.Request.Context(), metav1.ListOptions{})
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

	// CronJobs Watch
	r.GET("/api/clusters/:id/cronjobs/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.BatchV1().CronJobs(ns).Watch(c.Request.Context(), metav1.ListOptions{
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
