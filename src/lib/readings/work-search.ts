/** Search display names without making a query language out of punctuation or Hebrew marks. */
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0591-\u05C7]/g, "").replace(/[׳״’'".,;:()\-–—]/g, " ").toLocaleLowerCase().replace(/\s+/g, " ").trim();
const ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  Rashi: ["רשי", "רש י"], Ramban: ["רמבן", "רמב ן"], "Ibn Ezra": ["אבן עזרא", "אבע"],
});
/** English/Hebrew work-title match, including ordinary initials and geresh or niqqud variants. */
export function matchesWork(title: string, heTitle: string | null | undefined, query: string): boolean {
  const needle = normalize(query); if (!needle) return true;
  return [title, heTitle ?? "", ...(Object.hasOwn(ALIASES, title) ? ALIASES[title]! : [])].some(value => normalize(value).includes(needle));
}
