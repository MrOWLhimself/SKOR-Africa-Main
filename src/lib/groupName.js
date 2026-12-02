/** "Group A", "group a", "A" and "Grp A" are the same group. Matches and standings often store just the letter. */
export const normGroup = (name) => String(name ?? "").toLowerCase().replace(/^\s*(group|grp|pool)\s*/, "").replace(/\s+/g, " ").trim();
export const sameGroup = (a, b) => !!normGroup(a) && normGroup(a) === normGroup(b);
