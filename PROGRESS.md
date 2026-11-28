# BorrowDesk progress

## Database and API

- Imported backend/schema.sql into the existing borrowdesk database on XAMPP MariaDB 10.11.19. All six InnoDB tables exist. Checked six primary keys, eight foreign keys including composite group relationships, six unique constraints, both CHECK constraints and the generated active-item column against the schema.
- Verified that MariaDB rejects a duplicate membership key, an item owner without membership, reversed borrowing dates, a duplicate active reservation and an empty condition report. Rolled back the database test fixtures.
- Applied backend/auth-schema.sql to add the sessions table. GET /api/health returned HTTP 200 with database connected. Earlier failure-path testing returned HTTP 503 against a nonexistent database.
- HTTP tests passed for registration, login, profile retrieval and edits, profile image round trip, logout, password changes, and revocation of earlier sessions. Verified enrollment tokens resolve to the password-verified account, are limited to unlocking and revocation, survive regular logout and can be revoked.
- HTTP tests passed for group creation and invitation joining, equipment create/read/update/delete, private QR lookup, unauthorized and conflicting approval rejection, approval, handover, return request, completion, and retention of history after soft deletion. Verified photo-only returns, condition-report descriptions and authorized evidence downloads. Also verified group editing, invitation rotation, roster and member removal.
- HTTP smoke tests inserted dedicated example.test accounts and verification records in the local database.

## Ionic and native implementation

- Reviewed the nine course PDFs under pdf/. AGENTS.md records their conventions and their use as the primary class reference.
- Added login and registration, route guards, profile and settings, private group membership and management, inventory and equipment forms, QR lookup, borrowing and condition-report workflows. The homepage keeps the navy layout with live counts and navigation.
- Implemented native biometric enrollment/unlock, camera and QR scanner, shake-to-scan, vibration, microphone recording and playback, media and QR file saving, and borrowing CSV export. A successful web build does not verify native behavior.
- Angular production build, the full lint/format check, both unit tests and the signed-out route Playwright test passed. Chromium on Edge at a mobile viewport passed browser registration, group creation, inventory navigation, equipment creation, live homepage counts and rendered QR display. With a simulated microphone, Edge also recorded, uploaded and played condition audio, completed an audio-only return and downloaded the CSV export.
- Added the Capacitor Android project and synced native dependencies. JDK 21, Android SDK API 36, Build Tools, and ADB are installed in the workspace toolchain. Gradle built android/app/build/outputs/apk/debug/app-debug.apk. apksigner verified its v2 debug signature. Installed the final signed build, including the registration error guidance and disabled bridge logging, over USB.

## Physical Android verification

- Installed and launched BorrowDesk on Android 15 after the first USB installation was denied by the phone. Verified real password login, inventory retrieval, borrowing as the phone account, approval and handover by the laptop browser account, return request from the phone, and return confirmation in the browser. Used USB reverse forwarding.
- Verified the native filesystem by checking the QR PNG and borrowing CSV saved under Documents.
- Passed native fingerprint enrollment and sign-in and confirmed the returned account. Revoked the test enrollment. Disabled Capacitor bridge logging for the deliverable after the debug bridge logged enrollment arguments in the test build.
- Android registered BorrowDesk haptic requests but suppressed the effect because touch feedback is disabled on the phone.

## Registration routing fix

- Added the Angular development proxy for /api requests. Verified HTTP 200 health, HTTP 201 registration and HTTP 200 login through port 4200. A fresh Edge browser also submitted the registration form through that proxy and reached Home. The built frontend and Express are also available together at http://127.0.0.1:3000.

## Remaining verification

