export const MAX_LOG_CHARS = 512 * 1024;

export type LogBuffer = { content: string; truncated: boolean };

export function appendLogs(buffer: LogBuffer, text: string): LogBuffer {
  const merged = buffer.content + text;
  return {
    content: merged.slice(-MAX_LOG_CHARS),
    truncated: buffer.truncated || merged.length > MAX_LOG_CHARS,
  };
}

// 只追加可唯一定位的历史前缀。轮转、重复、截断时保留当前流。
export function prependHistory(buffer: LogBuffer, anchor: string, snapshot: string): LogBuffer {
  if (!anchor || buffer.truncated || !buffer.content.startsWith(anchor)) return buffer;
  const index = snapshot.indexOf(anchor);
  if (index < 0 || index !== snapshot.lastIndexOf(anchor)) return buffer;
  return appendLogs({ content: snapshot.slice(0, index), truncated: false }, buffer.content);
}
