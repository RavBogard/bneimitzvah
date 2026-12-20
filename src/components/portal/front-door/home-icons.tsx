import type { ReactElement } from "react";
import type { ReadTab } from "../public-reading/urls";

/** The home's door icons, drawn as the site bar draws its places: a 24px stroke on currentColor, round caps. Decoration beside each door's name. */
const draw = (children: ReactElement) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;

export const DOOR_ICONS: Readonly<Record<ReadTab, ReactElement>> = {
  // What it's about: a page of lines, the story told.
  overview: draw(<><path d="M6 3.5h8.5L19 8v11.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" /><path d="M14 3.5V8h5M8.5 12h7M8.5 15.5h7M8.5 19h4" /></>),
  // Sources: a speech mark, other voices on the verse.
  sources: draw(<><path d="M4 5.5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9l-4.5 3.5V16.5H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" /><path d="M8.5 9.5v2.5M12 9.5v2.5" /></>),
  // Read it: the open book Readings draws.
  read: draw(<path d="M3.5 5.5c3-1 5.8-.7 8.5 1.2 2.7-1.9 5.5-2.2 8.5-1.2v13c-3-1-5.8-.7-8.5 1.2-2.7-1.9-5.5-2.2-8.5-1.2zM12 6.7v13" />),
  // Chant it: the notes Learn draws.
  chant: draw(<><path d="M9 17.5V5.5l10-2v12" /><circle cx="6.5" cy="17.5" r="2.5" /><circle cx="16.5" cy="15.5" r="2.5" /></>),
};
