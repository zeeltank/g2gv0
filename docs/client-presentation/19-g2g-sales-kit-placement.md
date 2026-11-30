# G2G deck: where it lives and how it is shared (runbook)

Owner's rule (28 Nov 2026): the G2G deck is explained by the sales person from **Product Portfolio > G2G > Sales Kit**. It is NOT a My Learning course and has no launcher. **Status 30 Nov 2026: step 2 is DONE on the live site.** The owner pointed at the empty Sales Kit of G2G (`/portfolio/g2g?tab=kit`, "Sales Kit 0") and said it was not in db3; the deck code was already live (PR #411 merged, Production deployment of 14d56bd succeeded 30 Nov 05:47 UTC). One link entry was added through the product's own Add link form, signed in as the owner's Admin (saved browser session, one POST to `/api/product-master/3/kit/links`, every other write blocked): title `G2G: which skills will your company need next year?`, link `/signals/portfolio/deck/g2g`, kind Demo presentation, with a one-line "what it is for". Checked afterwards on a fresh page: Sales Kit 1, the entry is listed, and its address opens the deck (HTTP 200). To undo it: the three-dot menu on the entry in the Sales Kit tab. The PowerPoint item (step 3) and the public link (step 4) are still to do; nothing else in this runbook has been run.

## What the code already gives
- The web deck opens at `/signals/portfolio/deck/g2g` (signed in) and `/module/lms/learning/client-presentation/g2g`. `g2g` is registered in `lib/client-presentation/link.ts` (`CLIENT_PRESENTATION_KEYS`), `deck.ts` (`DECKS`), `presenter-deck.ts` and `decks.ts`. Anything not registered stays a plain 404.
- The Sales Kit recognises a deck link by its address: `deckKeyOf` in `lib/portfolio/sales-kit-model.ts` accepts `/signals/portfolio/deck/<key>`, and `lib/share-kit/shared-item.ts` shows it in the player only for a key in `CLIENT_PRESENTATION_KEYS`. So a kit item of kind "presentation" with the link `/signals/portfolio/deck/g2g` opens the interactive deck, and its public link (Sales Kit "Public link": 48-character token, no expiry by default, can be stopped) opens `/share/kit/<token>` with the deck player and no presenter notes.
- A second public route exists for a signed deck link: `/present/g2g?k=<signed link>` (`scripts/client-presentation/make-share-link.mjs --deck g2g`, needs `CLIENT_PRESENTATION_SHARE_SECRET` set in the host). The Sales Kit route above needs no secret.

## Steps after the g2gv0 pull request is merged and deployed (owner or on his word)
1. Open Product Portfolio > G2G (Product page) > Sales Kit tab (rights: Admin, HR and HR Executive manage; Reporting Manager and Employee view).
2. Add a link: title `G2G: which skills will your company need next year?`, kind Presentation (Interactive deck), address `/signals/portfolio/deck/g2g`. No course, no wire script.
3. When the PowerPoint exists: upload `ScholarClone-style` file `G2G-Client-Presentation.pptx` (name to be agreed) as a second kit item. The live host body limit for a large file was not checked for the ScholarClone deck either: check it before the real upload (the ScholarClone PPTX is 54.7 MB).
4. Press Public link on the deck item to give a customer a link; stop or renew it from the same card.
5. Check on the live site as a sales person (Reporting Manager or Employee profile: view only) that the item opens.

## What must NOT happen
- No My Learning course, no `wire-course-*` script, no new menu row.
- No data written to db3 or the dev database by me without the owner's word; kit items are created through the Sales Kit screen, which writes the `g2g_product_kit_items` row and files uploads in the Document Library.
