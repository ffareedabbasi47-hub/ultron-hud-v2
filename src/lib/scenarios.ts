// Zero fake chat messages, zero fake steps, zero deprecated hardcoded model IDs!
// Models are fetched live from GET https://generativelanguage.googleapis.com/v1beta/models.
// Only used as initial label hint before the user enters a key.
export const FALLBACK_MODELS = [
  { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash (Fetch live models with key)' },
  { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
];
