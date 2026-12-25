// What each pedal does to a sentence. The first two are what the dictionary
// knows how to spell, and [brackets] mark what the cleanup takes out.

const SAID = "[um] [so] the bug is in the {supabase} client [uh] can you make the {next} route return early instead of nesting everything";
const CLEAN = {
  plain: "The bug is in the {supabase} client. Can you make the {next} route return early instead of nesting everything?",
  style: "bug's in the {supabase} client, can you make the {next} route return early instead of nesting everything?",
};
const SHORT = {
  plain: "Bug's in the {supabase} client. Make the {next} route return early.",
  style: "bug's in the {supabase} client, make the {next} route return early?",
};
const HEARD = { supabase: "super base", next: "next js" };
const MEANT = { supabase: "Supabase", next: "Next.js" };

/** The words that come out, once whichever pedals are on have had a go at them. */
export function wordsAfter({ cleanup, dictionary, style, shorter }) {
  const spelling = dictionary ? MEANT : HEARD;
  const text = cleanup ? (shorter ? SHORT : CLEAN)[style ? "style" : "plain"] : SAID;
  return text.replace(/\{(\w+)\}/g, (_, name) => spelling[name]).split(" ").map((word) => ({
    word: word.replace(/[[\]]/g, ""),
    isFiller: word.startsWith("["),
  }));
}
