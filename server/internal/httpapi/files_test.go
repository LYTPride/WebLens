package httpapi

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestParseFileEntries_TabsSeparated(t *testing.T) {
	out := "app\tdir\t-1\n" +
		"a.log\tfile\t123\n"

	items := parseFileEntries(out)
	if len(items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(items))
	}

	if items[0].Name != "app" || items[0].Type != "dir" || items[0].Size != -1 {
		t.Fatalf("unexpected first item: %+v", items[0])
	}
	if items[1].Name != "a.log" || items[1].Type != "file" || items[1].Size != 123 {
		t.Fatalf("unexpected second item: %+v", items[1])
	}
}

func TestParseFileEntries_LiteralBackslashT_DoesNotParse(t *testing.T) {
	// 模拟 echo 在当前 /bin/sh 环境下输出字面量的 "\t"
	out := "app\\tdir\\t-1\n" +
		"a.log\\tfile\\t123\n"

	items := parseFileEntries(out)
	if len(items) != 0 {
		t.Fatalf("expected 0 items, got %d", len(items))
	}
}

func TestParseFileEntries_SkipEmptyLines(t *testing.T) {
	out := "\n\n  \n"
	items := parseFileEntries(out)
	if len(items) != 0 {
		t.Fatalf("expected 0 items, got %d", len(items))
	}
}

func TestParseFileEntries_InvalidFieldCount(t *testing.T) {
	// 字段不足：只有 2 段
	out := "a\tfile\n"
	items := parseFileEntries(out)
	if len(items) != 0 {
		t.Fatalf("expected 0 items, got %d", len(items))
	}
}

func TestParseFileEntries_WithMtime(t *testing.T) {
	out := "app\tdir\t-1\t1713000000\n" +
		"a.log\tfile\t123\t1713000001\n"

	items := parseFileEntries(out)
	if len(items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(items))
	}
	if items[0].Mtime == nil || *items[0].Mtime != 1713000000 {
		t.Fatalf("unexpected first mtime: %+v", items[0].Mtime)
	}
	if items[1].Mtime == nil || *items[1].Mtime != 1713000001 {
		t.Fatalf("unexpected second mtime: %+v", items[1].Mtime)
	}
}

func TestListFilesScript(t *testing.T) {
	dir := t.TempDir()
	list := func(p string) ([]fileEntry, error) {
		out, err := exec.Command("/bin/sh", "-c", listFilesScript, "list", p).Output()
		return parseFileEntries(string(out)), err
	}
	if got, err := list(dir); err != nil || len(got) != 0 {
		t.Fatalf("empty directory: %v %v", got, err)
	}
	if _, err := list(filepath.Join(dir, "missing")); err == nil {
		t.Fatal("missing directory returned success")
	}
	names := []string{" constructor ", "-app", ".hidden", "a\tb\nc", "中文'目录.txt"}
	for _, name := range names {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("abc"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "..logs"), 0700); err != nil {
		t.Fatal(err)
	}
	got, err := list(dir)
	if err != nil || len(got) != len(names)+1 {
		t.Fatalf("list: %v %v", got, err)
	}
	entries := map[string]fileEntry{}
	for _, item := range got {
		entries[item.Name] = item
	}
	for _, name := range names {
		if item := entries[name]; item.Type != "file" || item.Size != 3 || item.Mtime == nil {
			t.Errorf("file %q: %+v", name, item)
		}
	}
	if entries["..logs"].Type != "dir" {
		t.Fatal("missing directory")
	}
}
