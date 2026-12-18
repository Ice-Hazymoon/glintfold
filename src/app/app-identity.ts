// Keep the packaging demo independent of the user's normal workspace.
export const pouchDemo =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("demo") === "pouch";

export const appIdentity = {
  id: pouchDemo ? "plastic_pouch_demo" : "plastic_procedural",
  title: "Glintfold",
} as const;
