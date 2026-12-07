import type { ContentFaqItem, ContentSection } from '../types/gazette.ts';

export function countHanziWords(
  sections: ContentSection[],
  faqs: ContentFaqItem[] = [],
): number {
  const parts: string[] = [];
  for (const s of sections) {
    parts.push(s.heading, ...s.paragraphs, ...(s.bullets ?? []));
    if (s.table) {
      if (s.table.caption) parts.push(s.table.caption);
      parts.push(...s.table.headers, ...s.table.rows.flat());
    }
  }
  for (const f of faqs) {
    parts.push(f.q, f.a);
  }
  const matched = parts.join('').match(/[\u4e00-\u9fa5]/g);
  return matched ? matched.length : 0;
}

export function estimateReadingMinutes(hanziCount: number): number {
  return Math.max(1, Math.ceil(hanziCount / 380));
}

export function formatYuanPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || value <= 0) return '官网实时';
  return Number.isInteger(value) ? `¥${value}` : `¥${value.toFixed(2)}`;
}

export function formatUnitCost(value: number | null | undefined): string {
  if (value === null || value === undefined || value <= 0) return '按官网规格';
  return `¥${value.toFixed(2)}/GB`;
}

export function formatDevicePolicy(code: string): string {
  if (code === 'unlimited') return '多设备灵活并发';
  if (code === 'portal_rule') return '以官网面板并发说明为准';
  return '多端设备兼容';
}

export function formatClientCompat(code: string): string {
  if (code === 'universal') return '全主流客户端通用';
  if (code === 'portal_client') return '兼容主流 Clash / V2Ray / 小火箭';
  return '主流协议兼容';
}

export function formatRefundRule(code: string): string {
  if (code === 'explicit_refund') return '支持按规则退款';
  if (code === 'portal_policy') return '按官网服务条款执行';
  return '详见官网条款';
}
