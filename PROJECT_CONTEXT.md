# Ecommerce Admin Project Context

Ovaj dokument je handoff za Codex ili developera koji otvara ovaj repo u drugom VS Code prozoru. Ne sadrzi realne secret vrednosti iz `.env`.

Zadnje vece azuriranje: 2026-08-09, posle Bex produkcionog deploy-a, print link fix-a i bulk timeout fix-a.

## Repository Identity

- Project: `ecommerce-admin`
- Local path tokom rada: `C:\Users\Dimitrije\Desktop\Dimitrije\Projekti\ecommerce-admin-bak`
- Uloga: Admin panel i API backend za povezani ecommerce/shop projekat.
- Framework: Next.js Pages Router, React 18, Tailwind CSS.
- Data layer: MongoDB native driver plus Mongoose modeli.
- Auth:
  - Admin UI/API: NextAuth Google provider.
  - Local dev login postoji za lokalni rad.
  - Customer auth za shop: custom JWT + bcrypt.
- Upload: AWS S3 bucket `dimitrije-next-ecommerce`, region `eu-north-1`.
- Povezan projekat: `ecommerce-front-bak`/shop frontend koristi public API-je ovog admin projekta.

## Useful Commands

```bash
npm run dev
npm run build
npm run lint
```

Validirano 2026-08-08:

- `npm.cmd run build` prolazi sa Next.js 15.5.22.
- `git diff --check` nema whitespace greske; pojavljuju se samo Windows CRLF upozorenja.

Validirano 2026-08-09:

- `npm.cmd run build` prolazi posle produkcionih hotfix-eva.
- `npm.cmd run lint` prolazi; `next lint` javlja samo deprecation notice za Next.js 16.
- Zadnji production commit na `main`: `ae4b40b Avoid Bex bulk timeout`.
- Prethodni hotfix commit: `09208bb Fix production print links`.
- Glavni Bex commit: `6d4744c Implement Bex order integration`.

## Git And Deployment State

- GitHub remote: `https://github.com/dimitrijekokovic/PromajaShop.git`
- Production branch: `main`
- Bex feature branch koji je prvobitno pushovan: `bex-integration`
- Bex feature je zatim fast-forward merge-ovan u `main` i pushovan.
- Vercel production deploy se pokrece sa `main`.
- Preview deploy sa `bex-integration` ne menja production URL.
- Production URL u radu: `https://promaja-shop.vercel.app`
- Custom/public domain u praksi: `https://promajafishing.com`

Important deployment notes:

- Ako se promeni GitHub `main`, sacekati da Vercel deployment bude `Ready`.
- Posle env promene u Vercel-u obavezno uraditi redeploy; vec postojeci deployment ne dobija nove env vrednosti retroaktivno.
- Ako admin vidi star UI posle deploy-a, probati hard refresh (`Ctrl + F5`).
- `FUNCTION_INVOCATION_TIMEOUT` u bulk Bex toku znaci da Vercel serverless funkcija traje predugo, ne da je Bex nuzno odbio zahtev.

## Environment Variables

Postojeci osnovni env kljucevi:

- `GOOGLE_ID`
- `GOOGLE_SECRET`
- `MONGODB_URI`
- `S3_ACCESS_KEY`
- `S3_SECRET_ACCESS_KEY`
- `JWT_SECRET`
- `NEXTAUTH_SECRET`
- `NEXTAUTH_URL`

Nemoj kopirati realne vrednosti u dokumentaciju ili chat.

### Bex Env

Bex integracija koristi server-only env vrednosti:

- `BEX_API_BASE_URL`
  - default: `https://api.bex.rs:62503/ship/api/Ship`
  - koristi se za `postShipments`, `DeleteShipments`, `listShipments`
- `BEX_ADDRESSES_BASE_URL`
  - default: `https://integrations.bexexpress.rs/api/Addresses`
  - koristi se za `Settlements` i `Streets`
- `BEX_SHIPMENTS_BASE_URL`
  - default: `https://integrations.bexexpress.rs/api/Shipments`
  - koristi se za `shipmentHistory` i `getLabelWithProperties`