- The native QR camera opened and the phone delivered real accelerometer samples. Live QR decoding and shake-triggered opening were not confirmed. The microphone recording workflow passed with simulated browser input and still needs a physical microphone capture. A still-camera capture/upload also needs user interaction.
- Verify direct Wi-Fi access to the Express API. The phone Wi-Fi route is valid, but port 3000 times out. Windows denied adding a narrow inbound rule without administrator rights.
- Angular reports warnings for older Browserslist targets and CommonJS QR generation. Demo transport uses a configurable HTTP LAN endpoint. Use HTTPS and a restricted MariaDB account for deployment.
- See backend/README.md for local setup and the device test checklist.

## Responsive layout, fingerprint status and server discovery

- Restyled sign-in, registration, overview and workspace pages with mobile and desktop layouts. Edge verified sign-in, overview and profile at 320, 393, 768 and 1440 pixels without horizontal overflow.
- Added persistent fingerprint status scoped to the enrolled account and server. Login checks the saved enrollment before prompting Android and explains when it needs the saved address or password setup again. The updated APK passed the physical Android password path and displayed the correct Off state.
- Added start:lan and Android local discovery for the BorrowDesk mDNS service. The laptop resolved the advertised Wi-Fi address and verified its API health. The physical phone reported no service and direct Wi-Fi TCP 3000 still timed out. USB forwarding remained usable.
- Built the updated debug APK with Gradle and verified its signature. Installed and launched it on Android.
- On the updated phone build, verified green Enabled in Settings, green Fingerprint enabled after signing out, native sign-in to the enrolled account, and Off after disabling the test enrollment.

## Final ITWS07 corrections

- Applied backend/group-management.sql as an additive migration. Dedicated Group Settings includes group details, image, invitations, members, moderation, leadership transfer and confirmed soft deletion.
- Two-account REST verification passed for registration, login/logout, profile editing, private group access, equipment CRUD, availability, duplicate request and self-borrow prevention, unauthorized approval, member and group deletion guards, reservation/handover/return, maintenance status, leadership transfer, moderation and retained history.
- Added mobile bottom navigation and desktop sidebar, real overview counts, activity categories, owner-only equipment controls, shake preference and previewable audio drafts.
- Automated Edge tests covered five viewport widths and member visibility. Simulated browser audio passed recording, discard, replacement, submission, playback and CSV download. Both Angular unit tests passed.
- Android accepts a manually confirmed trusted HTTPS origin or explicitly configured USB loopback. Wi-Fi discovery compares the advertised TLS origin against the remembered one and verifies health before use. This laptop has no trusted Wi-Fi certificate/hostname configured; full Wi-Fi onboarding and enrollment migration between USB and HTTPS remain unverified.
- The Figma Community file could not be opened directly. The redesign uses the creator's public preview from the earlier pass as directional reference.
- Prepared ITWS07 Presentation, Calculator and USB-C charger with separate laptop and phone demo accounts. See PRESENTATION.md. Demo credentials are stored only in the ignored .tmp/presentation-accounts.json.
- Built the latest frontend, synced Capacitor, ran the Gradle wrapper and verified the debug signature and bundled frontend. ADB installed and launched the matching APK on the connected Android phone.
- Express HTTPS health also passed on a local test certificate with hostname and certificate validation enabled. This did not exercise the phone Wi-Fi path.
- Full npm lint, TypeScript and formatting checks passed. Stable rendered screens confirmed the sidebar/bottom navigation and management layout.
- The final phone build reached the sign-in screen. Android notification shade blocked interaction with the form during the final device smoke test. Earlier physical fingerprint, USB borrowing and file-export results are recorded above; the latest hardware and Wi-Fi paths still need an interactive pass.
- Fingerprint button follow-up: added local password, inline validation and waiting feedback. Rebuilt, signed, and installed the APK. On Android, verified the empty-password error and that submission invoked native authentication.
- Group UI follow-up: loaded the member roster independently of image failures, added Copy code to generated invitations, and styled native upload controls. Edge confirmed member names, clipboard contents and upload fitting at 360, 393, 768, 1024 and 1440 px. The matching APK was verified, installed and launched.
- User confirmed a fresh start. Cleared users, sessions, groups, memberships, equipment, loans and condition reports in one transaction. Verified zero rows in all seven tables and a healthy API. Previous demo credentials are obsolete.
- Session reset follow-up: protected 401 responses clear the current session and return to login. Android checks on resume and the browser checks on tab visibility. Edge tests verified protected-request and foreground expiry redirects plus preservation on temporary 503. APK rebuilt, verified, installed and launched.
- Equipment form and photo follow-up: added circular center crop for group, profile and equipment photos, private avatars, inline invitation copy feedback, Add Equipment cancel routing, category/condition choices and a 100-word description limit enforced by the API. Browser smoke verified cancel on Home and Groups, avatar fallback, clipboard, choices, word validation and transparent-corner crop. Rebuilt and installed the matching APK.
- Advanced Connection Settings now has Back to sign in or Back to registration. Browser test confirmed it closes the settings without clearing the entered email. Rebuilt, verified, installed and launched the matching Android APK.
- Photo picker follow-up: moved Advanced Back beside the account link, replaced file chooser text with gallery buttons, and added a circular profile camera preview with black surround, capture/replace feedback and stream cleanup. Browser checks passed with a simulated camera stream. Latest Gradle APK was verified, installed and launched. Physical camera capture still needs verification.
- Settings polish: replaced plain checkboxes with Ionic switches, moved the collapsible password form to the end of Account Settings, and changed workspace success messages to dismissing toasts. Browser tests verified switch behavior, password form order and submission, and toast display and dismissal. Latest APK verified, installed and launched.

