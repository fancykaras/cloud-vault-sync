import { getLanguage } from "obsidian";
import { en } from "./en";
import { zh } from "./zh";

// Obsidian reloads plugins when the user changes the app language.
export function messagesFor(language: string): typeof en {
  return /^zh(?:[-_]|$)/i.test(language) ? zh : en;
}

export const t = messagesFor(getLanguage());