- `BEX_POST_SHIPMENTS_PATH`
  - default: `/postShipments`
- `BEX_DELETE_SHIPMENTS_PATH`
  - default: `/DeleteShipments`
- `BEX_LIST_SHIPMENTS_PATH`
  - default: `/listShipments`
- `BEX_GET_LABEL_WITH_PROPERTIES_PATH`
  - default: `/getLabelWithProperties`
- `BEX_SHIPMENT_HISTORY_PATH`
  - default: `/shipmentHistory`
- `BEX_POST_SHIPMENTS_BODY_FORMAT`
  - default: `json`
- `BEX_AUTH_TOKEN`
- `BEX_CLIENT_ID`
- `BEX_SENDER_USE_CLIENT_ID`
- `BEX_SENDER_NAME_TYPE`
- `BEX_SENDER_NAME1`
- `BEX_SENDER_NAME2`
- `BEX_SENDER_ADRESS_TYPE`
- `BEX_SENDER_MUNICIPALITES`
- `BEX_SENDER_PLACE`
- `BEX_SENDER_STREET`
- `BEX_SENDER_HOUSE_NUMBER`
- `BEX_SENDER_APARTMENT`
- `BEX_SENDER_PHONE`
- `BEX_SENDER_CONTACT_PERSON`
- `BEX_SENDER_COMMENT`
- `BEX_SENDER_ACCOUNT_NUMBER`
- `BEX_DELIVERY_FEE`
  - trenutno pravilo: 480 RSD
- `BEX_FREE_DELIVERY_THRESHOLD`
  - trenutno pravilo: preko 6000 RSD je dostava 0 RSD
  - narudzbine do i ukljucujuci 6000 RSD placaju 480 RSD
- `BEX_TOTAL_PACKAGES`
  - default/praksa: 1
- `BEX_SERVICE_SPEED`
- `BEX_SHIPMENT_TYPE`
- `BEX_SHIPMENT_CATEGORY`
- `BEX_SHIPMENT_CONTENTS`
- `BEX_SHIPMENT_WEIGHT`
  - NE salje se za standardnu kategoriju osim ako je `BEX_SHIPMENT_CATEGORY=31`
  - kada se salje mora biti integer, jer Bex odbija decimalni weight
- `BEX_PAY_TYPE`
  - praksa: `1` zbog Bex odgovora da `6` trazi odobreno bezgotovinsko placanje
- `BEX_PAY_TO_SENDER_VIA_ACCOUNT`
  - za otkupne posiljke se salje `true`
- `BEX_INSURANCE_AMOUNT`
  - default/praksa: 0
- `BEX_SENDER_PRE_NOTIFICATION`
- `BEX_RECEIVER_PRE_NOTIFICATION`
- `BEX_PICKUP_TIME_FROM`
- `BEX_PICKUP_TIME_TO`
- `BEX_DELIVERY_TIME_FROM`
- `BEX_DELIVERY_TIME_TO`
- `BEX_LABEL_PAGE_SIZE`
  - praksa: 6
- `BEX_LANG`
- `BEX_USE_RESOLVED_ADDRESS_IDS`
- `BEX_ORDERS_START_DATE`
  - opcioni cutoff za Bex filtere i masovne akcije
  - default u kodu: `2026-08-07T22:00:00.000Z`, sto odgovara 2026-08-08 00:00 Europe/Belgrade

Important:

- Nikad ne commitovati ili lepiti pravi Bex token.
- Ako se token pojavi u screenshotu/logu/chatu, traziti novi token od Bex-a pre produkcije.
- Posle promene `.env` lokalni Next dev server treba restartovati.
- Lokalni `.env` nije commitovan i ne ide na GitHub.
- Vercel Production mora imati iste Bex env kljuceve kao lokalni `.env`, posebno `BEX_AUTH_TOKEN`.
- Ako u produkciji Bex vrati `The request header "X-Auth-Token" must contain an auth token.`, u Vercel Production env nedostaje `BEX_AUTH_TOKEN` ili redeploy nije uradjen posle dodavanja env-a.
- `NEXTAUTH_URL` za produkciju treba da odgovara produkcionom URL-u, npr. `https://promaja-shop.vercel.app` ili custom domen ako se on koristi kao primarni login URL.

