/** 任务类型包含资源种类。使用元组避免名称中的连字符混淆字段边界。 */
export function panelTabId(
  task: string,
  clusterId: string,
  metadata: { namespace?: string; name?: string; uid?: string } = {},
  container = "",
): string {
  return JSON.stringify([task, clusterId, metadata.namespace ?? "", metadata.name, metadata.uid, container]);
}
