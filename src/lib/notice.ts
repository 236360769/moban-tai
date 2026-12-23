export function usageNotice(status: string): string {
  if (status === "现行") return "";
  return "待核，不得直接套用";
}

export function exportIdentity(template: { code: string; version?: string; status: string }): string {
  const version = template.version?.trim() ?? "";
  const extra = version.startsWith(template.code) ? version.slice(template.code.length).replace(/^[\s·/]+/, "") : version;
  return [template.code, extra, template.status].filter(Boolean).join(" · ");
}