### Vercel Production Env Checklist

Minimalno za Bex address/status/create flow:

- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `MONGODB_URI`
- `GOOGLE_ID`
- `GOOGLE_SECRET`
- `BEX_AUTH_TOKEN`
- `BEX_CLIENT_ID`
- `BEX_API_BASE_URL`
- `BEX_SHIPMENTS_BASE_URL`
- `BEX_POST_SHIPMENTS_PATH`
- `BEX_SHIPMENT_HISTORY_PATH`
- `BEX_SENDER_USE_CLIENT_ID`
- `BEX_SENDER_PHONE`
- `BEX_SENDER_CONTACT_PERSON`
- `BEX_SENDER_ACCOUNT_NUMBER`
- `BEX_DELIVERY_FEE`
- `BEX_TOTAL_PACKAGES`
- `BEX_SHIPMENT_CATEGORY`
- `BEX_SHIPMENT_CONTENTS`
- `BEX_PAY_TYPE`
- `BEX_PAY_TO_SENDER_VIA_ACCOUNT`

Ako `BEX_SENDER_USE_CLIENT_ID=false`, Vercel mora imati i rucne sender address env vrednosti (`BEX_SENDER_NAME1`, `BEX_SENDER_PLACE`, `BEX_SENDER_STREET`, `BEX_SENDER_HOUSE_NUMBER`, itd.).

## Main Data Models

### Product

File: `models/Product.js`

Polja:

- `title` required string
- `description` string
- `price` required number
- `images` array of strings
- `category` ObjectId ref `Category`
- `properties` object
- `stock` number default `0`
- `isExclusive` boolean default `false`
- timestamps enabled

Bitno:

- Product API dodaje computed `lowStock: product.stock <= 2` u GET response.
- Exclusive products mogu bez kategorije.
- Product form forsira exclusive stock na `1` i cisti category u UI.
- Korisnik je ranije naglasio da ne smemo pokvariti dodavanje proizvoda, edit i azuriranje stanja. Bex izmene ne smeju dirati taj tok bez posebnog razloga.

### Category

File: `models/Category.js`

Polja:

- `name` required string
- `slug` required unique string
- `parent` ObjectId ref `Category`, default `null`
- `properties` array, default `[]`

Properties format:

```js
{ name: "propertyName", values: ["value1", "value2"] }
```

### Order

File: `models/Order.js`

Polja:

- customer info: `name`, `email`, `phoneNumber`, `city`, `postalCode`, `streetAddress`, `country`
- `products`: `{ productId, name, price, quantity }`
- `total`
- `status`
  - default: `pending`
  - Bex tok moze postaviti:
    - `ready_to_ship`
    - `in_transit`
    - `delivered`
    - `returned`
    - `cancelled`
    - `cod_paid`
- `bex`
  - `shipmentId`
  - `trackingValue`
  - `shipmentStatus`
  - `deliveryFee`
  - `payToSender`
  - `createdAt`
  - `cancelledAt`
  - `cancelResponse`
  - `statusCheckedAt`
  - `statusResponse`
  - `currentStatusName`
  - `currentStatusLocation`
  - `currentStatusAt`
  - `currentStatusRaw`
  - `shipmentDetailsResponse`
  - `shipmentDetails`
  - `stateName`
  - `shipmentState`
  - `totalPrice`
  - `pickUpDate`
  - `deliveryDate`
  - `lastUpdate`
  - `complaint`
  - `codPaid`
  - `codPaidAt`
  - `lastPayload`
  - `lastRequest`
  - `lastPreviewRequest`
  - `lastEndpoint`
  - `lastAddressResolution`
  - `lastResponse`
  - `lastHttpStatus`
  - `lastError`
  - `lastErrorAt`
