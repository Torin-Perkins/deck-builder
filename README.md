# Commander Deck Builder

A Magic: The Gathering deck builder for the Commander format. It runs entirely in the browser and is made to be hosted on GitHub Pages.

- **See the deck** as stacked card images, a grid or a list, grouped by type, role, mana value or color.
- **Balance** counts ramp, card draw, removal, board wipes, counterspells and more, shows what's short, and suggests cards for each gap. It also shows the mana curve, card types against the EDHREC average, and Game Changers.
- **Add** searches by name, keyword, creature type or theme ("proliferate", "sac outlet"), and picks out keywords from your commander. Scryfall syntax works too.
- **Lands** recommends a land count, checks sources for each color, splits basics and suggests nonbasics by price. Spells with a land on the back (MDFCs) count as lands.
- **Ideas** shows what other players run with your commander, by theme.
- **Advisor** asks Claude to review the deck.
- Import and export plain-text lists (Moxfield, Archidekt, Arena and similar).

Decks are saved in your browser only. Export a list to back it up or move it.

## Put it online

1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Merge to `main`. The **Deploy to GitHub Pages** workflow publishes the site, and again on every later push.

Pages on a private repository needs a paid GitHub plan. On a free plan, make the repository public.

## The advisor and API keys

A static site can't hold a secret, so there is no built-in key. Each player can either copy a ready-made prompt into any Claude chat, or save their own Anthropic API key. A saved key sits in that browser's local storage and is sent only to Anthropic, and reviews are billed to it. Other pages on the same `github.io` address share that storage, so use a key with a spending limit.

The advisor uses Claude Opus 5.6, which needs 30-day data retention on the API account. If Claude declines a request, the API retries it on a fallback model.

## Development

```bash
npm install
npm run dev     # local site
npm test        # unit tests
npm run build   # type-check and build to dist/
```

| Where | What |
|---|---|
| `src/lib/roles.ts` | Rules-text patterns that assign roles, and the usual range for each |
| `src/lib/lands.ts` | Land count, color sources, basic split |
| `src/lib/scryfall.ts`, `src/lib/edhrec.ts` | Card data, with rate limiting and a one-day EDHREC cache |
| `src/lib/advisor.ts` | The Claude request |

### How the numbers work

- **Land count** uses a regression credited to Frank Karsten: `31.42 + 3.13 × average mana value − 0.28 × cheap ramp and draw`.
- **Color source targets** are approximations of Karsten's tables, so treat them as a guide.
- **Role ranges** are common Commander rules of thumb. You can change the minimum per deck, and correct any card's roles by opening it.
- EDHREC has no documented public API. This uses the JSON files behind its site, so it could break if they change. Suggestions then fall back to Scryfall.

Card data and images come from [Scryfall](https://scryfall.com) and deck statistics from [EDHREC](https://edhrec.com). This is unofficial fan content, not approved or endorsed by Wizards of the Coast.
