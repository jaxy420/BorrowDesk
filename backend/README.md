# BorrowDesk local setup

## MariaDB and Express

1. Start MySQL in XAMPP. For a fresh installation, create an empty borrowdesk database in phpMyAdmin, select it, and import backend/schema.sql, then backend/auth-schema.sql backend/group-management.sql and backend/mobile-overhaul.sql. The second script creates the session table. The database on the development laptop has both scripts applied.
2. From the project directory, install both sets of dependencies and build the web app.

   ```powershell
   npm.cmd ci
   npm.cmd --prefix backend ci
   npm.cmd run build
   ```

3. Copy backend/.env.example to backend/.env if you do not already have one. Set the database credentials there. Start Express and open the generated web app.

   ```powershell
   npm.cmd --prefix backend start
   ```

   Open http://127.0.0.1:3000 on the laptop. For live editing, keep Express running and launch npm.cmd start or ionic serve in a second terminal. Angular forwards /api requests to Express through proxy.conf.json. GET /api/health should show database connected. The API health check probes connectivity independently of the schema.

## Android demo

For a phone on the same trusted local network, stop any previous BorrowDesk server and run npm.cmd --prefix backend run start:lan. It binds to the laptop loopback and its private Wi-Fi or Ethernet address, then advertises BorrowDesk via mDNS. Allow Node inbound on the trusted Windows network for TCP 3000 and UDP 5353 when needed. Keep MariaDB bound locally. Use the trusted HTTPS hostname and a certificate the phone trusts. Configure TLS_HOSTNAME, TLS_CERT_FILE and TLS_KEY_FILE. Confirm the HTTPS origin in Advanced Connection Settings before using Find BorrowDesk server on later visits.

With JDK 21 and Android SDK API 36 configured, run the following commands.

```powershell
npm.cmd run build
npx.cmd cap sync android
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
```

The debug APK is generated at android/app/build/outputs/apk/debug/app-debug.apk. Connect a phone with USB debugging enabled, authorize the computer on the phone, then install with adb install -r android/app/build/outputs/apk/debug/app-debug.apk. If Android rejects USB installation, approve the install on the device or open the copied APK in the phone file manager.

For USB-only testing while Wi-Fi access is being configured, run adb reverse tcp:3000 tcp:3000, start Express on laptop loopback, and enter http://127.0.0.1:3000 on the phone. See PRESENTATION.md for the fallback and Wi-Fi setup.

Create two accounts on the browser and phone. Invite the second account to a group, add an item as its owner, submit a request as the other account, and verify approval, handover, return request, evidence and completion. On the phone, also check denied permissions and biometric cancellation, account switching, camera and QR scanning, microphone playback, shake-to-scan, vibration, and saved CSV, QR and media files. The QR scanner requires Google Play services and may download a scanner module on first use.

## Implementation notes

The API uses salted scrypt password hashes and stores hashes of revocable session tokens in MariaDB. Fingerprint enrollment requires the current password and a successful native prompt. The app saves the enrollment token in Capacitor secure storage and verifies its account with the API after biometric unlock. Native unlock and secure storage still need a physical-device test.

Borrowing state changes run in one database transaction under a group lock. The unique generated active-item key prevents multiple reservations or live loans for one item. Uploaded media is saved under backend/uploads with generated filenames and served through authorized API endpoints.