## 2026-11-25 one-phone overhaul

- Reviewed all nine class modules. Extended the existing MariaDB schema with a compatible migration and preserved the original accounts, equipment and transaction history.
- Added loan details, activity alerts, equipment lending terms, permission-scoped contact actions, schedule changes and incident reporting. Existing account, sensor and equipment workflows remain in the app. Added a one-phone demo group and two separate demo accounts. Setup and walkthrough are in PRESENTATION.md.
- Real MariaDB API smoke passed for group isolation, lending limits, duplicate and unauthorized requests, pending through completed handover and return, consent-scoped contacts, notification reads, reminders, schedule changes, incident handling and logout.
- Angular production build, two unit tests, changed-file ESLint and TypeScript checks passed. Playwright rendered Home and Groups, including management, at 360, 393, 412, 768, 1024 and 1440 px and found no measured navigation overlap or workspace overflow.
- Automatic Wi-Fi discovery and new local reminders need physical verification. Physical camera capture, fingerprint re-entry, microphone, shake, vibration, CSV and system contact/share actions need a fresh device pass for this release. The in-app notification center refreshes on foreground activity; Android-local reminders schedule known deadlines.
- The final APK was built with the Gradle wrapper, signature-checked, compared to the current web bundles, installed and launched on the connected Android 15 phone. Verified both password logins, account switching and logout, private group isolation, Alerts and scanner UI over ADB USB. Android Filesystem and ML Kit decoded the demo QR from app storage.
- Set the MariaDB connection time zone to UTC. A fresh two-account workflow verified request, approval and completion timestamps stay in chronological order. Older development records can still show the previous time offset; the update preserved their stored values.
- The final 393 px browser flow also exercised loan details, alerts, account switching and private group visibility. Confirmed stable rendering after disabling Ionic page transition animations.
- The Android gallery picker opened the prepared QR from Downloads, decoded it, and loaded the actual demo charger from MariaDB. Returned to sign-in after verification.

## 2026-11-25 layout and overdue follow-up

- Simplified sign-in branding and Home, aligned equipment choices, and organized profile actions. Sign out returns to the same sign-in screen used to switch accounts.
- Create Group and Join Group have separate screens. The fresh invitation is shown on the new group and held in memory rather than included in the URL.
- Browser checks passed at 360, 393, 768, 1024 and 1440 px. Verified creation, invitation display and joining using two real accounts. A separate QA loan passed the Overdue filter and Remind borrower flow. The notification appeared for the borrower.
- Rebuilt, signature-checked and installed the current APK. On the Android phone, verified sign-in, navigation through both standalone group screens and sign-out.

