package httpapi

import (
	"net/http"
	"strings"
	"sync"
	"time"

	"weblens/server/internal/auth"
	"weblens/server/internal/cluster"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	typedcorev1 "k8s.io/client-go/kubernetes/typed/core/v1"
)

// isForbiddenClusterScope 判断是否为「无集群级权限」类错误
func isForbiddenClusterScope(err error) bool {
	s := err.Error()
	return strings.Contains(s, "forbidden") && strings.Contains(s, "cluster scope")
}

// listCacheEntry / listCache：针对各类 **HTTP List** 结果做一个极短 TTL（1 秒）的软缓存，
// 用于吸收多个前端在同一时间段对同一资源的并发 list 请求，降低对 kube-apiserver 的压力。
// Watch 流不走此缓存；实时增量仅依赖 watch + 前端 raw state reducer。
type listCacheEntry struct {
	ts   time.Time
	data interface{}
}

var (
	listCache   = make(map[string]listCacheEntry)
	listCacheMu sync.Mutex
	listTTL     = time.Second
)

func listCacheKey(parts ...string) string {
	return strings.Join(parts, "|")
}

func getListFromCache(key string) (interface{}, bool) {
	listCacheMu.Lock()
	defer listCacheMu.Unlock()
	entry, ok := listCache[key]
	if !ok {
		return nil, false
	}
	if time.Since(entry.ts) > listTTL {
		delete(listCache, key)
		return nil, false
	}
	return entry.data, true
}

func setListCache(key string, data interface{}) {
	listCacheMu.Lock()
	listCache[key] = listCacheEntry{ts: time.Now(), data: data}
	listCacheMu.Unlock()
}

// invalidateDeploymentListCache 在 Deployment 变更后丢弃 list 短缓存，避免列表长时间陈旧
func invalidateDeploymentListCache(clusterID, deploymentNS string) {
	listCacheMu.Lock()
	defer listCacheMu.Unlock()
	delete(listCache, listCacheKey("deployments", clusterID, deploymentNS))
	delete(listCache, listCacheKey("deployments", clusterID, corev1.NamespaceAll))
}

// defaultNamespaceForCluster 返回该集群在 kubeconfig 中的默认命名空间（无则空）
func defaultNamespaceForCluster(reg *cluster.Registry, id string) string {
	clu, ok := reg.Cluster(id)
	if !ok || clu == nil {
		return ""
	}
	return clu.DefaultNamespace
}

// registerResourceRoutes adds resource-related routes (pods, deployments, etc.).
func registerResourceRoutes(r *gin.Engine, reg *cluster.Registry, store *auth.Store) {
	// Namespaces（无集群级 list namespaces 权限时返回 200 空列表，避免 500）
	r.GET("/api/clusters/:id/namespaces", func(c *gin.Context) {
		id := c.Param("id")
		if user, ok := currentUser(c); ok {
			if items, handled, err := namespacesForUser(c, store, user, id); handled {
				if err != nil {
					writeClusterError(c, err)
					return
				}
				c.JSON(http.StatusOK, gin.H{"items": items, "serverTimeMs": time.Now().UnixMilli()})
				return
			}
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.CoreV1().Namespaces().List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if isForbiddenClusterScope(err) {
				c.JSON(http.StatusOK, gin.H{"items": []corev1.Namespace{}, "serverTimeMs": time.Now().UnixMilli()})
				return
			}
			writeClusterError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	// Nodes
	r.GET("/api/clusters/:id/nodes", func(c *gin.Context) {
		id := c.Param("id")
		cacheKey := listCacheKey("nodes", id)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.CoreV1().Nodes().List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			writeClusterError(c, err)
			return
		}
		setListCache(cacheKey, list.Items)
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	registerPodsResourceRoutes(r, reg)
	registerDeploymentsResourceRoutes(r, reg)
	registerStatefulSetsResourceRoutes(r, reg)
	registerBatchWorkloadsResourceRoutes(r, reg)
	registerEventsResourceRoutes(r, reg)
	registerNetworkResourceRoutes(r, reg)
	// ConfigMaps
	r.GET("/api/clusters/:id/configmaps", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("configmaps", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.CoreV1().ConfigMaps(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.CoreV1().ConfigMaps(def).List(c.Request.Context(), metav1.ListOptions{})
				}
			}
			if err != nil {
				if isForbiddenClusterScope(err) {
					c.JSON(http.StatusOK, gin.H{"items": []corev1.ConfigMap{}, "serverTimeMs": time.Now().UnixMilli()})
					return
				}
				writeClusterError(c, err)
				return
			}
		}
		setListCache(cacheKey, list.Items)
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	// ConfigMaps Watch
	r.GET("/api/clusters/:id/configmaps/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.CoreV1().ConfigMaps(ns).Watch(c.Request.Context(), metav1.ListOptions{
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

	registerSecretRoutes(r, func(id, namespace string) (typedcorev1.SecretInterface, bool) {
		client, ok := reg.Client(id)
		if !ok {
			return nil, false
		}
		return client.CoreV1().Secrets(namespace), true
	})

	// PersistentVolumeClaims
	r.GET("/api/clusters/:id/persistentvolumeclaims", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		cacheKey := listCacheKey("persistentvolumeclaims", id, ns)
		if data, ok := getListFromCache(cacheKey); ok {
			c.JSON(http.StatusOK, gin.H{"items": data, "serverTimeMs": time.Now().UnixMilli()})
			return
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		list, err := client.CoreV1().PersistentVolumeClaims(ns).List(c.Request.Context(), metav1.ListOptions{})
		if err != nil {
			if ns == corev1.NamespaceAll && isForbiddenClusterScope(err) {
				if def := defaultNamespaceForCluster(reg, id); def != "" {
					list, err = client.CoreV1().PersistentVolumeClaims(def).List(c.Request.Context(), metav1.ListOptions{})
				}
			}
			if err != nil {
				if isForbiddenClusterScope(err) {
					c.JSON(http.StatusOK, gin.H{"items": []corev1.PersistentVolumeClaim{}, "serverTimeMs": time.Now().UnixMilli()})
					return
				}
				writeClusterError(c, err)
				return
			}
		}
		setListCache(cacheKey, list.Items)
		c.JSON(http.StatusOK, gin.H{"items": list.Items, "serverTimeMs": time.Now().UnixMilli()})
	})

	r.GET("/api/clusters/:id/persistentvolumeclaims/watch", func(c *gin.Context) {
		id, ns := c.Param("id"), c.Query("namespace")
		if ns == "" {
			ns = corev1.NamespaceAll
		}
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		w, err := client.CoreV1().PersistentVolumeClaims(ns).Watch(c.Request.Context(), metav1.ListOptions{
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

	// Nodes Watch（节点无 namespace）
	r.GET("/api/clusters/:id/nodes/watch", func(c *gin.Context) {
		id := c.Param("id")
		client, ok := reg.Client(id)
		if !ok {
			writeAPIError(c, http.StatusNotFound, gin.H{"error": "cluster not found"})
			return
		}
		ns := corev1.NamespaceAll
		w, err := client.CoreV1().Nodes().Watch(c.Request.Context(), metav1.ListOptions{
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

	RegisterStatefulSetRoutes(r, reg)
	RegisterIngressRoutes(r, reg)
	RegisterServiceRoutes(r, reg)
	RegisterConfigMapRoutes(r, reg, store)
	RegisterPVCRoutes(r, reg)
	RegisterNodeRoutes(r, reg)
}
