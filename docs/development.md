# TurfConnect development and release checks

Node.js 22 and PostgreSQL 16 are used by CI. For a **disposable** QA database, install dependencies with npm install and apply db/001_init.sql and db/003_operations.sql through db/010_share_links.sql in order. Never run demo seed SQL against existing customer data. Set QA_DATABASE_URL to the disposable database before npm test. The integration suite uses fictional users and synthetic captured payment events, not external Razorpay payments.

The existing Render service uses DATABASE_URL. Startup applies only the idempotent share-link migration (010) in an advisory-locked transaction, preserving prior data. Existing migrations 001–009 must already be present. No hosting replacement or billing plan changes are required.

## Sandbox checkout
Set RAZORPAY_KEY_ID (must start rzp_test_), RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET securely in the existing TurfConnect Render service. Configure the test-mode webhook at /api/payments/webhook for payment.captured. Use test-mode auto-capture. Never upload credentials to GitHub. GET /health reports whether test checkout is configured without exposing keys. Live checkout is intentionally disabled. The authenticated app creates a server-priced order; the Razorpay checkout runs in the system browser. The server verifies the callback signature and fetches captured payment details; webhook processing is idempotent. Refresh native booking history after returning to the app.

Split checkout divides only the mandatory advance across 2–20 players, with exact paise allocation. The balance stays payable at the venue. Each share has a unique link and separate test order. The booking remains held until every share captures; expired partial advances are flagged for manual sandbox refund reconciliation, not automatically refunded. Review links are one-use bearer links issued only to the eligible booking customer after the slot ends. Share links must not be sent to unintended recipients.

The permanent public turf link is /turf/:id. Native Android CI assembles a preview release APK; it is not Play Store-signed or published. Validate installation on a physical Android device, sign-in, publishing, real test-mode checkout, cancellation and webhook delivery before declaring the release ready.