- top-level legacy/helper:
  - `bexShipmentId`
  - `bexTrackingValue`
- `createdAt`

Business rule:

- Shopper placa pouzecem: product total + Bex dostava.
- Bex dostava je 480 RSD za iznose do i ukljucujuci 6000 RSD.
- Bex dostava je 0 RSD za iznose preko 6000 RSD.
- Sender se primarno salje preko `ClientID` (`nameType: 3`).
- Receiver ide na adresu, ne parcel shop.

### Review

File: `models/Review.js`

Polja:

- `product` ObjectId ref `Product`, required
- `name` required string
- `comment` required string
- `rating` number, min 1, max 5
- timestamps enabled

### User

File: `models/User.js`

Mongoose model ima `name`, `email`, `password`, timestamps.

Custom auth API direktno pise u `users` kolekciju i koristi:

- `firstName`
- `lastName`
- `phoneNumber`
- `email`
- `password`
- `createdAt`

Known issue:

- `register.js` i `login.js` JWT payload sadrzi `email`, `firstName`, `lastName`, `phoneNumber`, ali ne `id`.
- `changePassword.js` ocekuje `decoded.id`, pa change password verovatno ne radi osim ako token iz drugog izvora ima `id`.

## API Routes

### `/api/products`

File: `pages/api/products.js`

- `GET` public za shop.
- `GET ?id=...` vraca jedan product populated with category and parent.
- `GET ?category=slug` vraca products u kategoriji.
- `GET` bez query vraca sve products populated.
- `POST`:
  - public lookup mode kada body ima `ids` array.
  - admin-only create inace.
- `PUT` admin-only update.
- `DELETE ?id=...` admin-only delete.

Create/update shape:

```js
{
  title,
  description,
  price,
  images,
  category,
  properties,
  stock,
  isExclusive
}
```

### `/api/categories`

File: `pages/api/categories.js`

- `GET` public za shop.
- `POST`, `PUT`, `DELETE` admin-only.
- `POST` generise slug iz category name.
- `PUT` menja name, parent, properties, ali trenutno ne regenerise slug.
- `DELETE` ocekuje body `{ _id }`.

### `/api/orders`

File: `pages/api/orders.js`

- CORS currently allows origin `http://localhost:3001`.
- `POST` public checkout endpoint za shop.
- `GET`, `PUT`, `DELETE` admin-only.
- `GET ?stats=true` vraca daily/weekly/monthly order i revenue totals.
- `GET ?month=MM&year=YYYY` vraca count/revenue za mesec.
- paginated `GET` vraca `{ orders, total }`.
- `GET` podrzava `bexStatus` filter:
  - `all`
  - `not_created`
  - `active`
  - `recorded`
  - `delivered`
  - `problem`
  - `cancelled`
- Bex filteri osim `all` su scoped na Bex period preko `BEX_ORDERS_START_DATE` ili default 2026-08-08.
- `PUT ?id=...` admin-only update delivery fields:
  - `name`
  - `phoneNumber`
  - `city`
  - `postalCode`
  - `streetAddress`
  - `country`
- `PUT` ne dozvoljava promenu delivery fields ako postoji aktivan Bex shipment/tracking id. Treba prvo stornirati Bex posiljku.
- `DELETE ?id=...` brise order.

Checkout `POST` expects:

```js
{
  name,
  email,
  phoneNumber,
  city,
  postalCode,
  streetAddress,
  country,
  cartProducts: [{ productId, quantity }]
}
```

Checkout behavior:

- Za svaki cart item cita product iz MongoDB.
- Order snapshot cuva trenutni product title i price.
- Total se racuna server-side.
- Ako ima dovoljno stock-a, decrementuje stock.
- Ako nema dovoljno stock-a, ipak kreira order item sa imenom/cenom, ali ne decrementuje stock.
- Ako lookup pukne, item dobija `name: "Nepoznat proizvod"` i `price: 0`.

### `/api/orders/[id]/bex`

File: `pages/api/orders/[id]/bex.js`

Admin-only Bex route za jednu porudzbinu.

Runtime:

