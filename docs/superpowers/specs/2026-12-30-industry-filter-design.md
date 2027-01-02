# The industry filter

**Why.** What makes a good bank does not make a good steel maker. The usual page asks everyone about P/E and ROCE, and a bank has no ROCE. Choosing an industry should change the questions, not only shorten the list.

**Approaches.** A, a smart filter on the screen page: the industry changes the table, charts, ready screens and city questions. B, A plus own building shapes and special charts per industry. C, a home page per industry. Chosen: A, then B for every family. C overlaps with `/industry`.

**Families.** Yahoo has 126 industries here and 46 hold fewer than five companies, so they are grouped into 19 families, each of which can be narrowed to its industries.

**What a family sets** (`lib/screener/families.ts`): a line on how it makes money, five figures that matter, the map's two axes, the city's height, three ready screens that are also the city's first questions, and what our data does not have (bad loans, order books). The radar compares with the whole family, and the city has a block per industry. Each family keeps its own board in the browser.

**Its own picture** (`lib/screener/pictures.ts`, drawn by `own-picture.tsx`): five kinds serve all 19. Cash loop (stock and customers less suppliers), good and bad years (net margin in every year we have), per employee, eaten by interest, and where returns come from (return on assets against leverage, with lines of equal return on equity). It is a tab in the Explorer and a chart on the board.

**Its own roof** (`ROOFS`, shapes in `city-scene.ts`): the kind of business can be told from above. Shown when 300 buildings or fewer are on the stage, or from near. A shape only names the trade; it says nothing good or bad.

**Several at once.** Banks, lenders and markets together are laid out like the first chosen. Any other mix uses the usual figures and shows the families side by side; the city has a block for each family.

**A condition nobody can meet** (ROCE on banks) is said so on the page (`silent`).

**Link and saved screens.** `in=metals,banks&only=Steel|Copper`. Changing the industry clears what was set in the charts and keeps the query.

**Beside the charts** (`components/screener/industry-picker.tsx`): the same choice in a small menu next to the tabs, which stays in view over the Explorer, My board and the 3D market. Searching finds a single industry, such as Steel, and brings its family along. One choice, two places: a second filter for the charts alone would disagree with the list. The rules of a click are `withFamily` and `withIndustry`.

**Limits.** Yahoo decides which industry a company is in, and it is sometimes wrong. The query language still knows only `Sector`; Ask AI does not see the filter, though its query runs inside it.
