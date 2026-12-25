# Design: Daily reminder

**Status:** Approved (2026-12-25)  
**Scope:** One notification a day, at a time the person chooses, when habits are still unfinished. Also the count on the app icon. Covers the Reminders API module, the scheduler, the service worker and a Settings section. No email, `/quick`, native app or widget change.
**Plan:** `docs/superpowers/plans/2026-12-25-daily-reminder.md`  
**Related:** ADR-0004, ADR-0008, ADR-0011, ADR-0013; `docs/PRD.md` reminders section; `docs/SCHEMA.md` §2.1, §2.5; sync spec `docs/superpowers/specs/2026-12-22-habit-sync-design.md`

## Goal

Someone who forgets a habit hears about it while there is still time to do it, even with Streak closed. Someone who has finished hears nothing.

**Not goals:** a time per habit, repeats or snooze, ticking from the notification, streak-at-risk wording, reminders without an account.

**It fails if** it nags people who have finished, arrives after the day is over, or says it is on when nothing can arrive.

## Decisions

| # | Question | Recommendation | Main alternative and its cost |
|---|---|---|---|
| 1 | When does it fire? | **When any habit is unfinished** at the chosen time. A habit covered by a fire counts as finished. | Only when nothing at all was logged that day, as ADR-0004 says. Quieter, but ticking one habit of four silences it for the other three. |
| 2 | One time, or several? | **One time for the account**, and an on/off switch on each device. | A time per habit. More useful for morning habits, but several notifications a day and a setting on every habit. |
| 3 | What does it say? | **The habit names**: "2 habits left today", then "Read and Stretch". | Only the number. Better if someone else can see the lock screen. |
| 4 | What time is filled in at first? | **20:00**, changeable to any minute. | 18:00, when the app starts to show habits as at risk. |
| 5 | When does the icon show a number? | **From the reminder time until the day ends.** | All day, as the PRD says. Ticks made in the iPhone widget cannot update the icon, so a number set in the morning would often be wrong all day. |
| 6 | Where is it offered? | **Only in Settings.** | Also a card on Home after a few days. Easy to add later. |

Dat approved all six recommendations on 2026-12-25. Decisions 1 and 5 differ from ADR-0004, ADR-0011 or the PRD. The last task of the plan updates those documents.

## Approaches considered

1. **The API sends Web Push (chosen).** It is what ADR-0004 decided, works with the app closed, and the server already has the entries, including those ticked in the widget.
2. **The app schedules a local notification.** No server work, but browsers cannot do this reliably once the app is closed.
3. **The Scriptable widget schedules it.** Would work offline on iPhone, but only for people who installed Scriptable, and every change needs the script pasted again.
4. **Email.** Works everywhere, but needs a mail provider and is easy to miss in the evening.

## What the person sees

A new Settings section, between "Your data" and the account:

```
Daily reminder                        [ on ]
Remind me at                         [20:00]
You get one notification if habits are still
unfinished. The time applies to all your devices.
```

| State | What the section shows |
|---|---|
| Not signed in | "Sign in to get reminders." and a Sign in button |
| iPhone or iPad, in a browser tab | "To get reminders, add Streak to your Home Screen: tap Share, then Add to Home Screen. Open it from there and sign in again." |
| Browser without push | "This browser can't show reminders." |
| Notifications blocked | "Notifications are blocked for Streak. Allow them in your device's settings, then come back." |
| Off | The switch, off |
| On | The switch and the time |
| Was on, but the browser dropped it | "Reminders stopped on this device." and a Turn on again button |
| Server has no push keys, or offline and never loaded | "Reminders aren't available right now." |

Turning the switch on asks for permission, directly from the tap, as browsers require. The app never asks at any other moment.

**Right after turning on**, the server sends "Reminders are on" to that device. This proves the whole path works, which matters because a push service can accept a message that never shows. The section says "You should see a notification now.", or that it could not be sent.

**The reminder** opens Streak, or brings it to the front, when tapped. With one habit left the title is "1 habit left today". With more than three, the text is "Read, Stretch, Walk and 2 more". Names are in the app's order.

**The icon number** needs reminders on for that device, because iPhones only show it with notification permission. From the reminder time the app keeps it at the number of unfinished habits, and removes it at zero. Before that time, opening the app clears it.

## Server

### Data

One additive migration, `DailyReminders`:

