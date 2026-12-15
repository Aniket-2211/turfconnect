# Architecture

React TypeScript web and Expo native clients share a Node TypeScript REST API backed by PostgreSQL. Customer, owner and administrator authorization is enforced server-side.

Booking prices and commissions are immutable integer-paise snapshots. Owner-listed total equals online commission advance plus direct owner balance. Use PostgreSQL exclusion constraints on active ground time ranges, transactional holds, and idempotent captured-payment verification. Late payments without available slots require reconciliation and refund.

Match participation uses transactional capacity checks. MVP contributions are direct payments tracked separately from booking commission.

Use fictional demo data, test-mode Razorpay, and no real customer messaging. Live payments require explicit approval. Keep secrets outside source control.

Implementation and QA pending.