- `export const config = { maxDuration: 60 }`
- Dodato zbog Bex poziva na produkciji/Vercel-u.

Methods/actions:

- `POST` with `{ preview: true }`
  - vraca sanitized payload koji bi isao u Bex.
  - ne kreira posiljku.
  - cuva/prokazuje `addressResolution`.
- `POST`
  - pravi realnu Bex posiljku.
  - pre kreiranja koristi Bex adresar (`Settlements` + `Streets`) da potvrdi adresu primaoca.
  - blokira kreiranje ako adresa nije potvrdjena.
  - posle uspeha cuva `bex`, `bexShipmentId`, `bexTrackingValue`.
  - setuje `status: "ready_to_ship"`.
  - ako se ponovo kreira posle storniranja, cisti `cancelledAt` i `cancelResponse`.
- `GET ?action=status`
  - poziva `shipmentHistory`.
  - poziva `listShipments`.
  - cuva current Bex status, shipment details, service price, COD info, pickup/delivery dates, complaint.
  - automatski mapira lokalni `order.status`.
- `GET ?action=label`
  - proxy za Bex adresnicu.
  - ocekuje `parcelLabel` base64 PDF.
  - vraca `application/pdf`.
- `DELETE`
  - salje Bex cancellation.
  - cisti top-level `bexShipmentId` i `bexTrackingValue`.
  - setuje `bex.currentStatusName = "Stornirano"`.
  - setuje `status: "cancelled"`.

Important:

- Bex nema test environment; `POST` i `DELETE` su realni pozivi.
- Label i status koriste `BEX_SHIPMENTS_BASE_URL`.
- Create/cancel/listShipments koriste `BEX_API_BASE_URL`.
- `getOrderShipmentId` preferira `trackingValue`, zatim legacy fields.

### `/api/orders/bex-statuses`

File: `pages/api/orders/bex-statuses.js`

Admin-only batch status sync.

- `export const config = { maxDuration: 60 }`
- `POST { orderIds, force }`
- Max batch: 15.
- Koristi `shipmentHistory` + `listShipments`.
- Automatski preskace:
  - orders bez Bex broja
  - finished orders ako nije `force`
  - stornirano/isporuceno/delivered ako nije force
- UI ga koristi za:
  - dugme `Osvezi Bex statuse`
  - auto refresh vidljivih aktivnih Bex posiljki ako nisu proverene u poslednjih 30 minuta.

### `/api/orders/bex-create-bulk`

File: `pages/api/orders/bex-create-bulk.js`

Admin-only batch create Bex shipments.

- `export const config = { maxDuration: 60 }`
- `POST { orderIds }`
- Max batch: 10.
- Radi sekvencijalno, jednu po jednu porudzbinu, da ne zatrpa Bex API.
- Za svaku porudzbinu:
  - proveri da je order iz Bex perioda.
  - proveri da nema aktivan Bex broj.
  - proveri missing Bex config.
  - proveri adresu preko Bex adresara.
  - ako adresa nije validna, upisuje `bex.lastAddressResolution` i `bex.lastError`, pa preskace tu porudzbinu.
  - ako je validna, kreira Bex shipment.
- Ako jedna porudzbina ima losu adresu, ostale validne porudzbine se i dalje kreiraju.
- Response uvek treba da bude JSON:

```js
{
  created: [{ orderId, orderLabel, shipmentId, trackingValue }],
  skipped: [{ orderId, orderLabel, reason }],
  errors: [{ orderId, orderLabel, reason }],
  updatedOrders,
  maxBatchSize
}
```

UI popup prikazuje:

- kreirane porudzbine + Bex broj
- preskocene porudzbine + konkretan razlog
- errors + konkretan razlog

Posebno vazno:

- Stornirana porudzbina moze ponovo da se cekira i kreira ako vise nema aktivan Bex broj.
- Kada se ponovo kreira, `cancelledAt` i `cancelResponse` se ciste da badge ne ostane `Stornirano`.
- Na Vercel produkciji je vidjen `FUNCTION_INVOCATION_TIMEOUT` kod batch-a od vise porudzbina.
- Mitigacija:
  - Bex address API response se kesira u serverless instanci u `lib/bex.js`.
  - Bex API rute imaju `maxDuration: 60`.
