# BorrowDesk project plan

## Architecture

BorrowDesk is a private, group-based equipment sharing app with no payments. Members can both lend and borrow. Ionic Angular Standalone renders the web and Capacitor Android clients. The clients send JSON and media requests to the Express REST API. Express validates input and checks permissions before using parameterized mysql2 queries against XAMPP MariaDB. phpMyAdmin is for database administration. Gradle builds the Android APK.

Configure the database through backend environment variables. Store durable media paths in MariaDB and files in server-controlled storage with authenticated access. Validate upload type and size. Keep secrets, dependency folders and uploads out of source control. Use a restricted database account outside local development.

## Application flow and permissions

- Login and Registration are public. Authenticated users reach Home, Groups, Inventory, My Borrowings, Profile and Settings. Guard authenticated routes and enforce the same access rules in Express.
- Registration, email/password login, logout, profile photo, profile editing and password change use the API. Hash passwords and issue expiring, revocable tokens. Enable biometrics only after password login, bind the secure native token to the enrolled account and provide password fallback, account switching, disabling, and unsupported-device handling.
- Groups leads to Group Details, Create Group and Join Group. Members switch groups, view members, and leave when eligible. Owners edit group information, rotate invitations, moderate listings and remove eligible members. Treat pending and live unresolved transactions as blockers to leaving or removal. Keep listings and membership data private. Preserve membership history when someone leaves.
- Inventory offers search, category/status filters, Equipment Details, Add Equipment, Edit Equipment and My Items. Members can list personal equipment in groups they belong to. Equipment owners manage their own listings and requests, even when someone else owns the group. Group owners can moderate group listings. Use soft deletion for eligible items to preserve history and reject deletion with unresolved requests or live loans.
- The borrower finds another member's item through Inventory and submits purpose and requested dates. The item owner reviews Incoming Requests. Approval reserves the item. Rejection closes the request. A valid cancellation closes the request and releases any reservation. Only the item owner confirms handover. After handover the borrower requests return through My Borrowings or Return Equipment. The item owner inspects the return, records its condition and confirms completion. Transaction History shows past records.

## Design system

I used a dark navy theme for BorrowDesk because most of the app is made up of equipment lists and forms. The dark background keeps those screens consistent, and the lighter panels show where a form or group of information begins. I used blue for the main actions, such as saving equipment or sending a request.

### Typography, corners, and shadows

| Property | What BorrowDesk uses |
|---|---|
| Font | Roboto, with Segoe UI and the system sans-serif as fallbacks. |
| Main headings | Home uses 22–30 px. Sign-in uses 30–42 px at weight 700. Both sizes adapt to the screen width. |
| Section headings | 16 px at weight 600 on Home. In the workspace, section headings are 18 px and subheadings are 16 px. |
| Body, notes, and labels | Body text normally uses Ionic’s default sizing. Intro and help text are generally 14 px with about 1.45–1.5 line height. Small labels are 12–13 px. Bottom navigation labels are 12 px and sidebar labels are 14 px. |
| Controls and corners | Buttons generally use an 8 px radius, with 6 px on Home and 10 px on sign-in. Panels use 10–12 px. Avatars and circular previews use a 50% radius. Dropdowns have square corners and a minimum height of 44 px. |
| Elevation | The main layout is flat and button shadows are disabled. A lighter surface and a 1 px border distinguish panels from the page. Navigation sits above the page content. Popups and overlays use Ionic’s built-in styling. |

### Color palette

![BorrowDesk color swatches grouped by use](docs/borrowdesk-color-palette.png)
| Group | Hex values and use |
|---|---|
| Primary | #3B5B91 for main actions, #304B78 for the darker primary shade, #4D6DA2 for the lighter primary shade, #FFFFFF for button text. |
| Secondary | #263244 for raised or hovered surfaces, #203252 and #B5C7FF for the selected navigation background and text, #22304A for secondary status surfaces, #213451 and #F5F8FF for toast backgrounds and text, #263E63 and #E8EFFF for fallback avatars. |
| Neutral | #0F172A for the page, #1E293B for panels and navigation, #334155 for dividers, #F1F5F9 for main text, #AAB9CD for supporting text, #526580 for outlined controls, #425575 for workspace fields, #415475 for sign-in fields, #374963 for invitation borders, #151F34 for the fingerprint status surface, #000000 for the camera backdrop, #B9C8DD for the camera guide. |
| Blue accents | #BED3FF, #A9C4FF, #C1D3FF and #C4D8FB for links and secondary controls. #8CA9FF for the sign-in icon, #7D9BCD for unread alerts, #A9C5FF for focus outlines, #9CB3DF for focused form fields. |
| Switch accents | #334564 and #5A74CA for off and on tracks. #D8E3F4 and #F7FAFF for the corresponding switch handles. |
| Status accents | #86D5B5 for success text, #356451 for success buttons with #2D5545 and #477561 as shade and tint, #123127 and #12372A for enabled biometric backgrounds, #9DEDC6 for enabled and copied feedback, #F2CD86 for deadline warnings, #FCA5A5 for error text. |

Use the main blue for the action that moves the task forward, and an outline for secondary actions. Keep body text light and supporting text muted. Green indicates success or an enabled setting, amber signals a deadline, and red marks an error or destructive action. Pair status colors with words such as “Overdue” so the meaning is clear without relying on color alone.

### Spacing and layout

