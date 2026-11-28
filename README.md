# BorrowDesk/Concepcion_John_Julius

BorrowDesk is a private equipment-sharing app for groups. The Ionic Angular app runs in a browser and on Android. Its Express API uses MariaDB to store accounts, equipment, and loan history.

## Run the presentation

1. Start MySQL in XAMPP. In PowerShell at the project root, run `npm.cmd --prefix backend run start:lan`.
2. Open [the local health check](http://127.0.0.1:3000/api/health) and confirm it reports that the database is connected. The [browser sign-in](http://127.0.0.1:3000/login) is available as a fallback.
3. If using the temporary Cloudflare tunnel, open a second PowerShell window at the project root and run:

   ```powershell
   .\.tmp\cloudflared.exe tunnel --url http://127.0.0.1:3000
   ```

   Keep both windows open. On the Android sign-in screen, tap **Advanced Connection Settings**, paste the current HTTPS URL from the tunnel window into **API server address**, and tap **Sign in** after entering your credentials. Enter the base URL without `/api`.
4. Use two accounts you created, one as the equipment owner and one as the borrower. The old QA logins in the [presentation walkthrough](PRESENTATION.md) were retired. Keep passwords in a private local file.

The test audio was attached to a test loan check-in. Its attachment was cleared from the app. Automated test logins were retired, and accounts you created were kept.
