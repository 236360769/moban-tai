export const CATEGORIES = ["过程表单", "招标文件", "评标定标", "合同范本", "条款母本", "报价清单", "输出成果", "笔记骨架"] as const;
export const STAGES = ["招采计划", "供方管理", "招标定标", "合同签订", "履约变更", "验收交付", "结算付款", "通用"] as const;
export const STATUSES = ["现行", "待确认", "待核", "历史"] as const;
export const EDIT_STATUSES = ["待确认", "待核", "历史"] as const;
export const SPECIALTIES = ["总包", "分包", "材料设备", "服务", "通用"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Stage = (typeof STAGES)[number];
export type Status = (typeof STATUSES)[number];
export type Specialty = (typeof SPECIALTIES)[number];

export type Section =
  | { id: string; type: "heading"; text: string }
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "fields"; title: string; items: { label: string; value: string }[] }
  | { id: string; type: "table"; title: string; columns: string[]; rows: string[][] }
  | { id: string; type: "checklist"; title: string; items: string[] }
  | { id: string; type: "signoff"; title: string; roles: string[] };

export type TemplateRecord = {
  id: string;
  code: string;
  name: string;
  category: string;
  stage: string;
  specialty: string;
  status: string;
  version: string;
  summary: string;
  usageNotes: string;
  sourceNote: string;
  sections: Section[];
  body: string;
  syncPath: string;
  seeded: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  checkedSource: string;
  confirmedBy: string;
  confirmedAt: string | null;
};

export type ClauseRecord = {
  id: string;
  code: string;
  title: string;
  body: string;
  specialty: string;
  mandatory: boolean;
  updatedAt: string;
};

export type ClauseUse = {
  clauseId: string;
  title: string;
  insertedText: string;
  stale: boolean;
  mandatory: boolean;
  specialty: string;
};

export type TemplateInput = {
  code: string;
  name: string;
  category: string;
  stage: string;
  specialty: string;
  status: string;
  version: string;
  summary: string;
  usageNotes: string;
  sourceNote: string;
  sections: Section[];
  body: string;
  checkedSource?: string;
  confirmedBy?: string;
  confirmedAt?: string | null;
  clauseIds?: string[];
  refreshedClauseIds?: string[];
};

export type FillRecord = {
  id: string;
  templateId: string;
  templateCode: string;
  templateName: string;
  templateVersion: string;
  templateStatus: string;
  filledBy: string;
  format: string;
  createdAt: string;
};

export type RevisionRecord = {
  id: string;
  templateId: string;
  note: string;
  createdAt: string;
  snapshot: TemplateInput & { name: string };
};