- Ako i dalje timeoutuje za veci batch, sledeci korak je da frontend salje selected orders u manjim chunk-ovima, npr. 2 porudzbine po requestu, i spaja rezultate u UI popup.

### `/api/reviews`

File: `pages/api/reviews.js`

- `GET` public, optional `productId`.
- `POST` public creates review.
- `DELETE ?id=...` admin-only.
- GET populates product title.

### `/api/upload`

File: `pages/api/upload.js`

- Admin-only.
- Multipart field: `file`.
- Upload to S3.
- Returns `{ links }`.
- Uses `multiparty`, `@aws-sdk/client-s3`, `mime-types`.
- `api.bodyParser` disabled.
- URL format: `https://dimitrije-next-ecommerce.s3.amazonaws.com/{filename}`.

### `/api/updateSlugs`

File: `pages/api/updateSlugs.js`

- Admin-only POST.
- Backfills missing category slugs from names.

### `/api/auth/[...nextauth]`

File: `pages/api/auth/[...nextauth].js`

- NextAuth Google provider.
- MongoDB adapter.
- Admin emails hardcoded:
  - `dimitrije.kokovic@gmail.com`
  - `lazarbatas@gmail.com`
- Session callback sets `session.user.role` to `admin` or `user`.
- Exports `isAdminRequest(req, res)`.
- Local dev login support exists via `lib/devAuth.js` and `/api/dev-auth`.

### `/api/customAuth/*`

Customer auth for shop:

- `register.js`
- `login.js`
- `validate.js`
- `changePassword.js`

See User model note for JWT `id` issue.

## Bex Integration Details

### Address Resolution

File: `lib/bex.js`

Flow:

1. Parse `order.streetAddress` into street + house number.
2. Fetch all Bex settlements with `/Settlements?municipalityId=0`.
3. Pick settlement candidates by postal code and/or city.
4. Fetch streets only for candidate settlement ids.
5. Match street by exact name, old name, or includes.
6. If no street is found for fallback settlement, store up to 8 `streetSuggestions`.

Important:

- `Settlements` i `Streets` response-i se kesiraju u memoriji serverless instance oko 6 sati (`BEX_ADDRESS_CACHE_TTL_MS`).
- Cache je per warm serverless instance; nije trajni DB cache i moze nestati kada Vercel ugasi instancu.
- Cache je dodat da bulk create ne radi iste Bex address pozive za svaku porudzbinu i da se smanji rizik od Vercel timeout-a.
- Street suggestions are NOT from whole Serbia.
- Suggestions are pulled from Bex `/Streets?settlementId=...` for the selected Bex settlement.
- UI displays selected Bex settlement/zip under suggestions.
- If address is not confirmed, create shipment is blocked.
- Admin can edit delivery address in modal and click `Sacuvaj i proveri`.

### Known Bex Fixes Already Applied

These came from real Bex API support/debugging:

- `shipmentWeight` is omitted unless category is 31. For category 31 it must be integer.
- `payToSenderViaAccount` is set true for COD payloads.
- `BEX_PAY_TYPE=1` is used because `payType=6` requires approved cashless payment on Bex contract.
- `payToSender` is product total + delivery fee.
- JSON parser accepts Bex responses even when content-type is not clean JSON.
- Label endpoint expects base64 PDF in `parcelLabel`.
- Status endpoint uses `trackingValue`.
- Bex listShipments is used for richer shipment details.

### Bex Status Mapping

File: `lib/bexStatus.js`

Local status mapping:

- Bex contains `storn` -> `cancelled`
- Bex contains `isplacena otkupnina` -> `cod_paid`
- Bex contains `dostavljeno` or `isporuc` -> `delivered`
- Bex contains `vrac` or `vratiti` -> `returned`
- Bex contains `preuzet` -> `in_transit`
- Bex contains `evident` or `kreirano` -> `ready_to_ship`

