# BorrowDesk one-phone presentation

## Prepare the server

1. Start XAMPP MySQL on the laptop. The phone uses the Express API and MariaDB on the laptop, so confirm the professor permits a laptop as server even though all app interactions happen on the phone.
2. On an existing database apply `backend/accountability.sql` after the earlier migrations. The working laptop database already has these migrations. For a new database use `schema.sql`, `auth-schema.sql`, `group-management.sql`, `mobile-overhaul.sql`, then `accountability.sql`.
3. From the project directory run `npm.cmd --prefix backend run start:lan`. If already running, leave that process open. The browser at [127.0.0.1:3000](http://127.0.0.1:3000/login) is available for troubleshooting. The presentation uses the phone.
4. Connect the phone over USB and run `adb reverse tcp:3000 tcp:3000`. On the phone, open **Advanced Connection Settings**, enter **http://127.0.0.1:3000**, and return to sign-in. Advanced settings remembers the successful address. Wi-Fi requires a trusted HTTPS hostname, local DNS, and firewall access. USB is the rehearsal path.
5. In VS Code, open **.tmp/one-phone-demo.json** to find the private owner and borrower logins. Both are separate QA accounts. Keep this file out of GitHub. The owner already has **ITWS07 Phone Demo** and a USB-C charger. The borrower starts outside that demo group.

## Phone walkthrough

1. Sign in as the owner. Open **Groups** and select **ITWS07 Phone Demo**, or create a separate group to demonstrate creation. In **Group settings**, generate an invitation and copy it. Share opens the phone share sheet if you want to show that feature.
2. In the group, use **Add equipment** to create a spare item. Take or pick its photograph, enter a category and condition, and add a maximum borrowing period and pickup instructions. Open it from inventory to read it, edit the description, and remove the spare item through **Equipment options**. Only its owner can edit it. Leaders have separate moderation controls.
3. Open the demo charger from **Groups**, **Browse all equipment**, or **My Items**. Take an equipment photo to demonstrate the camera.
4. From **Profile**, choose **Sign out** and sign in as the borrower. Join the group using the copied code. Find the charger from inventory using search or the **Available only** filter. Enter a purpose and a valid pickup and return time, then submit the request. The maximum duration for the demo charger is 48 hours.
5. Switch to the owner. Open the notification bell or **Activity, then Alerts**, tap the new request, then approve it. Review the borrower, dates, pickup instructions and timeline in **Loan details**. Add a pickup condition and photo if desired, then **Confirm handover**.
6. Show the return deadline. The owner can see the borrower�s shared phone number under **Contact and reminders** while the loan is overdue. **Send return reminder** sends a BorrowDesk notification.
7. To demonstrate an extension, switch to the borrower, open the active loan, then use **Schedule changes, then Request extension**. Switch back to the owner to accept or decline. The original deadline remains until acceptance. The same section supports early return requests and alternative pickup dates.
8. Switch to the borrower and tap **Request return** on the loan. As the owner, inspect the item, choose a condition, and attach a photo or record and preview audio. Then tap **Confirm return**. Select **Mark item unavailable after return** for repairs. Use **Activity, then Transaction history** to review the completed loan.
9. In Activity, **Export borrowing records** writes the CSV to Android Documents. Verify the returned item is available or marked for maintenance in Inventory. For group deletion, use a disposable practice group with no open loans or incidents.
10. To demonstrate fingerprints, sign in with a password, enable fingerprint in Profile, and approve Android's prompt. Sign out and choose the enrolled account to sign back in. Passwords stay out of the saved enrollment. To demonstrate the accelerometer, enable **Shake to refresh** in Profile, open My Items, and shake gently. Android touch-feedback settings affect vibration.
11. For local reminders, enable **Device deadline reminders** in Account Settings and grant notification permission. Active borrower loans can schedule future alerts at 24 hours, one hour and the agreed deadline. Completed returns, schedule changes and signing out clear or refresh scheduled reminders. The notification center shows server events when BorrowDesk synchronizes. Closed-app remote push is outside this setup.

## Build and install

```powershell
npm.cmd run build
npx.cmd cap sync android
Push-Location android
.\gradlew.bat :app:assembleDebug --offline --no-daemon --console=plain --quiet
Pop-Location
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Use JDK 21 and Android SDK API 36. Omit `--offline` if Gradle dependencies have not been cached. The APK is **android/app/build/outputs/apk/debug/app-debug.apk**. REST actions and server notifications need the API connection. The device's scheduled notices and saved files use Android.

## Demonstrate an overdue loan and check-in

1. Use the demo accounts to borrow an item with a short, realistic return window. Confirm the physical handover while the deadline is still in the future. Wait for the agreed time on the ordinary phone clock.
2. Sign in as the owner. Open **My Items** and select the overdue loan from **Needs attention**. Tap **Request item update**. For a nudge without requesting evidence, open **Contact and reminders** and choose **Send return reminder**.
3. Sign out and use the borrower account. Open the notification bell, tap the request, then **Respond to check-in**. Select the current condition. Explain any damage, loss or need for more time. Take a photo and optionally record, play, replace or discard audio, then send the update.
4. Sign in as the owner. Review **Check-in history**, the latest reported condition and the loan timeline. The deadline stays in effect until you approve an extension. Confirm physical receipt through the normal return flow. Inspect pickup and return evidence, and mark the item unavailable if it needs repair.
5. For an overdue loan, open **Contact and reminders** to view the borrower�s phone number if they opted in.
For the prepared scenario, sign in as the demo owner and open **My Items**, then select **Presentation adapter** under **Needs attention**. Both demo accounts already belong to **ITWS07 Overdue Demo**.