- **Page padding.** Home and workspace use side padding of 5% of the viewport, with a 16 px minimum and 32 px maximum. Home also respects the phone’s safe-area insets. The workspace has 20 px above its content and 40 px below it.
- **Inside components.** Workspace panels use 14–24 px of padding. Form labels and inputs usually have 10 px below them. Home buttons and search controls have 8 px gaps. Loan rows use 12 px of vertical padding and a 1 px divider. Workspace panels have 12 px between them when stacked. Home uses 28 px of top margin on stacked sections.
- **Mobile, below 850 px.** Home and workspace use one main column. Short controls such as category and availability can sit in two columns with a 10 px gap. Borrowing date fields stack at 520 px and below. Activity’s status and pickup filters stack at 400 px and below.
- **Wider content, from 850 px.** Home uses two columns in a 1.5:1 ratio, with a 28 px horizontal gutter and 20 px row gap. The workspace uses two equal columns with 16 px gaps. Full-width sections can span both columns. Home is centered with a maximum width of 1120 px and the workspace with a maximum of 1100 px.
- **Navigation, from 960 px.** The five equal-width bottom tabs move into a 212 px sidebar with 24 px vertical and 12 px horizontal padding. Below that breakpoint, the bottom tabs reserve 61 px plus the phone’s bottom safe area. The sign-in form stays centered in one column with a maximum width of 460 px and at least 16 px of side margin on narrow screens.

The main theme is in [variables.scss](src/theme/variables.scss). Page and navigation styles are in [Home](src/app/home/home.page.scss), [Workspace](src/app/workspace/workspace.page.scss), [Group overview](src/app/workspace/group-overview.scss), [Account](src/app/account/account.page.scss), and [the app shell](src/app/app.component.scss).

## Data relationships

| Table | Relationships and responsibilities |
| --- | --- |
| users | Unique email, display name, password hash and optional profile media path |
| groups | Owned by a user, with private hashed invitation code |
| group_members | Many-to-many user/group membership with a composite key. A null left_at marks active membership |
| items | Belongs to a group and an owner who has a membership record in that group. Status is available, reserved, borrowed or unavailable |
| borrowings | References an item and a borrower membership in the same group. Stores requested start, due date, purpose, lifecycle state and timestamps |
| condition_reports | Belongs to a borrowing and an author. Supports description, photo and audio. One report per borrowing stage (handover or return) |

Create the group and its owner's membership together. Query active membership at authorization time. Use UTC for stored transaction timestamps. Treat borrowed and return_requested loans past due_at as overdue. Historical records survive soft deletion and membership departure. Avoid physical deletion of referenced records.

## REST API and consistency

GET /api/health runs a database probe. Later phases add auth and profile endpoints, group and membership routes, equipment GET/POST/PATCH/DELETE, borrowing request and transition endpoints, and media upload/download. Return appropriate HTTP codes and validate all supplied IDs, permissions, dates, status transitions and file uploads.

Borrowing states follow pending to approved/rejected/cancelled, approved to borrowed or cancelled, borrowed to return_requested, and return_requested to completed. Authorize specific transitions against the borrower or item owner. Reject self-borrowing, cross-group requests and invalid state changes. Lock the relevant item during updates and commit item status and loan status together. The generated active-item key is a database backstop against two reservations or live loans for one item. Multiple pending requests may coexist. Recheck eligibility inside each transaction, including membership and conflicts.

## Phase sequence

1. Inspect the existing project and class notes.
2. Prepare and verify the MariaDB schema, Express connection and health endpoint.
3. Add registration, login, profiles, guards and authentication.
4. Add group creation, invitations and membership.
5. Add inventory search and equipment CRUD.
6. Add borrowing requests, approvals, handover, returns and history.
7. Add camera for equipment/profile photos and condition evidence. Add microphone record/playback for condition reports and accelerometer shake-to-refresh with a cooldown and listener cleanup.
8. Add native fingerprint unlock, vibration on key actions, and file access for photos, audio and CSV export. Handle disabled permissions, unsupported hardware and cancellations.
9. Test complete workflows and refine approved designs from feedback.
10. Build with Capacitor and Gradle, install the APK and test native features on a physical Android phone.

For the demo, run MariaDB and Express on the laptop. Connect the laptop browser and Android phone to the same network and sign in as different users. Bind Express to a LAN-accessible interface and configure the Android client with the laptop's LAN API URL. Configure the browser origin, Windows Firewall and Android local-development transport as needed. Keep MariaDB local. Prepare the source and setup instructions for GitHub submission.

## Final corrections and presentation

- Group settings consolidate images, invitations, member management, moderation, leadership transfer and soft deletion. Group-level locks coordinate these operations with requests and lending transitions.
- Equipment ownership and moderation are separate. Pending and active loans protect deletion. Return confirmation may set the item unavailable for maintenance.
- Android Wi-Fi uses a trusted HTTPS hostname with normal certificate validation. A remembered hostname remains stable across IP changes if local DNS is updated. The explicit USB fallback remains a separate local origin.
- The shared navigation uses a mobile bottom bar and desktop sidebar. Audio drafts are previewed locally and attached at handover or return. The presentation guide describes the two-account demo and Android build.

## Mobile-first overhaul

- For the one-phone walkthrough, switch accounts on Android while the laptop hosts Express and MariaDB. See PRESENTATION.md.
- The additive mobile-overhaul migration adds stable server identity, opt-in contact fields, lending limits, loan timelines, notifications, schedule proposals, and incidents.
- Server notifications are refreshed while the application is active. Opt-in device reminders use scheduled Android notifications. Phone and SMS actions open Android apps for the user to finish.

## Equipment accountability

The accountability migration preserves previous records and adds loan check-ins. Each pending request belongs to one borrowing and can be answered only by its borrower. Responses record condition, explanation, optional media, and an estimated return time without changing the agreed deadline. The final return closes pending requests. My Items displays owners' listings and tasks using current server data.

The API computes overdue from the agreed deadline and physical return state. Periodic and on-demand synchronization write deduplicated notices and deadline events. Device reminders are local and reschedule from synchronized loans. Permissions for helpers and group leaders are separate from lending authority.
