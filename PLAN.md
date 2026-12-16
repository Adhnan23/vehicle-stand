# CallHire, the digital vehicle stand: Version 1 Plan

Status: approved by owner. Build steps 1-4 are done (Sinhala and Tamil still need a fluent check), and the site is online with its first drivers. Fee details (section 12) to be confirmed later.

## 1. Goal

Passengers in one town scan a QR code, see which drivers are available, and call one directly.
Drivers pay a registration fee and a flat monthly fee. There is no commission.

Version 1 succeeds if drivers keep paying after their included period, and passengers who call usually reach a driver who is really free.

**Not in version 1:** maps, GPS, in-app booking, fares, ratings, online payment, passenger accounts, Play Store app, multiple towns.

## 2. Fees

| Item | Amount |
|---|---|
| Registration, early bird | 2,500 LKR |
| Registration, normal | 5,000 LKR |
| Monthly fee | 500 LKR |

- Proposed early bird limit: **the first 50 drivers**. Announce the limit and keep to it, so the offer is genuine.
- Proposed: registration **includes the first 2 months**. Drivers can see results before paying the first 500 LKR.
- Both fees are settings in the admin panel. Each payment saves the amount actually paid.

## 3. Passenger page (public, no login)

- Language choice on first visit: සිංහල / தமிழ் / English. The phone remembers it, and a switch stays at the top.
- Picture filters: All, Three-wheeler, Bike, Car, Van, Lorry.
- Each card: driver name, vehicle type, model, colour, vehicle number, waiting time, large **Call** button.
- Longest waiting is first. The list refreshes every 30 seconds while open.
- Empty list: "No vehicles available now. Please try again soon."
- Customers and drivers without the app are asked to install it, at most once a day.
- Footer: the service only connects people; agree the fare with the driver before travelling. Includes the complaint number.
- NIC numbers are never sent to this page.

## 4. Driver page

- **Register:** name, NIC, phone, vehicle type, number, model, colour, and consent to show details publicly.
- A new registration is **pending**. The driver can log in and see "Waiting for approval", but cannot go available or appear to passengers until the owner approves.

- Drivers open `/register` or `/driver` themselves. The QR code opens the customer page, which has one small driver login link at the bottom. Registration is inside the login page.
- Login: after approval the office sends a login link on WhatsApp. It works once, for 24 hours. The same message has a 6-digit code for installed iPhone apps; 5 wrong tries stop it.
- Opening the site takes a logged-in driver straight to this page. The CallHire name at the top opens the customer list.
- Drivers stay logged in (up to a year). A new link logs the old phone out. Logging out turns the driver off.
- One large button:
  - **Green:** AVAILABLE, with waiting time and countdown
  - **Grey:** NOT AVAILABLE
  - **Orange:** STILL AVAILABLE? (grace period)
- Colour is always paired with words and an icon.
- Also shows: paid-until date, calls this month, language switch.
- Unpaid or blocked: the button is replaced by the reason and the office phone number.

### Availability rules

| Event | Result |
|---|---|
| Turns on | Waiting time starts; 30-minute timer starts |
| Taps "Still available" at any point before 40 min | Timer restarts; waiting time and place are kept |
| 30 min | Push notification; driver remains listed |
| 40 min without a tap | Removed from list; place is lost |
| Turns off, for example after getting a hire | Removed immediately; place is lost |
| Turns on again | Joins the back of the queue |

The server compares times whenever it loads the list. Drivers therefore expire correctly even if a notification is late or never arrives.
The 30 and 10 minute values are defaults; the owner can change both for each vehicle type in the admin panel (section 5).

## 5. Admin panel

