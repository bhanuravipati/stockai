/** The research agent takes a plain symbol; search results carry an exchange suffix. */
export const baseSymbol = (symbol: string): string => symbol.trim().toUpperCase().replace(/\.(NS|BO)$/, "");