## Groups accessibility follow-up

- Removed the duplicated leader photo from the group overview, restored 28 px avatars beside member names, and added a compact group thumbnail.
- Added an availability filter, readable text states, 44 px equipment rows, and keyboard focus on opened equipment details.
- Angular and Gradle built successfully. Browser checks passed at 360, 393 and 1440 px with uploaded photos. The matching APK was signed, installed and tested on the connected Android phone for filtering, opening equipment details and sign-out.

## Equipment accountability release

- Removed QR features and replaced Scan with My Items, equipment-state filters, Needs Attention, and optional shake-to-refresh. Historical item identifiers remain in MariaDB solely to preserve records.
- Applied accountability.sql and restarted Express. MariaDB tests passed for overdue detection, duplicate notification prevention, update requests with photo evidence, role restrictions, extensions, physical return confirmation and unresolved-incident protections.
- The 393 px browser test passed check-in submission with a photo and a simulated microphone stream. The two demo accounts passed the Android check-in flow with an uploaded photo. A physical microphone attempt did not reach the recording state. Physical camera capture, shaking, dialer/SMS and delivery of local deadline reminders were not verified in this release.
- Built and signature-checked the final APK, verified the bundled frontend, and installed and launched it on the connected Android phone.
- Prepared ITWS07 Overdue Demo with the Presentation adapter loan and a real elapsed deadline.
- Contact privacy follow-up: the API exposes the opted-in borrower phone number only to the owner while the loan is overdue and unresolved. The app displays plain text and retains the in-app reminder. API checks passed for approved, on-time, overdue, borrower view, opt-out and completed loans.

## Groups inventory and search follow-up

- Groups, Inventory and My Items share immediate text search, category and availability filters, result feedback and consistent equipment rows. Group inventory has an ownership filter and a link to group-scoped My Items. Owned listings search across names, descriptions, brands, categories and groups.
- Equipment opens in a dedicated detail view with a return action that preserves filters. Group-scoped My Items limits Needs attention to the selected group.
- Browser checks passed with listings owned by two accounts at 360, 393 and 1440 px, including mixed-case search, status and category combined, ownership filtering, group scope, and opening and returning from item details. Angular build and Prettier passed.
- Final Gradle APK verified, installed and launched. The physical Android smoke passed search, combined filters, group-scoped My Items and equipment detail navigation.

## Activity and Add Equipment quality-of-life follow-up

- Made the existing optional brand/model field easier to identify and show consistently on equipment details. Moved lending rules into an optional section and allowed editing owned items regardless of the current group selector.
- Replaced the collapsed pickup filter with Any date, Today, Next 7 days and a custom range. Uses local calendar days, validates reversed dates, shows result counts and keeps filters when returning from a transaction.
- The 360 px Edge workflow verified brand save, local date boundaries, invalid ranges, filter preservation and clearing. ESLint passed.
- Rebuilt, verified and installed the final Gradle APK. Physical Android passed brand save, pickup-date presets, inclusive local dates, reversed-date validation and filter retention/reset.

## Focused equipment view

- Opening equipment from Groups shows the item without the group picker, overview, or roster. Back to equipment restores the group list and filters. Photos and owner-only options are secondary controls.
- The borrowing form opens on request and keeps the submit control disabled until required fields are entered. An existing open loan links to Activity. The server only returns the signed-in borrower's own request.
- Browser checks at 393 px and 1440 px passed for two accounts, including ownership controls, leader settings visibility, form cancellation and existing request navigation. The API denied a leader editing another member's listing.
- The verified APK was installed and launched. Physical Android passed the two-account member/leader equipment view and existing request navigation checks.
- Equipment action layout: aligned Edit, Request and View actions, grouped secondary tools, and matched borrowing form button heights. Edge checks at 393 and 1440 px and physical Android checks passed. Installed the verified APK.

