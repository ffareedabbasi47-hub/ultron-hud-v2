/**
 * Executive MS Office Creative Playbooks — compact high-signal strategy rules
 * shared by both REST (`src/lib/gemini.ts`) and Live Voice (`src/lib/liveEngine.ts`)
 * so ULTRON designs like a senior consulting designer instead of dumping plain text.
 */

const OFFICE_PLAYBOOK_SHORT = `
MS OFFICE CREATIVE STUDIO (v6.0):
- Strategy BEFORE calling tool: pick best theme, varied layouts, KPIs, formulas, charts & clean filename (auto-saves to Desktop).
- PowerPoint (office_powerpoint): 16:9 widescreen, NEVER plain slides! Mix layouts:
  title -> agenda -> section -> stats / big_number -> cards -> two_column / swot -> timeline / funnel -> comparison_matrix / table -> chart -> quote -> closing.
  Always add speaker notes & concise crisp copy (max 12-16 words/bullet).
- Word (office_word): Use structured blocks: cover -> kpi_row -> includeToc(for long docs) -> heading1/2/3 -> paragraph -> callout -> bullets/numbered -> table -> signature -> page_break. Supports watermark ("DRAFT"/"CONFIDENTIAL") & exportPdf.
- Excel (office_excel): Use sheets array with title/subtitle, kpis (real =SUM/=AVERAGE/=COUNTIF formulas), headers + rows + totalsRow:true, columnFormats, conditionalFormatting ("data_bar"/"color_scale"/"variance"), freezeHeader:true, charts (column/bar/line/pie), exportPdf for print-ready report.
- Outlook (office_outlook): list_inbox, draft_email, send_email, create_event, list_events via local MS Outlook COM.
- Always confirm file path ONLY after tool returns ok:true.
`;

module.exports = { OFFICE_PLAYBOOK_SHORT };
