# Streak on your iPhone's Home Screen

See today's habits and streaks on the Home Screen and tick them there, without opening an app. A smaller version for the Lock Screen shows how many are done.

![Four of the app's layouts, with the matching medium widgets below](images/iphone-widget.png)

The widget runs in **[Scriptable](https://scriptable.app)**, a free app by Simon B. Støvring. Thank you, Simon, for making it possible to build widgets like this one. Streak is not affiliated with Scriptable.

## What you need

- An iPhone with iOS 17 or later.
- [Scriptable from the App Store](https://apps.apple.com/app/id1405459188), in its newest version. Buttons in widgets need 1.8.1 or later.
- A Streak account with your habits in it. If you use Streak without login, sign in at [habit.datmai.net](https://habit.datmai.net) first.

## Set it up

**1. Add the script**

1. On your iPhone, open [streak-widget.js](../src/scriptable/streak-widget.js) and copy the whole file. On GitHub, use the copy button above the code.
2. Open Scriptable, tap **+**, and paste.
3. Tap the title at the top, name it `Streak`, and close it.

**2. Sign in**

1. Tap the `Streak` script in Scriptable to run it.
2. Enter your Streak email and password.

Your password is sent once, to Streak's own server, and is not saved. The sign-in is kept in the iPhone's Keychain.

**3. Add the widget to the Home Screen**

1. Touch and hold an empty spot on the Home Screen, then add a **Scriptable** widget. Medium is a good size to start with.
2. Touch and hold the new widget and choose **Edit Widget**.
3. Set **Script** to `Streak`.
4. Set **When Interacting** to **Run Script**. Without this, a tap opens Scriptable instead of ticking.

The widget can be blank for a moment when it is new.

## Use it

- **Tap a habit** to tick it. Tap again to untick.
- **Habits with an amount** are set to the goal, or to 1 if there is no goal. Unticking brings back the amount from before. An amount you typed in the app can't be removed from the widget.
- **A flame in the circle** means a fire covers today. Tapping it does nothing.
- **A short bar** among the past days means the habit was paused that day.
- **Paused habits are not shown.** When every habit is paused, the widget says "All paused". Resume them in the app.
- **"+2 more"** means not every habit fits. Unfinished habits come first.
- **A small crossed-out cloud** means a tick is saved on the phone and still has to be sent. You can keep ticking offline.

To type an exact amount, spend a fire, pause a habit, or change your habits, open the app.

## Choose a look

In **Edit Widget**, type a layout, a theme, or both in **Parameter**. For example: `tile-grid matcha`. Leave it empty for `sun-list dawn`.

| Layouts | |
|---|---|
| `sun-list` | The rising sun, with a list |
| `fire-list` | The flame and what is left to do |
| `tile-grid` | One tile per habit |
| `focus` | One habit at a time. A tick moves on to the next |
| `heat-rows` | A row of past days for each habit |

Themes: `dawn`, `high-contrast`, `sunrise`, `neon`, `matcha`, `aurora`, `bubblegum`, `ink`, `tinder`.

Every widget has its own Parameter, so you can mix them. The app keeps its look per device, so changing it there doesn't change the widget. To see a layout first, run the script in Scriptable and choose **Preview**.

## Add it to the Lock Screen

Touch and hold the Lock Screen, choose **Customize**, and add a Scriptable widget: round, wide, or the line above the clock. Tap it to set **Script** to `Streak`. It shows your progress; ticking works on the Home Screen only.

The wide widget lists the habits that are left, and **anyone who sees your locked phone can read them**. To show only a count, open the script in Scriptable and change this line near the top to `false`:

```js
const NAMES_ON_LOCK_SCREEN = true
```

## If something is wrong

| What you see | What to do |
|---|---|
| A tap opens Scriptable | Edit Widget, then set **When Interacting** to **Run Script**. |
| "Sign in" or "Sign in again" | Open Scriptable, run `Streak`, and sign in. Unsent ticks are kept if you use the same account. |
| A tick from another device is missing | iOS decides when widgets refresh. Wait, or run the script in Scriptable and choose **Sync now**. |
| "Not synced" | There was no sync for three days. Run the script in Scriptable to see why. |
| "One moment" | The phone was locked while the widget refreshed. It comes back by itself. |
| A paused habit is shown as unfinished, or its streak is 0 | The script is from before pausing existed. Your streak is safe in the app. [Update the script](#update-it). |
| The widget stays blank or shows an error | Check that **Script** is set and Scriptable is up to date, then remove the widget and add it again. |

## Update it

New versions don't arrive by themselves. Open the script in Scriptable, select everything, and paste the new [streak-widget.js](../src/scriptable/streak-widget.js) over it. You stay signed in, and your widgets keep their settings. If you changed `DEFAULT_LOOK` or `NAMES_ON_LOCK_SCREEN`, change it again.

## Remove it

Run the script in Scriptable and choose **Sign out**. That sends unsent ticks, ends the sign-in, and deletes the habits stored by the widget. Then delete the widgets and the script. Your habits stay in your account.

## Credits

- [Scriptable](https://scriptable.app) by Simon B. Støvring runs the widget.
- The headlines and numbers use [Instrument Serif](https://github.com/Instrument/instrument-serif), Copyright 2022 The Instrument Serif Project Authors, under the [SIL Open Font License 1.1](https://openfontlicense.org).