`listShipments` fields stored when available:

- `stateName`
- `shipmentState`
- `totalPrice`
- `payToSender`
- `pickUpDate`
- `deliveryDate`
- `lastUpdate`
- `complaint`

## Pages And Components

### Layout

- `pages/_app.js` wraps app in `SessionProvider`.
- `components/Layout.js` handles Google sign-in and local dev login.
- `components/Nav.js` links:
  - Dashboard `/`
  - Products `/products`
  - Categories `/categories`
  - Orders `/orders`
  - Reviews `/reviews`
  - Accounts `/accounts`

### Dashboard

File: `pages/index.js`

- Uses `/api/orders?stats=true`.
- Shows daily, weekly, monthly order/revenue stats.
- Includes `components/HistoryStats.js`.

### Products

Files:

- `pages/products.js`
- `pages/products/new.js`
- `pages/products/edit/[...id].js`
- `pages/products/delete/[...id].js`
- `components/ProductForm.js`

Capabilities:

- List products.
- Create/edit/delete.
- Upload images to S3.
- Reorder images with `react-sortablejs`.
- Fill category-derived properties, including parent properties.
- Toggle exclusive product behavior.

### Categories

File: `pages/categories.js`

- Create/edit/delete categories.
- Supports parent categories and arbitrary properties.
- Uses SweetAlert for delete confirmation.

### Orders

Files:

- `pages/orders.js`
- `components/OrderDetailsModal.js`
- `styles/orders.module.css`

Capabilities:

- SSR admin-only orders page.
- Client pagination via `/api/orders`.
- Bex filters:
  - `Sve`
  - `Nije kreirano`
  - `Aktivne`
  - `Evidentirano`
  - `Isporuceno`
  - `Problem`
  - `Stornirano`
- Bex filters except `Sve` are scoped to new Bex orders.
- Bex badge column replaces old generic order status column.
- Manual button `Osvezi Bex statuse`.
- Auto refresh visible active shipments if status older than 30 minutes.
- Checkbox selection for batch Bex create.
- `Kreiraj Bex (N)` batch creates selected orders.
- Bad addresses do not stop batch; they are skipped with concrete reason.

### Order Details Modal

File: `components/OrderDetailsModal.js`

Shows:

- customer details
- products
- local order status label
- Bex panel
- Bex address status
- Bex shipment details if available
- technical debug only when `bex.lastError` exists

Actions:

- `Stampaj za pakovanje`
- `Kreiraj Bex posiljku`
- `Ispravi adresu`
- `Bex preview` only when there is Bex error/debug use
- `Kopiraj Bex email` only when there is Bex error/debug use
- `Proveri Bex status`
- `Stampaj adresnicu`
- `Storniraj Bex posiljku`
- `Zatvori`
- `Izbrisi`

Production note:

- `Stampaj za pakovanje` i `Stampaj adresnicu` su namerno `<a target="_blank">` linkovi, ne `window.open()` dugmad.
- Razlog: na produkciji je `window.open()` klik izgledao kao da ne radi nista u browseru.
- Linkovi direktno otvaraju:
  - `/orders/{orderId}/packing-slip`
  - `/api/orders/{orderId}/bex?action=label`

### Packing Slip

File: `pages/orders/[id]/packing-slip.js`

Admin-only print page.

Opened from modal via `Stampaj za pakovanje`.

Important:

- Packing slip ruta je admin-only SSR stranica.
- Ako korisnik nije prijavljen kao admin, ruta redirektuje na `/`.
- U produkciji link otvara novu karticu.

Shows A4 packing document:

- Promaja Fishing header
- order short id
- date
- local status
- Bex broj if exists
- customer details
- products, quantities, prices, totals
- goods total
- Bex delivery fee
- COD collection amount
- signature/check fields:
  - `Proverio`
  - `Spakovao`

CSS:

- `styles/globals.css`, `.packing-*`
- Print media hides action buttons and formats A4.

## Coupling With The Shop Project

The connected shop probably depends on:

