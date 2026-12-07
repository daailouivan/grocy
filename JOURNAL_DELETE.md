# Stock journal: delete entry (fork delta on v4.7.1)

This branch (`journal-delete`) adds a **Delete** action to **Stock > Journal**. Upstream Grocy only has **Undo**, which leaves a crossed-out row in the journal.

## Behavior

- **API:** `DELETE /api/stock/bookings/{bookingId}`
  - Same permission as the undo endpoint: `STOCK_EDIT`.
  - If the booking is not undone yet, it is undone first with the existing `StockService::UndoBooking()` logic. Then the `stock_log` row is hard-deleted.
  - If the booking is already undone (crossed out), it is only hard-deleted.
  - Returns `204` on success. Returns `400` with `{"error_message": "..."}` on error: booking does not exist, or the undo failed (for example "Booking has subsequent dependent bookings, undo not possible").
  - The undo and the delete run in one DB transaction. If anything fails, nothing changes.
- **Correlation groups:** bookings that share a `correlation_id` are undone together by `UndoBooking`. These are the two sides of a transfer (`transfer_from`/`transfer_to`), or the old/new pair of a stock entry edit (`stock-edit-old`/`stock-edit-new`). Delete treats them the same way: **all rows of the correlation group are deleted together**, so no orphaned crossed-out partner row is left. This also applies when the clicked row is already undone but its partner is not: the partner is undone, then both are deleted.
- **Transaction groups:** bookings that only share a `transaction_id` (for example a consume that spanned several stock entries, or a recipe consumption) are **not** grouped. The booking-level undo endpoint does not group them either, only `POST /api/stock/transactions/{transactionId}/undo` does. Deleting one such row undoes and deletes only that row.
- **Inherited undo limitations (upstream behavior, unchanged):** Delete relies on `UndoBooking`, so it has the same limits:
  - For bookings without a `correlation_id`, upstream's "subsequent dependent bookings" check does not match anything, because of SQL NULL semantics in `(correlation_id IS NOT NULL OR correlation_id != :3)`. So undoing, and therefore deleting, an earlier purchase whose stock was later consumed can succeed and remove more stock than the purchase added.
  - Undoing a purchase deletes the whole `stock` row for its `stock_id`. If a later purchase was merged into the same stock entry, that later amount is removed too.
  Both behave exactly like the existing Undo button.
- **Price caches:** Grocy 4.7.1 has a `stock_log_DEL` trigger that deletes from `cache__products_average_price` and `cache__products_last_purchased` `WHERE product_id = OLD.id`. It uses the log row id, not the product id. After the delete, the new code rebuilds both cache rows from their views, for the deleted booking's product and for the product whose id equals the deleted log row id.
- **UI:** each journal row gets a red trash button next to Undo, including undone (crossed-out) rows. It is disabled for users without `STOCK_EDIT` (`permission-STOCK_EDIT`). Clicking it opens a bootbox confirm dialog. After confirming, the UI calls the new API and reloads the page.
- **Localization:** the new strings are English source strings used through `__t()`: "Delete journal entry", the confirm message, and "Journal entry successfully deleted". `localization/en/strings.po` is a dummy file upstream ("This is a dummy file"), so nothing was added there.

## Changed files

| File | Change |
| --- | --- |
| `routes.php` | Route `DELETE /api/stock/bookings/{bookingId}` -> `StockApiController::DeleteBooking` |
| `controllers/Api/StockApiController.php` | New `DeleteBooking` controller method (permission `STOCK_EDIT`, 204 / 400) |
| `services/StockService.php` | New `StockService::DeleteBooking()` (undo first, then hard-delete, correlation group, cache refresh) |
| `grocy.openapi.json` | `delete` operation on `/stock/bookings/{bookingId}` |
| `views/stockjournal.blade.php` | Delete button per journal row |
| `public/viewjs/stockjournal.js` | Confirm dialog, API call, reload |
| `JOURNAL_DELETE.md` | This file |

**No database migrations.** The `migrations/` folder is unchanged from v4.7.1.

## Deploying to linuxserver/grocy:4.7.1

**Back up the Grocy database first** (the `/config` volume, `grocy.db`). Even though there are no migrations, the new action permanently deletes journal rows.

The app lives in **`/app/www/`** in the `lscr.io/linuxserver/grocy:4.7.1` image. This was checked by exporting the image with `crane`. Its `version.json` says 4.7.1, and the six changed files are byte-identical to the `v4.7.1` tag.

Only these files need replacing (not `JOURNAL_DELETE.md`):

```
routes.php
controllers/Api/StockApiController.php
services/StockService.php
grocy.openapi.json
views/stockjournal.blade.php
public/viewjs/stockjournal.js
```

### Option A: drop-in (bind-mount or copy)

Get the files from the fork branch:

```
git clone -b journal-delete https://github.com/daailouivan/grocy.git grocy-journal-delete
```

Copy them into the running container:

```
cd grocy-journal-delete
for f in routes.php controllers/Api/StockApiController.php services/StockService.php \
         grocy.openapi.json views/stockjournal.blade.php public/viewjs/stockjournal.js; do
  docker cp "$f" grocy:/app/www/"$f"
done
docker restart grocy
```

Files copied this way are lost when the container is recreated (image update). For persistence, bind-mount each file read-only in the compose file:

```yaml
services:
  grocy:
    image: lscr.io/linuxserver/grocy:4.7.1
    volumes:
      - ./grocy-journal-delete/routes.php:/app/www/routes.php:ro
      - ./grocy-journal-delete/controllers/Api/StockApiController.php:/app/www/controllers/Api/StockApiController.php:ro
      - ./grocy-journal-delete/services/StockService.php:/app/www/services/StockService.php:ro
      - ./grocy-journal-delete/grocy.openapi.json:/app/www/grocy.openapi.json:ro
      - ./grocy-journal-delete/views/stockjournal.blade.php:/app/www/views/stockjournal.blade.php:ro
      - ./grocy-journal-delete/public/viewjs/stockjournal.js:/app/www/public/viewjs/stockjournal.js:ro
```

Blade compiles views into a cache under the data path (`viewcache`). If the old journal view still shows after a restart, clear that cache folder.

### Option B: custom image

`Dockerfile` next to the checked-out branch:

```dockerfile
FROM lscr.io/linuxserver/grocy:4.7.1
COPY routes.php /app/www/routes.php
COPY controllers/Api/StockApiController.php /app/www/controllers/Api/StockApiController.php
COPY services/StockService.php /app/www/services/StockService.php
COPY grocy.openapi.json /app/www/grocy.openapi.json
COPY views/stockjournal.blade.php /app/www/views/stockjournal.blade.php
COPY public/viewjs/stockjournal.js /app/www/public/viewjs/stockjournal.js
```

```
docker build -t grocy-journal-delete:4.7.1 .
```

Then point the compose `image:` at `grocy-journal-delete:4.7.1` and recreate the container.

In both options, keep the image pinned to `4.7.1`. Later upstream versions may change these files, so re-check the delta before updating.
