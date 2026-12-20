/**
 * How a page break looks in HTML: `<hr data-page-break>`. A plain `<hr>` stays
 * a divider; this one is claimed by PageBreakNode at a higher priority, so a
 * page break survives HTML round trips (Word import, copy and paste).
 */
export const PAGE_BREAK_ATTRIBUTE = 'data-page-break';