- **`ReminderSettings`**: `UserId` (key, cascades from the user), `Time`, `LastHandledDate` (nullable).
- **`PushSubscriptions`**: `Id`, `UserId` (cascades), `Endpoint` (up to 2048, unique), `P256dh`, `Auth`, `CreatedAt`, `LastSeenAt`.

This changes SCHEMA in three ways:

- The settings get their own table, not columns on `AspNetUsers`. Identity's user updates write every column, so a sign-in could undo a reminder already marked as handled and send it twice.
- `RemindersEnabled` goes away. Reminders are on where a device has a subscription.
- `DeviceLabel` goes away, because nothing shows it.

The time zone stays in `AspNetUsers.TimeZoneId`, protected from Identity updates the same way as `SyncVersion`. Today it only changes when the web app uploads a habit change, and the widget never sends one, so a traveller who only uses the widget would keep the old zone. The app will also send it each time it opens on a device with reminders on.

### HTTP surface

All routes need a signed-in user. `POST` routes need `X-Streak-Request: 1`. Only `GET` and `POST` are used, because those are all the API's CORS rules allow.

| Route | Purpose |
|---|---|
| `GET /reminders` | `{ available, publicKey, time }`. `time` is null before the first setup. |
| `POST /reminders` | `{ time: "20:00" }` changes the time. |
| `POST /reminders/device` | `{ endpoint, p256dh, auth, timeZoneId, confirm }` adds or refreshes this device and creates the settings at 20:00 if there are none. `confirm: true` sends "Reminders are on". Returns `{ time, sent }`, where `sent` says whether the confirmation was accepted. |
| `POST /reminders/device/remove` | `{ endpoint }` removes it, only if it belongs to the caller. |

Rules:

- **The endpoint is a web address from the client that the server will call**, and anyone can register an account. So it must be `https` on the default port, on a known push service: `fcm.googleapis.com`, `*.push.apple.com`, `*.push.services.mozilla.com` or `*.notify.windows.com`. Redirects are not followed and requests time out after 10 seconds. Anything else gets `400`.
- An endpoint belongs to one account. Registering it from another account moves it.
- At most 10 devices per account. The one unseen for longest is dropped.
- An unknown time zone gets `400`, because the server could not know when to send.

### Choosing who to remind

A background service checks every 30 seconds. For each account with settings and at least one device, it works out the local date and time, and the account is due when all of these hold:

1. The local time has reached the chosen time, by less than 2 hours.
2. `LastHandledDate` is not the local date.

It then **sets `LastHandledDate` first**, with a conditional update, and only the run that changed the row continues. Next it counts unfinished habits, and sends only if there are any.

- **Restart or crash:** a restart cannot send twice. A crash between the update and the send loses that day's reminder, which is better than two.
- **Server down at 20:00:** it sends when back, until 22:00, and never after midnight.
- **Changing the time:** if the new time is still ahead today, `LastHandledDate` is cleared, so it can fire again today. If it has passed, today counts as handled. Turning on the first device follows the same rule, so nothing arrives at once except the confirmation.
- **Clock changes:** comparing local clock times copes with a skipped or repeated hour, and the date stops a second send.

"Finished today" uses only today's live entry, its habit's type and the goal in effect: a small pure function in the Reminders module. The shared `streak.json` vectors test it against the app's own rule. Porting the whole streak calculation is not needed.

### Sending

