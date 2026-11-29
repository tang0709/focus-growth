# Independent Gmail Desktop OAuth boundary

Build `windows-sync/build-mail-oauth.cmd`. The separate tool accepts a local Desktop client JSON path, never a token argument. Authorize using `FocusGrowthGmailOAuth.exe --authorize <absolute-client-json-path>`; use `--check-refresh` to test unattended renewal, and `--check-profile` to verify Gmail API availability without listing or reading any messages.

Only `https://www.googleapis.com/auth/gmail.readonly` is requested. Authorization uses the system browser, random-port IPv4 loopback callback, PKCE S256 and random state. Duplicate callback parameters, wrong paths/state and excess granted scopes fail closed. Callback pages have no external resources or reflected parameters. Codes, tokens and provider error descriptions are not printed.

The client secret and refresh token are protected using Windows DPAPI CurrentUser in `%LOCALAPPDATA%/FocusGrowthMail/oauth/gmail-oauth.dat`, outside the repository. Access tokens remain in memory. Existing credentials are not overwritten by a new authorization attempt. Refresh-token rotation, when returned, updates the encrypted vault. Invalid grants fail explicitly and must never advance a review cursor.

Prefer Google Personal Mode when appropriate for a single-user application. Personal mode avoids External Testing's seven-day testing expiration; it does not make refresh tokens immune to revocation, password changes, administrator policies or other provider invalidation. If Personal mode is unavailable, examine the applicable External/In production and verification requirements; do not silently leave an unattended deployment in Testing. Gmail API must be enabled in the selected project. No billing, paid API, RMIT Microsoft365 delegation, Gmail write scope or broad mailbox scope is enabled by this code.

OAuth success and profile access are not permission to start remote AI processing of school mail. The actual review worker, approved private remote storage scope, scheduler, cross-device queue, tool isolation and data-retention/security gates remain separate unfinished release requirements. This tool does not list mail, store bodies/attachments or send messages.

Tests: compile `tests/gmail-oauth.test.cs` against the OAuth executable and run in a synthetic test directory. Eleven checks cover the RFC7636 PKCE vector, callback state/path/parameter rejection and scope/refresh requirements. Run the original `node --test tests/mail-review.test.js` as well.
