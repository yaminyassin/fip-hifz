export const RE2JS = {
  compile(): never {
    throw new Error("Firestore pipeline regexes are left out of this build, see vite.config.ts");
  },
};
