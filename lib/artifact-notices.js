
export const NOTICE_LIMIT = 50;

export async function noticeKey(project, session) {
  const bytes = new TextEncoder().encode(JSON.stringify([project, session]));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), function (byte) {
    return byte.toString(16).padStart(2, "0");
  }).join("");
}

export function appendNotice(previous, project, session, count, lastAt) {
  const entries = [...(previous?.entries ?? []), { count, last_at: lastAt }];
  entries.sort(function (a, b) {
    return a.last_at - b.last_at;
  });
  return { project, session, entries: entries.slice(-NOTICE_LIMIT) };
}
