# BorrowDesk contributor instructions

- Inspect the existing code and look for professor-provided PDFs under pdf/ (and notes/ if present) before changing a feature. Use the nine professor-provided PDFs in pdf/ as the primary reference for coding conventions. Explain unfamiliar techniques to the student.
- Follow PROJECT_PLAN.md and update PROGRESS.md with actual test results. Complete and test one phase before advancing. Continue through the implementation phases as authorized by the user.
- Keep changes scoped. Preserve existing functionality and approved designs. Use screenshots as design references for the relevant phase.
- Use Ionic Angular Standalone, TypeScript, separate HTML and SCSS, standard Ionic components and Ionicons. Keep imports and component imports arrays on one line where practical. Prefer straightforward code and free dependencies.
- Use a minimalist dark navy theme, practical lists and forms, clear navigation, readable contrast, and responsive layouts. Include meaningful loading, empty and error states.
- Use Express REST endpoints and mysql2 with MariaDB. Keep DB credentials server-side in environment variables. Use parameterized queries, validation and transactions. Never delete or overwrite an existing database without explicit permission.
- Treat group ownership, membership and equipment ownership as contextual. Enforce permissions on the server. Preserve transaction history and prevent conflicting reservations and unauthorized state transitions.
- Hash passwords, keep raw credentials and fingerprints out of persistent storage, and tie native biometric unlock to a previously verified account with secure token storage and password fallback.
- Use Capacitor and Gradle for Android. Make the API base URL configurable for the laptop LAN address. Verify native functionality on a physical Android phone before claiming it works.

## Class module references

- **RESTful.pdf** (pp. 1-3) covers resource URLs, JSON, HTTP methods and CRUD. Keep the Express API as the boundary between Ionic and MariaDB. BorrowDesk's DELETE endpoints may soft-delete records to preserve loans.
- **Navigation Guards.pdf** (pp. 1-5) shows functional guards and route-level canActivate. In BorrowDesk the guard should check the established session, with authorization enforced separately by Express.
- **Ionic Global Side Menu Procedure.pdf** shows a shared ion-menu linked to the main router outlet by contentId. Use the example if a side menu is selected for the app.
- **Implementing Camera and Media Plugins.pdf**, **Implementing Accelerometer.pdf**, and **Implementing Platform-Specific Features with Permissions and Plugins.pdf** cover media capture, motion listeners and platform permissions. Adapt examples to the deployed Capacitor Android app and test permission, cancellation and hardware behavior on a phone. Remove the motion listener when leaving the supported refresh screen.
- **Part IX. Implementing Local Data Storage with SQLite and Capacitor Storage.pdf** distinguishes key-value preferences from local relational data. BorrowDesk keeps shared data in MariaDB. Use secure native storage for biometric session credentials.
- **Part XIII. Functional Testing Strategies for Mobile Apps.pdf** covers positive, negative and boundary cases. Record preconditions, steps, expected and actual results, and pass/fail.
- **Ionic Project with Integration of Geolocation thru Capacitor.pdf** is a reference for Capacitor permission handling. Geolocation is outside BorrowDesk's requested feature scope.

## Final ITWS07 requirements

- Use additive migrations and retain group, item and loan records. Group leadership grants listing moderation, not ownership of members' equipment or lending decisions.
- Keep destructive actions in settings or overflow with confirmation. Keep authenticated navigation in the mobile bottom bar and desktop sidebar.
- Use a remembered trusted HTTPS hostname for Android Wi-Fi credentials. Local discovery is a hint until the address is trusted. USB reverse forwarding is an explicit local presentation fallback.
- Keep audio drafts local until submission, respect the shake preference and document automated versus physical tests.
- Rebuild and verify the Android APK after frontend changes. Maintain PRESENTATION.md and keep demo passwords in ignored local files.

## One-phone presentation

- Prioritize Android user interactions and use the website as a fallback and test surface. Keep the laptop API and database separate from the phone.
- Use BorrowDesk's own dark navy tokens, with no external UI kits or generated art. Keep demo credentials and media fixtures in ignored local files.
- Preserve authorization boundaries during account switching and verify loan details, reminders, and notification privacy using separate accounts.

## Equipment accountability

- Find equipment through group inventory, search and availability filters. My Items groups owned listings by state and links to loans needing attention.
- Keep borrowing status independent from overdue. Only the equipment owner can confirm a physical return. Persist rate-limited check-ins, evidence, timeline events and deadline notifications.
- Use camera and microphone for evidence. Make accelerometer refresh opt-in and guard unsaved forms.