## Presentation phone verification

- On the installed Android build, live equipment-camera capture returned to BorrowDesk and displayed Photo ready to save. Left the captured photo staged on the form.
- Exported borrowing records and verified the new CSV in the phone's Documents directory.
- Observed live Android motion events, biometric availability, granted notification permission, and successful native haptic invocation. A physical shake-to-refresh, fingerprint sign-in, felt vibration, and scheduled notification delivery were not verified in this check.
- Re-ran the MariaDB borrowing lifecycle smoke successfully. Microphone was skipped at the user's direction.
- Added a visible Back to Activity button on transaction details and preserved the originating Activity filter. Edge and physical Android verified return from a loan opened via the Incoming Requests shortcut with the custom pickup date retained. The updated APK was verified and installed.
- Refreshed Home with a short introduction, current group shortcut, keyboard search, direct Overdue link, and clearer section spacing. Tested at 360, 393 and 1440 px in Edge and verified Home shortcuts and keyboard search on the installed Android APK.

## Membership and Activity archive

- Split membership from equipment actions. Members see the effect of leaving and confirm the action. Leaders use Group settings.
- Completed, rejected and cancelled loans can be archived or restored on the current device. The archive is scoped to the signed-in account and configured server address. Shared records and evidence are preserved.
- Edge verified member and leader controls, archive persistence after sign-out, account isolation and restoration. Angular compilation and ESLint passed.
- Final APK verified and installed. The physical Android smoke passed membership controls, archive persistence, account isolation and restore.
- Added leader Transfer and leave. The membership guard and succession run in one database transaction. Two-account API checks passed for pending-loan blockers, successor assignment, former leader removal and retained loan history. The matching APK was built and installed.
- Added leader-only Group health in Group settings. Its counts and the delete guard use the same query. Two-account API testing verified all count buckets, role restrictions, deletion blockers and succession. Edge and physical Android verified the panel and Refresh. Final APK installed.
- Standardized native dropdown arrows with a 12 px inset, text clearance, and keyboard focus. Dropdown layout and selection passed in Edge at 360 and 1440 px and on the installed Android APK.
- Improved Back to Activity with an arrow, outlined button and 44 px tap target. Verified the control and preserved date filters in Edge and on the installed APK.
- Removed the outline from Back to Activity. Edge and Android verified the borderless control, arrow, tap target and return navigation. Updated APK installed.
- Alerts and unread badges now respect the local account archive. API, Edge and Android checks passed for hide, restore, unread counts and account isolation. Final APK installed.
- Redesigned the Home current-group link as a compact row with a group icon, name and chevron. Verified the correct group opened from Home in Edge at 360, 393 and 1440 px and on the installed Android APK.
- Restored local API connectivity over USB. Shortened the Profile sharing label and kept the overdue-only explanation visible. Browser and physical Android verified sign-in and saving/reopening the mobile number after installing the signed APK.
- Fixed clipped Profile sharing text by placing the label and privacy description beside the toggle in a wrapping layout. Edge and the installed signed Android APK passed layout and mobile-number save checks.
- Activity CSV export now uses visible, filtered transactions for the signed-in participant and skips empty exports. Browser verified CSV rows matched the filtered view; physical Android verified export disabled when the current filter has no results. Signed APK installed.
- Added cropped previews for equipment drafts and profile photos. Profile photos upload after explicit Save profile photo; equipment photos upload with Save equipment. Browser and installed Android APK verified both previews, discard and save with a generated image fixture.
- Updated PROJECT_PLAN.md with the design system requested for submission. Checked palette, spacing, typography and responsive breakpoints against the source styles. Documentation-only change.

## November 28, 2026 submission build

- Angular build, Capacitor Android sync, and Gradle assembleDebug passed. APK signature verified and packaged web bundle matched the current Angular output. No physical device was connected for installation or testing of this build.
