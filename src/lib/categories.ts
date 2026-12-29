/** Display names for project categories, shared by the Work filter chips and the project cards. */
const labels: Record<string, string> = { video: 'Events & video', admin: 'Executive support' };

/** Senior work first: where a list of case studies breaks ties between categories. */
const lead = ['operations', 'consulting', 'automation', 'video', 'admin'];
export const categoryRank = (c: string) => (lead.includes(c) ? lead.indexOf(c) : lead.length);

export const categoryLabel = (c: string) => labels[c] ?? c.charAt(0).toUpperCase() + c.slice(1);
