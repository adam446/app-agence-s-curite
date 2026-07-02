export function nowLocal() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function formatDate(value: string) {
  return new Date(value).toLocaleString("fr-CA", { dateStyle: "short", timeStyle: "short" });
}
