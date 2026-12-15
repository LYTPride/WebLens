package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
)

func TestPodLinksUseOwnerIdentityAndSelector(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/apis/apps/v1/namespaces/demo/replicasets/checkout":
			_, _ = w.Write([]byte(`{"apiVersion":"apps/v1","kind":"ReplicaSet","metadata":{"name":"checkout","uid":"rs","ownerReferences":[{"controller":true,"apiVersion":"apps/v1","kind":"Deployment","name":"shop","uid":"d"}]}}`))
		case "/api/v1/namespaces/demo/services":
			_, _ = w.Write([]byte(`{"apiVersion":"v1","kind":"ServiceList","items":[{"metadata":{"name":"gateway"},"spec":{"selector":{"app":"shop"}}},{"metadata":{"name":"other"},"spec":{"selector":{"missing":""}}},{"metadata":{"name":"manual"}}]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	client, err := kubernetes.NewForConfig(&rest.Config{Host: server.URL})
	if err != nil {
		t.Fatal(err)
	}
	controller := true
	pod := &corev1.Pod{ObjectMeta: metav1.ObjectMeta{Namespace: "demo", Labels: map[string]string{"app": "shop"},
		OwnerReferences: []metav1.OwnerReference{{Controller: &controller, APIVersion: "apps/v1", Kind: "ReplicaSet", Name: "checkout", UID: "rs"}}}}
	links := podLinks(context.Background(), client, pod)
	if links.Workload == nil || links.Workload.UID != "d" || len(links.Services) != 1 || links.Services[0] != "gateway" {
		t.Fatalf("unexpected links: %+v", links)
	}
	pod.OwnerReferences[0].UID = "old"
	if got := podLinks(context.Background(), client, pod); got.Workload == nil || got.Workload.UID != "old" {
		t.Fatal("a replacement ReplicaSet must not supply the parent")
	}
	pod.Namespace = "unavailable"
	if got := podLinks(context.Background(), client, pod); !got.ServicesUnavailable || got.Pod != pod {
		t.Fatal("failed service list should preserve the pod and report unknown services")
	}
}

func TestEndpointIdentity(t *testing.T) {
	addr := corev1.EndpointAddress{TargetRef: &corev1.ObjectReference{Kind: "Pod", Name: "checkout", UID: "pod1"}}
	rows, ready, unready := buildServiceEndpointRows(&corev1.Endpoints{Subsets: []corev1.EndpointSubset{{
		Addresses: []corev1.EndpointAddress{addr}, NotReadyAddresses: []corev1.EndpointAddress{addr},
	}}}, nil)
	if ready != 1 || unready != 1 || len(rows) != 2 || rows[0].PodUID != "pod1" || rows[1].PodUID != "pod1" {
		t.Fatalf("lost endpoint identity: %+v", rows)
	}
}