- Library: [`Lib.Net.Http.WebPush`](https://www.nuget.org/packages/Lib.Net.Http.WebPush) 3.3.1 (MIT), one of the two that ADR-0004 names. It handles encryption and signing. Its last release was in March 2025, so it sits behind a one-method interface.
- The message expires at local midnight, so a phone that was off does not show yesterday's reminder. It is sent as high urgency and with a topic, so an undelivered older one is replaced.
- `404` or `410` deletes the device. `429`, `5xx` and timeouts are retried twice, after 5 and 30 seconds. Other errors are logged and the device is kept. Logs never contain endpoints, keys or habit names.
- The text is encrypted for the device, so Apple and Google carry it without being able to read it.

### Keys

`Vapid__PublicKey`, `Vapid__PrivateKey` and `Vapid__Subject`, already listed in `.env.example`. If they are missing or malformed, the API starts normally, logs why, and answers `available: false`. A typo in a reminder key must not take sign-in and sync down. The app gets the public key from the API, so the two cannot differ.

### Modules

`Streak.Modules.Reminders` holds the routes, the scheduler, the rules and the sender, and defines `IReminderStore`. Persistence implements it, the same split as sync.

## Client

### Service worker

The app keeps its generated service worker and adds one small script through Workbox `importScripts`. Writing the whole worker by hand (`injectManifest`) would mean owning the offline cache for three event handlers.

- **`push`**: show the notification and set the icon number. It always shows something, because [Safari withdraws permission](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers) from sites that receive a push and show nothing.
- **`notificationclick`**: focus the open app, or open it.
- **`pushsubscriptionchange`**: register the replacement. If the browser gives too little detail, the next app open repairs it.

The message uses the [Declarative Web Push](https://webkit.org/?p=16535) format with `mutable: true`. On iOS 18.4 and later the phone can show it even if the worker fails or was cleaned up. Other browsers treat it as ordinary data that the worker reads.

### Which device is on

The browser's permission and subscription alone cannot say whose reminders they are. The app also stores the account id under `streak.reminders`. On open, when signed in:

| Situation | Action |
|---|---|
| Same account, subscription present | Register again, with the current time zone |
| Same account, subscription gone or made with another server key | Subscribe again without asking. If the browser refuses, show "Reminders stopped on this device" |
| Another account | Unsubscribe and turn off, so nobody gets reminders they did not ask for |

**Turning off** unsubscribes in the browser, then tells the server. If the server cannot be reached the reminder still stops, and the server removes the device when its next send is refused.

**Signing out, or "Remove from this device"**, unsubscribes in the browser too. Signing in again means turning reminders on again. If a session merely expires, reminders continue, because the habits are still on that device.

## Known limits

- **iPhone:** needs iOS 16.4 or later and Streak on the Home Screen, which keeps its own sign-in, separate from Safari.
- **Ticks that have not uploaded:** the server does not know about them, so a phone that was offline can get a reminder for a finished habit. The same goes for widget ticks still waiting to be sent.
- **The icon number can be out of date** after ticking in the widget or on another device, until Streak opens. It can also stay overnight. Browsers do not allow a silent update.
- **Two devices:** each gets the reminder. Finishing on one does not remove it from the other.
- **Android** shows its own notification dot, not a number.
- **Open Apple reports, not confirmed by Apple:** [messages accepted but never shown](https://bugs.webkit.org/show_bug.cgi?id=319865) on one iOS 18.7 setup, and [same-tag notifications stacking](https://bugs.webkit.org/show_bug.cgi?id=319860). The confirmation exposes the first. One reminder a day makes the second harmless.

## Testing

**API:** due and not due around the chosen time, the 2-hour limit and midnight; zones ahead of and behind UTC; both clock changes; two overlapping runs send once; restart; changing the time to earlier and later; finished, partly finished, fire-covered, deleted and goal habits, plus the shared vectors; each endpoint rule; an endpoint moving between accounts; the device limit; `404`, `410`, `429` and timeouts; missing and malformed keys; `401` and the missing header; a sign-in that overlaps a time zone change.

**Web:** every Settings state; permission granted, refused and dismissed; each row of the "which device is on" table; off while offline; sign-out; the icon number before and after the reminder time and at zero; the worker's three handlers with fakes; a real Chromium push event against the built worker.

**By hand:** a real iPhone is the only proof for iPhone. Confirmation arrives; a reminder arrives with the app closed; tapping opens Streak; the number appears and clears; nothing arrives when everything is done.

## Release

1. **API pull request.** The migration only adds. Without keys, reminders are simply unavailable.
2. **Dat creates the key pair and adds the three values** to `/opt/streak/.env`, then restarts the API. The steps go into `docs/vps-deploy-steps.md`. The keys must then stay the same, because changing them makes every device subscribe again.
3. **Web pull request**, once `/reminders` answers `401` in production. Then the iPhone check above.

To undo, revert the web pull request and clear the keys. No reminders are sent without keys.

## Success criteria

- With habits unfinished at the chosen time, each device that is on gets one notification within a minute, app closed.
- With everything finished, nothing arrives.
- No device says "on" when the browser has no permission or subscription.
- Sign-in, sync and guest mode are unchanged.
- `dotnet test`, `npm test` and `npm run check` pass.
