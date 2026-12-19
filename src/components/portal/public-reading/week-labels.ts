/** The weekly guide's labels, kept apart so the print sheet can say them without loading the weekly home. */
/** The Sources step's label, in the pattern of the guides' "Written by Claude for {shortName} · not yet reviewed by {rabbiName}". */
export const sourcesLabelText = (shortName: string, rabbiName: string) => `Chosen by Claude for ${shortName} · not yet reviewed by ${rabbiName}`;
/** Under Claude's own English of a source Sefaria has no English for. */
export const translationLabelText = (shortName: string, rabbiName: string) => `Translated by Claude for ${shortName} · not yet reviewed by ${rabbiName}`;
