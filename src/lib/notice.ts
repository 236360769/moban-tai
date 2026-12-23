export function usageNotice(status: string): string {
  if (status === "现行") return "";
  return "待核，不得直接套用";
}
