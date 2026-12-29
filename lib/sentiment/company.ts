/**
 * The company a run is for. Search lists every listed company, but a Company row only exists once
 * someone opens its page, so one picked straight from search is added from Yahoo here.
 */
export async function companyForRun<C>(
  symbol: string,
  deps: { find(symbol: string): Promise<C | null>; resolve(symbol: string): Promise<C | null> }
): Promise<C | null> {
  return (await deps.find(symbol)) ?? (await deps.resolve(symbol));
}
