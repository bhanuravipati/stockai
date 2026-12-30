# The industry filter

**Why.** What makes a good bank does not make a good steel maker. The usual page asks everyone about P/E and ROCE, and a bank has no ROCE. Choosing an industry should change the questions, not only shorten the list.

**Approaches.** A, a smart filter on the screen page: the industry changes the table, charts, ready screens and city questions. B, A plus own building shapes and special charts per industry. C, a home page per industry. Chosen: A first. B may follow for the largest families; C overlaps with `/industry`.

**Families.** Yahoo has 126 industries here and 46 hold fewer than five companies, so they are grouped into 19 families, each of which can be narrowed to its industries.

**What a family sets** (`lib/screener/families.ts`): a line on how it makes money, five figures that matter, the map's two axes, the city's height, three ready screens that are also the city's first questions, and what our data does not have (bad loans, order books). The radar compares with the whole family, and the city has a block per industry. Each family keeps its own board in the browser.

**Several at once.** Banks, lenders and markets together are laid out like the first chosen. Any other mix uses the usual figures and shows the families side by side.

**A condition nobody can meet** (ROCE on banks) is said so on the page (`silent`).

**Link and saved screens.** `in=metals,banks&only=Steel|Copper`. Changing the industry clears what was set in the charts and keeps the query.

**Limits.** Yahoo decides which industry a company is in, and it is sometimes wrong. The query language still knows only `Sector`; Ask AI does not see the filter, though its query runs inside it.