- `GET /api/products`
- `GET /api/products?id=...`
- `GET /api/products?category=slug`
- `POST /api/products` with `{ ids: [...] }`
- `GET /api/categories`
- `POST /api/orders`
- `GET /api/reviews?productId=...`
- `POST /api/reviews`
- `POST /api/customAuth/register`
- `POST /api/customAuth/login`
- `POST /api/customAuth/validate`
- maybe `POST /api/customAuth/changePassword`, but see JWT issue.

Important:

- Bex admin changes should not alter public checkout contract unless explicitly requested.
- Product stock decrement happens in `POST /api/orders`; be careful when editing.
- User explicitly warned that previous product add/update/stock flows were broken before. Avoid broad refactors in product/order creation unless required.

## Current Bex API Coverage

Implemented:

- `postShipments`
- `DeleteShipments`
- `shipmentHistory`
- `getLabelWithProperties`
- `listShipments`
- `Settlements`
- `Streets`

Not implemented / future candidates:

- `ListParcelShop`
  - for parcel shop / paketomat flow.
  - bigger feature because it affects checkout and admin.
- Pickup time/date UI
  - payload has date/time fields, but admin UI does not expose scheduling.
- Mass label printing
  - logical next step after bulk create.
  - should open/download labels for selected orders with Bex numbers.
- Bex health check page
  - token/clientId/status/label/address endpoint check without creating shipment.
- Internal packing note
  - could appear on packing slip and optionally Bex comment.

## Known Risks And Cleanup Candidates

- Production incident history:
  - `The request header "X-Auth-Token" must contain an auth token.`
    - Uzrok: `BEX_AUTH_TOKEN` nije bio dodat u Vercel Production Environment Variables ili deployment nije redeployovan posle dodavanja.
    - Fix: dodati Bex env vrednosti u Vercel Production i uraditi redeploy.
  - Print dugmad nisu otvarala packing slip/adresnicu.
    - Uzrok: `window.open()` nije pouzdano radio u produkcionom browser flow-u.
    - Fix commit: `09208bb Fix production print links`; akcije su prebacene na prave `<a target="_blank">` linkove.
  - Bulk create vise porudzbina je vratio `FUNCTION_INVOCATION_TIMEOUT`.
    - Uzrok: Vercel serverless funkcija je istekla dok je batch radio vise Bex address/create poziva.
    - Fix commit: `ae4b40b Avoid Bex bulk timeout`; dodat address cache i `maxDuration: 60`.
    - Ako se ponovi, implementirati frontend chunking za bulk create.

- Serbian mojibake/encoding remains in some older strings/logs. Newer Bex UI strings are mostly ASCII Serbian.
- Duplicate Bex filter helper exists in `pages/api/orders.js` and `pages/orders.js`; acceptable for now, but can be extracted later.
- `pages/api/orders/bex-create-bulk.js` and status routes return full `updatedOrders`; be mindful not to include secrets. Bex token is never included.
- `lastPayload` and Bex responses are stored in DB for debug; sender account is masked only in preview email/debug, not necessarily DB.
- Public write endpoints have no rate limiting:
  - `POST /api/orders`
  - `POST /api/reviews`
- Category slug is not regenerated on edit.
- Products GET returns all products without pagination.
- Product upload filenames use `Date.now()`, possible collision in same ms with same extension.
- Custom auth `changePassword` likely broken due missing JWT `id`.
- Hardcoded admin emails should eventually move to env/config.
- CORS is inconsistent across routes.
- `pages/api/_middleware.js` is deleted/ineffective; modern Next middleware should be root-level `middleware.js` if needed.

## Practical Handoff Instruction

When opening Codex in the other VS Code window, say:

```text
Procitaj PROJECT_CONTEXT.md iz ecommerce-admin-bak projekta. Ovo je admin/API backend povezan sa shop projektom. Nemoj mesati fajlove iz admin i front projekta; koristi ovaj kontekst kao API ugovor i handoff.
```

If this file is not available in the other project folder, copy only relevant API sections or point Codex to this repository path if it has filesystem access.