- **Summary:** total drivers, available now, due soon, unpaid, money collected this month, call button taps today and this month (also on each driver's page)
- **Drivers:** search by name, phone or vehicle number; filter by status
- **New tab:** registrations wait here. Check details, then Approve or Reject. Reject deletes the registration, including the NIC, so the driver can try again. Approval comes after the in-person document check and fee.
- Staff can register a driver by filling in `/register` with them; there is no separate admin form.
- **Driver page:** edit details, payment history, Mark as paid, Block, Unblock
- **Practice driver page** (in Settings): the real driver page with a made-up driver, for showing and teaching. Saves nothing.
- **Settings:** fees, timers, office number, customer phone on the poster

### Timer settings

Settings, then **Timers for each vehicle**. Every vehicle type has its own two values.

| Setting | Default | Allowed |
|---|---|---|
| Ask "Still available?" after | 30 min | 10-180 min |
| Grace period | 10 min | 5-30 min |

Changes need no code update and apply immediately to everyone, including drivers already available.
The driver page and notifications always show the current values. Tell drivers before changing them, and update the printed training sheet.

### Payment and blocking

- Enter the amount and the app suggests how many months it covers. The months (1 to 24) can be changed by hand for a special price, such as 3 months for 1,000.
- Saving a payment adds those months to the paid-until date. If that date has already passed, the month starts today.
- Drivers get a reminder 3 days before the date.
- After the date there are 3 grace days (a setting): still listed, with a warning. Then they are hidden automatically until marked paid.
- Paying late does not earn free days: the new month starts from the old date, or from the start of the grace days if that is later.
- A manual block needs a reason and is separate. Payment does **not** remove it.
- Wrong payments are cancelled with a note, never deleted.
- Everyone shares one admin PIN, so the history shows what was done and when, not who did it.

## 6. Languages

- Passenger page, driver page, notifications and training sheet: Sinhala, Tamil, English.
- Admin panel: English only in version 1.
- Vehicle types are a fixed list. Model and colour are typed, with suggestions, and appear as entered.
- A fluent Sinhala speaker and a fluent Tamil speaker must approve all text before launch.

## 7. Technology

| Part | Choice | Reason |
|---|---|---|
| App and hosting | Cloudflare Workers with Hono, TypeScript | One app for everything; HTTPS included; no server to maintain |
| Database | Cloudflare D1 | Simple relational data, small size |
| Pages | Server-rendered HTML with a little JavaScript | Fast on cheap phones and weak data |
| Notifications | Web Push, checked by a job every minute | Works with the PWA; no extra SMS |
| Driver login | WhatsApp link sent by the office | Free, one tap, no gateway phone. The earlier SMS version is saved in `archive/sms-login.tar.gz` |
| Admin login | PIN in the server's secrets | At least 6 digits, 8 or more recommended; 10 wrong tries lock it for 15 minutes; installable as its own app |

Confirm current Cloudflare plan limits and prices before launch.

## 8. Database

- **drivers:** id, status (pending/approved), name, nic, phone (unique), phone_verified_at, vehicle_type, vehicle_number (unique), model, colour, language, paid_until, blocked_reason, waiting_since, last_confirmed_at, prompted_at, created_at
- **payments:** id, driver_id, kind (registration/monthly), amount, months, reference, paid_at, recorded_by, cancelled_note
- **admin_log:** id, driver_id, action, reason, staff, at
- **sessions:** token_hash, driver_id, expires_at
- **login_links:** driver_id, token_hash, code_hash, attempts, expires_at
- **admin_sessions, admin_attempts:** admin logins and wrong-PIN limit
- **push_subscriptions:** endpoint, driver_id, keys
- **call_taps:** driver_id, at
- **settings:** key, value

A driver is listed only when all are true: approved, not blocked, paid up, and last confirmed within their vehicle type's timer plus grace period (40 minutes by default).
Call taps count button presses, not completed calls. No passenger details are stored.

### One permanent QR code

- The sticker shows one fixed address, `https://go.karots.lk/v`. That address only redirects to the current website.
- If the website's domain changes, change `SITE` in the app and deploy. Every sticker keeps working.
- **The address on the sticker must be kept forever.** If that domain expires, all stickers stop working. Use a domain we own, never a free QR or link-shortening service.
- Use a temporary (302) redirect, not a permanent (301) one, because phones remember 301.
- The app itself answers on this address and redirects. Print stickers only after testing it.

## 9. Safety and privacy

- Check NIC, driving licence, revenue licence and insurance in person before adding a driver.
- Get signed consent to store the NIC and show the name, phone and vehicle publicly.
- Delete NIC details when a driver leaves, unless the law requires keeping them.
- Before launch, get local advice on passenger transport rules, especially motorbikes and private cars, and on personal data law.
- Back up the database and test one restore before launch.

## 10. Build order

1. **Core:** database, registration and approval, driver login, big button, passenger list
2. **Money:** payments, automatic expiry, blocking, admin summary
3. **Phone features:** installable PWA, push notifications, QR poster
4. **Languages:** all three, reviewed by fluent speakers
5. **Pilot:** 5 drivers at one stand, fix problems, then open early bird registration

### Must pass before the pilot

- Driver is listed at 39 minutes and gone at 40
- Changing either timer in the admin panel changes when drivers expire
- Renewing keeps queue position; turning off and on loses it
- Pending and rejected drivers can never go available or be listed
- Unpaid drivers disappear, and payment restores them
- Payment does not restore a manually blocked driver
- A wrong, old or reused login link or code never logs anyone in
- NIC never appears in any public response
- Notifications work on a real low-cost Android phone and an iPhone with the app installed
- An older driver can use the button after one demonstration

## 11. Later: nearby drivers

Only after the pilot works well.

- Driver's phone sends its location when they turn on and when they tap "Still available". A PWA cannot track location reliably while closed, so this is the last known position.
- Passenger may share location to see only drivers within a set range, for example 5 km. If they refuse, show the normal full list.
- Range is an admin setting. Order within range stays longest waiting first.
- Passengers see approximate distance, never the driver's exact position. Passenger location is not stored.

## 12. Decisions for the owner

1. Early bird limit: 50 drivers?
2. Does registration include the first 2 months?
3. App name, and later its own domain? Trial address is `drive.karots.lk`; sticker address is fixed as `go.karots.lk/v`.
4. Which town and which stand first?
5. Who approves the Sinhala and Tamil text?
